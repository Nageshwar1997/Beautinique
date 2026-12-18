// A service's kill switches (SR-009, docs/tasks/20-app-master/TASK.md §3 rule 5, D-521): each is a
// document of the service's own `settings` (docs/ARCHITECTURE.md §2.4 rule 7, §10.2), read from the
// database by every flow it stops, so it holds in every process at once. A change and its audit
// event are one transaction; only the gateway asks for them, for Master's page.
import { defineCollection, QUERY_MAX_TIME_MS, withTransaction } from '@beautinique/backend-mongo';
import {
  AppError,
  defineFacade,
  notFound,
  type Facade,
  type FacadeImplementation,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  auditActorSchema,
  auditChanges,
  killSwitchStateSchema,
  type AuditActions,
  type AuditActor,
  type KillSwitch,
  type Service,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import { array, boolean, strictObject, string, type output } from 'zod';

import type { Outbox } from './outbox.ts';

export const SETTINGS_COLLECTION = 'settings';

/** One setting of a service: its key is its `_id`; a kill switch's value is `true` while it is on. */
export interface SettingRecord {
  _id: string;
  value: unknown;
  changedAt: Date;
  /** The account of the last change; `null` for the laptop's command. A setting sent back to its default keeps `null` as its value (D-522). */
  changedBy: string | null;
}

/** A service's settings (docs/ARCHITECTURE.md §10.2): its kill switches (D-521) and its numbers (D-522). */
export const settingsCollection = defineCollection({
  name: SETTINGS_COLLECTION,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['_id', 'value', 'changedAt', 'changedBy'],
    properties: {
      _id: { bsonType: 'string', minLength: 3, maxLength: 120 },
      changedAt: { bsonType: 'date' },
      changedBy: { bsonType: ['string', 'null'] },
    },
  },
  indexes: [],
  expiry: { never: 'A setting stays as the owner set it, until the owner changes it.' },
  accountDelete: {
    none: 'A setting is the system’s; it keeps only the account id of its last change, as audit does.',
  },
});

export type KillSwitchState = output<typeof killSwitchStateSchema>;

/** Who changed a switch, from where: what its audit entry keeps. */
export interface SwitchChange {
  actor: AuditActor;
  requestId: string;
  ip: string | null;
  browser: string | null;
}

export interface KillSwitches {
  /** Whether the switch is on now, from the database: no cache (D-521). */
  isOn(killSwitch: KillSwitch): Promise<boolean>;
  /** Throws the switch's 503, with its own words (DS-6.7), while it is on. */
  refuseIfOn(killSwitch: KillSwitch): Promise<void>;
  /** Every switch of the service, in its order: off and unchanged until it is first changed. */
  states(): Promise<KillSwitchState[]>;
  /**
   * Turns a switch on or off, with its audit event, in one transaction; a switch already so is
   * no change and no event. `undefined` for a key that is not one of the service's switches.
   */
  set(
    key: string,
    on: boolean,
    change: SwitchChange,
  ): Promise<{ changed: boolean; state: KillSwitchState } | undefined>;
}

export interface KillSwitchesOptions<S extends Service> {
  service: S;
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  /** The service's audited actions: they have `<service>.killSwitch.changed`. */
  audit: AuditActions<S>;
  /** The service's kill switches, each of its own (`KILL_SWITCHES` of the contracts). */
  switches: readonly KillSwitch[];
}

const TARGET = 'killSwitch';
const ACTION = 'killSwitch.changed';

/** The 503 of a flow its kill switch stops, with the switch's own words (DS-6.6, DS-6.7). */
export const pausedError = (killSwitch: KillSwitch): AppError =>
  new AppError({ status: 503, code: killSwitch.code, message: killSwitch.message });

