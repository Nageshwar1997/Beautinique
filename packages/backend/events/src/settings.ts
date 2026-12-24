// A service's settings (SR-043, docs/tasks/20-app-master/TASK.md §3 rule 6, D-522): each is a
// document of the service's own `settings`, next to its kill switches (D-521). The process keeps a
// copy, read at its start and every minute, so a setting read on every sign-in, code, email or
// upload costs no read; a change made here is in the copy at once. Only the gateway asks for the
// states and the changes, for Master's page; the service checks the setting's own permission and
// the fresh code itself (SR-071), and its change and audit event are one transaction.
import { QUERY_MAX_TIME_MS, withTransaction } from '@beautinique/backend-mongo';
import {
  AppError,
  authorize,
  defineFacade,
  forbidden,
  notFound,
  stepUpRequired,
  unauthenticated,
  validationFailed,
  type Actor,
  type Denial,
  type Facade,
  type FacadeImplementation,
  type Grant,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  auditChanges,
  COMMON_ERRORS,
  settingStateSchema,
  type AuditActions,
  type PermissionDefinition,
  type Service,
  type Setting,
  type SettingBounds,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { array, int, strictObject, string, type output, type ZodType } from 'zod';

import type { EventsLogger } from './inbox.ts';
import { SETTINGS_COLLECTION, type SettingRecord } from './kill-switches.ts';
import type { Outbox } from './outbox.ts';

/** How often a process reads its settings again (D-522): another process's change is in by then. */
export const SETTINGS_REFRESH_MS = 60_000;

export type SettingState = output<typeof settingStateSchema>;

/** A setting that Master changes: it has its permission and the bounds of its whole number. */
type Changeable = Setting<ZodType> & {
  readonly change: PermissionDefinition;
  readonly bounds: SettingBounds;
};

/** Who changes a setting, from where, and why: what its audit entry keeps (SR-043). */
export interface SettingChange {
  /** The caller, with its grants and its last code: the service checks them itself (SR-071). */
  actor: Actor | undefined;
  requestId: string;
  ip: string | null;
  browser: string | null;
  reason: string;
}

export interface Settings {
  /** The value now, from the process's copy: the owner's, or the default (D-522). */
  get<S extends ZodType>(setting: Setting<S>): output<S>;
  /** Reads every setting into the copy; a read that fails keeps the last copy, with a warning. */
  refresh(): Promise<void>;
  /** Reads them now, then every `refreshMs`, until `stop`. */
  start(): Promise<void>;
  stop(): void;
  /** Every setting with its words, its bounds and its value, from the database: Master's page. */
  states(): Promise<SettingState[]>;
  /**
   * Changes one setting, or sends it back to its default (`null`), after its permission and a
   * fresh code, with its audit event in one transaction. The same value again is no change and no
   * event. `undefined` for a key that is not one of the service's settings.
   */
  set(
    key: string,
    value: number | null,
    change: SettingChange,
  ): Promise<{ changed: boolean; state: SettingState } | undefined>;
}

/** The value of a setting as a change would leave it: what a rule between two settings reads. */
export type NextSettings = <S extends ZodType>(setting: Setting<S>) => output<S>;

export interface SettingsOptions<S extends Service> {
  service: S;
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  /** The service's audited actions: they have `<service>.setting.changed`. */
  audit: AuditActions<S>;
  /** The service's settings that Master changes, each of its own. */
  settings: readonly Setting<ZodType>[];
  /**
   * A rule between the service's settings, asked in the change's transaction with the key that is
   * changed, to a value or back to its default. Its sentence refuses the change: a 422 on `value`.
   */
  check?: (key: string, next: NextSettings) => string | undefined;
  logger: EventsLogger;
  /** `SETTINGS_REFRESH_MS` when left out. */
  refreshMs?: number;
}

const TARGET = 'setting';
const ACTION = 'setting.changed';

type Source = SettingState['source'];

// Where the value comes from: no record, or one sent back to the default (`null`), is the default;
// a kept value that no longer fits the setting (its bounds changed in the code) is the default too.
function valueOf(
  setting: Changeable,
  record: SettingRecord | null | undefined,
): { value: number; source: Source } {
  const kept = record?.value ?? null;
  if (kept === null) return { value: setting.defaultValue as number, source: 'default' };
  const parsed = setting.schema.safeParse(kept);
  return parsed.success
    ? { value: parsed.data as number, source: 'set' }
    : { value: setting.defaultValue as number, source: 'fallback' };
}

// Each denial as the route answers it; with no resource, `not-found` never comes.
const DENIED: Readonly<Record<Denial, () => AppError>> = Object.freeze({
  unauthenticated,
  forbidden,
  'not-found': forbidden,
  'step-up-required': stepUpRequired,
});

// Right on its own, and wrong beside another setting: the page shows the sentence at the field.
const refusedByRule = (message: string): AppError =>
  new AppError({
    status: COMMON_ERRORS.UNPROCESSABLE,
    code: 'UNPROCESSABLE',
    message,
    details: { issues: [{ path: 'value', message }] },
  });

export function createSettings<S extends Service>(options: SettingsOptions<S>): Settings {
  const { service, client, db, clock, outbox, audit, check, logger } = options;
  const refreshMs = options.refreshMs ?? SETTINGS_REFRESH_MS;
  const actionId = `${service}.${ACTION}`;
  // Another service's actions never hold this id: each action's id starts with its own service.
  const action = audit.actions.get(actionId);
  if (action === undefined) {
    throw new RangeError(`The audited actions of ${service} have no ${actionId}.`);
  }
  const byKey = new Map<string, Changeable>();
  for (const setting of options.settings) {
    if (setting.service !== service) {
      throw new RangeError(`The setting ${setting.key} is not of ${service}.`);
    }
    // defineSetting gives a setting its bounds with the permission that changes it: one tells both.
    if (setting.bounds === null) {
      throw new RangeError(`The setting ${setting.key} has no permission that changes it.`);
    }
    if (byKey.has(setting.key)) {
      throw new RangeError(`The setting ${setting.key} is on the list twice.`);
    }
    byKey.set(setting.key, setting as Changeable);
  }
  const keys = [...byKey.keys()];
  const collection = db.collection<SettingRecord>(SETTINGS_COLLECTION);

  // The process's copy, the defaults until the first read. A change bumps the generation, so a
  // read that began before it does not put the older value back.
  let values = new Map<string, number>(
    [...byKey.values()].map((setting) => [setting.key, setting.defaultValue as number]),
  );
  let generation = 0;
  const warned = new Set<string>();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stateOf = (setting: Changeable, record: SettingRecord | null | undefined): SettingState => {
    const { value, source } = valueOf(setting, record);
    return {
      key: setting.key,
      group: setting.group,
      title: setting.title,
      description: setting.description,
      unit: setting.unit,
      min: setting.bounds.min,
      max: setting.bounds.max,
      value,
      defaultValue: setting.defaultValue as number,
      source,
      changedAt: record?.changedAt.toISOString() ?? null,
      changedBy: record?.changedBy ?? null,
    };
  };

  const readAll = async (session?: ClientSession): Promise<Map<string, SettingRecord>> => {
    const found = await collection
      .find(
        { _id: { $in: keys } },
        { maxTimeMS: QUERY_MAX_TIME_MS, ...(session === undefined ? {} : { session }) },
      )
      .toArray();
    return new Map(found.map((record) => [record._id, record]));
  };

  async function refresh(): Promise<void> {
    const began = generation;
    let records: Map<string, SettingRecord>;
    try {
      records = await readAll();
    } catch (thrown) {
      logger.warn({ err: thrown, service }, 'The settings were not read; the last ones stay.');
      return;
    }
    const next = new Map<string, number>();
    for (const setting of byKey.values()) {
      const { value, source } = valueOf(setting, records.get(setting.key));
      // Once, until it fits again: the page shows it too.
      if (source !== 'fallback') warned.delete(setting.key);
      else if (!warned.has(setting.key)) {
        warned.add(setting.key);
        logger.warn({ key: setting.key }, 'A kept setting no longer fits; its default is used.');
      }
      next.set(setting.key, value);
    }
    // A change made while this read was out is newer than what it read.
    if (generation > began) return;
    values = next;
  }

  async function appendAudit(
    session: ClientSession,
    setting: Changeable,
    grant: Grant,
    before: { value: number; source: Source },
    value: number | null,
    change: SettingChange,
  ): Promise<void> {
    const { requestId, ip, browser, reason } = change;
    const actor = change.actor as Actor;
    await outbox.append(db, session, audit.event, {
      aggregate: { type: TARGET, id: setting.key, version: 0 },
      actor: { type: 'account', id: actor.accountId },
      correlationId: requestId,
      causationId: requestId,
      data: {
        action: actionId,
        actor: {
          accountId: actor.accountId,
          personId: actor.personId,
          role: grant.role,
          app: actor.app,
          sessionId: actor.sessionId,
        },
        target: { type: TARGET, id: setting.key },
        scope: grant.scope,
        changes: auditChanges(
          action as NonNullable<typeof action>,
          { value: before.value, usesDefault: before.source !== 'set' },
          { value: value ?? (setting.defaultValue as number), usesDefault: value === null },
        ),
        reason,
        result: 'succeeded',
        ip,
        browser,
        requestId,
      },
    });
  }

  return Object.freeze({
    get<T extends ZodType>(setting: Setting<T>): output<T> {
      const value = values.get(setting.key);
      if (value === undefined) {
        throw new RangeError(`The setting ${setting.key} is not one of ${service}'s.`);
      }
      return value as output<T>;
    },
    refresh,
    async start() {
      await refresh();
      if (timer !== undefined) return;
      timer = setInterval(() => void refresh(), refreshMs);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    async states() {
      const records = await readAll();
      return keys.map((key) => stateOf(byKey.get(key) as Changeable, records.get(key)));
    },
    async set(key: string, value: number | null, change: SettingChange) {
      const setting = byKey.get(key);
      if (setting === undefined) return undefined;
      // The setting's own permission, with a fresh code (SR-043, D-185), checked by its service.
      const decision = authorize(change.actor, setting.change, undefined, clock.now());
      if (!decision.allowed) throw DENIED[decision.reason]();
      const grant = decision.grants[0] as Grant;
      if (value !== null) {
        const parsed = setting.schema.safeParse(value);
        if (!parsed.success) {
          throw validationFailed(
            parsed.error.issues.map((issue) => ({ path: 'value', message: issue.message })),
          );
        }
      }
      const result = await withTransaction(
        client,
        async (session) => {
          const current = await collection.findOne({ _id: key }, { session });
          if ((current?.value ?? null) === value) {
            return { changed: false, state: stateOf(setting, current) };
          }
          const record: SettingRecord = {
            _id: key,
            value,
            changedAt: clock.now(),
            changedBy: (change.actor as Actor).accountId,
          };
          if (check !== undefined) {
            const next = (await readAll(session)).set(key, record);
            const broken = check(
              key,
              <T extends ZodType>(asked: Setting<T>) =>
                valueOf(asked as unknown as Changeable, next.get(asked.key)).value as output<T>,
            );
            if (broken !== undefined) throw refusedByRule(broken);
          }
          await collection.replaceOne({ _id: key }, record, { session, upsert: true });
          await appendAudit(session, setting, grant, valueOf(setting, current), value, change);
          return { changed: true, state: stateOf(setting, record) };
        },
        { clock },
      );
      // In this process at once, as the change found it even when it was that already; the others
      // read it within a minute (D-522).
      generation += 1;
      values = new Map(values).set(key, result.state.value);
      return result;
    },
  });
}

/**
 * The calls of a service's settings facade: the same for every service, only the gateway makes
 * them. The caller is the call's actor, which the service authorizes. Made with a service's
 * facade, not as the module loads (docs/MUTATION_TIMEOUTS.md §1 rule 3).
 */
function settingsMethods() {
  const text = (name: string, max: number) =>
    string(`${name} is text.`)
      .min(1, `${name} must not be empty.`)
      .max(max, `${name} is ${String(max)} characters or less.`);
  return Object.freeze({
    settingStates: {
      input: strictObject({}, 'settingStates takes nothing.'),
      output: strictObject({ settings: array(settingStateSchema) }),
    },
    setSetting: {
      input: strictObject({
        key: settingStateSchema.shape.key,
        value: int('value is a whole number.').nullable(),
        reason: text('reason', 500),
        ip: text('ip', 64).nullable(),
        browser: text('browser', 512).nullable(),
      }),
      output: settingStateSchema,
    },
  });
}

export type SettingsMethods = ReturnType<typeof settingsMethods>;

const facades = new Map<Service, Facade<SettingsMethods>>();

/** The settings facade of a service: one object for each, so a resolver finds the same one. */
export function settingsFacadeOf(service: Service): Facade<SettingsMethods> {
  let facade = facades.get(service);
  if (facade === undefined) {
    facade = defineFacade(service, settingsMethods());
    facades.set(service, facade);
  }
  return facade;
}

/** The implementation of a service's settings facade; a key not of the service is a 404. */
export function settingsImplementation(settings: Settings): FacadeImplementation<SettingsMethods> {
  return {
    settingStates: async () => ({ settings: await settings.states() }),
    setSetting: async ({ key, value, ...change }, call) => {
      const result = await settings.set(key, value, {
        ...change,
        actor: call.actor,
        requestId: call.requestId,
      });
      if (result === undefined) throw notFound();
      return result.state;
    },
  };
}