export function createKillSwitches<S extends Service>(
  options: KillSwitchesOptions<S>,
): KillSwitches {
  const { service, client, db, clock, outbox, audit, switches } = options;
  const actionId = `${service}.${ACTION}`;
  // Another service's actions never hold this id: each action's id starts with its own service.
  const action = audit.actions.get(actionId);
  if (action === undefined) {
    throw new RangeError(`The audited actions of ${service} have no ${actionId}.`);
  }
  const byKey = new Map<string, KillSwitch>();
  for (const killSwitch of switches) {
    if (killSwitch.service !== service) {
      throw new RangeError(`The kill switch ${killSwitch.key} is not of ${service}.`);
    }
    if (byKey.has(killSwitch.key)) {
      throw new RangeError(`The kill switch ${killSwitch.key} is on the list twice.`);
    }
    byKey.set(killSwitch.key, killSwitch);
  }
  const keys = [...byKey.keys()];
  const settings = db.collection<SettingRecord>(SETTINGS_COLLECTION);

  const stateOf = (key: string, record: SettingRecord | undefined): KillSwitchState => ({
    key,
    on: record?.value === true,
    changedAt: record?.changedAt.toISOString() ?? null,
    changedBy: record?.changedBy ?? null,
  });

  const isOn = async (killSwitch: KillSwitch): Promise<boolean> => {
    const record = await settings.findOne(
      { _id: killSwitch.key },
      { projection: { value: 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
    );
    return record?.value === true;
  };

  async function appendAudit(
    session: ClientSession,
    key: string,
    before: boolean,
    on: boolean,
    change: SwitchChange,
  ): Promise<void> {
    const { actor, requestId, ip, browser } = change;
    await outbox.append(db, session, audit.event, {
      aggregate: { type: TARGET, id: key, version: 0 },
      actor: { type: 'account', id: actor.accountId },
      correlationId: requestId,
      causationId: requestId,
      data: {
        action: actionId,
        actor,
        target: { type: TARGET, id: key },
        scope: { type: 'global' },
        changes: auditChanges(action as NonNullable<typeof action>, { on: before }, { on }),
        reason: null,
        result: 'succeeded',
        ip,
        browser,
        requestId,
      },
    });
  }

  return Object.freeze({
    isOn,
    async refuseIfOn(killSwitch: KillSwitch) {
      if (await isOn(killSwitch)) throw pausedError(killSwitch);
    },
    async states() {
      const found = await settings
        .find({ _id: { $in: keys } }, { maxTimeMS: QUERY_MAX_TIME_MS })
        .toArray();
      const records = new Map(found.map((record) => [record._id, record]));
      return keys.map((key) => stateOf(key, records.get(key)));
    },
    async set(key: string, on: boolean, change: SwitchChange) {
      if (!byKey.has(key)) return undefined;
      return withTransaction(
        client,
        async (session) => {
          const current = await settings.findOne({ _id: key }, { session });
          const before = current?.value === true;
          if (current !== null && before === on) {
            return { changed: false, state: stateOf(key, current) };
          }
          const record: SettingRecord = {
            _id: key,
            value: on,
            changedAt: clock.now(),
            changedBy: change.actor.accountId,
          };
          await settings.replaceOne({ _id: key }, record, { session, upsert: true });
          await appendAudit(session, key, before, on, change);
          return { changed: true, state: stateOf(key, record) };
        },
        { clock },
      );
    },
  });
}

/**
 * The calls of a service's kill switches facade: the same for every service, only the gateway makes
 * them. Made with a service's facade, not as the module loads (docs/MUTATION_TIMEOUTS.md §1 rule 3).
 */
function killSwitchMethods() {
  const key = killSwitchStateSchema.shape.key;
  const text = (name: string, max: number) =>
    string(`${name} is text.`)
      .min(1, `${name} must not be empty.`)
      .max(max, `${name} is ${String(max)} characters or less.`);
  return Object.freeze({
    killSwitchStates: {
      input: strictObject({}, 'killSwitchStates takes nothing.'),
      output: strictObject({ switches: array(killSwitchStateSchema) }),
    },
    setKillSwitch: {
      input: strictObject({
        key,
        on: boolean(),
        actor: auditActorSchema,
        requestId: text('requestId', 64),
        ip: text('ip', 64).nullable(),
        browser: text('browser', 512).nullable(),
      }),
      output: strictObject({ changed: boolean(), state: killSwitchStateSchema }),
    },
  });
}

export type KillSwitchMethods = ReturnType<typeof killSwitchMethods>;

const facades = new Map<Service, Facade<KillSwitchMethods>>();

/** The kill switches facade of a service: one object for each, so a resolver finds the same one. */
export function killSwitchesFacadeOf(service: Service): Facade<KillSwitchMethods> {
  let facade = facades.get(service);
  if (facade === undefined) {
    facade = defineFacade(service, killSwitchMethods());
    facades.set(service, facade);
  }
  return facade;
}

/** The implementation of a service's kill switches facade; a key not of the service is a 404. */
export function killSwitchesImplementation(
  switches: KillSwitches,
): FacadeImplementation<KillSwitchMethods> {
  return {
    killSwitchStates: async () => ({ switches: await switches.states() }),
    setKillSwitch: async ({ key, on, ...change }) => {
      const result = await switches.set(key, on, change);
      if (result === undefined) throw notFound();
      return result;
    },
  };
}
