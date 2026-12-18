import type { Actor } from '@beautinique/backend-server-kit';
import {
  defineAuditActions,
  definePermission,
  defineSetting,
  type AuditActions,
  type PermissionDefinition,
  type Setting,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { int, type ZodInt } from 'zod';

import { SETTINGS_COLLECTION, type SettingRecord } from '../src/kill-switches.ts';
import { createOutbox } from '../src/outbox.ts';
import {
  createSettings,
  SETTINGS_REFRESH_MS,
  settingsFacadeOf,
  settingsImplementation,
  type Settings,
  type SettingState,
} from '../src/settings.ts';
import { clockAt, recordingLogger } from './utils/fixtures.ts';

const AT = new Date('2026-12-18T04:30:00.000Z');

const changePermission = (): PermissionDefinition =>
  definePermission({
    name: 'commerce.settings.change',
    scope: 'global',
    authenticator: true,
    stepUp: true,
    subRoleAllowed: false,
  });

const cartDays = (changedFromMaster = true): Setting<ZodInt> =>
  defineSetting({
    key: 'commerce.cartDays',
    title: 'Days a cart is kept',
    group: 'Carts',
    unit: 'days',
    schema: int('cartDays is a whole number.')
      .min(1, 'cartDays is 1 or more.')
      .max(90, 'cartDays is 90 or less.'),
    defaultValue: 30,
    description: 'How long a cart no one touches stays.',
    ...(changedFromMaster ? { change: changePermission() } : {}),
  });

const cartLines = (): Setting<ZodInt> =>
  defineSetting({
    key: 'commerce.cartLines',
    title: 'Lines in one cart',
    group: 'Carts',
    unit: 'count',
    schema: int('cartLines is a whole number.').min(1).max(200),
    defaultValue: 50,
    description: 'The most products one cart holds.',
    change: changePermission(),
  });

const commerceAudit = (): AuditActions<'commerce'> =>
  defineAuditActions('commerce', {
    'setting.changed': {
      description: 'A setting was changed, or sent back to its default.',
      shown: ['value', 'usesDefault'],
    },
  });

/** A `settings` collection that answers each read with the next of `reads`, and is never written. */
function fakeDb(reads: (() => Promise<SettingRecord[]>)[] = []) {
  const asked: unknown[] = [];
  const collection = {
    find: (filter: unknown, options: unknown) => {
      asked.push({ filter, options });
      const next = reads.shift() ?? (() => Promise.resolve([]));
      return { toArray: next };
    },
  };
  const db = {
    collection: (name: string) => {
      expect(name).toBe(SETTINGS_COLLECTION);
      return collection;
    },
  } as unknown as Db;
  return { db, asked };
}

const record = (key: string, value: number | null, changedAt = AT): SettingRecord => ({
  _id: key,
  value,
  changedAt,
  changedBy: 'a'.repeat(24),
});

// A client that is never reached: a change refused before its transaction touches nothing.
const noClient = {
  startSession: () => {
    throw new Error('The database was reached.');
  },
} as unknown as MongoClient;

const options = (overrides: Partial<Parameters<typeof createSettings>[0]> = {}) => {
  const clock = clockAt(AT);
  return {
    service: 'commerce' as const,
    client: noClient,
    db: fakeDb().db,
    clock,
    outbox: createOutbox({ service: 'commerce', subscriptions: {}, clock }),
    audit: commerceAudit(),
    settings: [cartDays(), cartLines()],
    logger: recordingLogger(),
    ...overrides,
  };
};

const actorWith = (overrides: Partial<Actor> = {}): Actor => ({
  accountId: 'a'.repeat(24),
  personId: 'b'.repeat(24),
  app: 'master',
  sessionId: 'c'.repeat(24),
  deviceId: 'd'.repeat(24),
  authenticator: true,
  stepUpUntil: AT.getTime() + 5 * 60_000,
  grants: [{ role: 'master', permission: 'commerce.settings.change', scope: { type: 'global' } }],
  ...overrides,
});

const changeBy = (actor: Actor | undefined) => ({
  actor,
  requestId: 'r-setting',
  ip: '203.0.113.9',
  browser: 'Firefox',
  reason: 'Carts are kept longer for the sale.',
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a service's settings (SR-043, D-522)", () => {
  it('is made only with the service’s own settings that Master changes, each once, and its audited change', () => {
    expect(() => createSettings(options())).not.toThrow();
    const switchesOnly = defineAuditActions('commerce', {
      'killSwitch.changed': { description: 'A kill switch was turned on or off.', shown: ['on'] },
    });
    expect(() => createSettings(options({ audit: switchesOnly }))).toThrow(
      'The audited actions of commerce have no commerce.setting.changed.',
    );
    const media = defineSetting({
      key: 'media.dayFiles',
      title: 'Files a day',
      group: 'Uploads',
      unit: 'count',
      schema: int().min(1).max(10),
      defaultValue: 5,
      description: 'Files one account uploads in a day.',
    });
    expect(() => createSettings(options({ settings: [cartDays(), media] }))).toThrow(
      'The setting media.dayFiles is not of commerce.',
    );
    // A setting without its permission changes only with a release: not one of these.
    expect(() => createSettings(options({ settings: [cartDays(false)] }))).toThrow(
      'The setting commerce.cartDays has no permission that changes it.',
    );
    expect(() => createSettings(options({ settings: [cartDays(), cartDays()] }))).toThrow(
      'The setting commerce.cartDays is on the list twice.',
    );
  });

  it('gives each default until its first read; a setting not of the service is an error', () => {
    const settings = createSettings(options());
    expect(settings.get(cartDays())).toBe(30);
    expect(settings.get(cartLines())).toBe(50);
    const other = defineSetting({
      key: 'commerce.couponDays',
      title: 'Days a coupon works',
      group: 'Coupons',
      unit: 'days',
      schema: int().min(1).max(30),
      defaultValue: 7,
      description: 'How long a coupon works.',
      change: changePermission(),
    });
    expect(() => settings.get(other)).toThrow(
      "The setting commerce.couponDays is not one of commerce's.",
    );
  });

  it('a read puts the kept values in the copy, with a time limit; no record and a reset one are the default', async () => {
    const { db, asked } = fakeDb([
      () => Promise.resolve([record('commerce.cartDays', 45), record('commerce.cartLines', null)]),
      () => Promise.resolve([]),
    ]);
    const settings = createSettings(options({ db }));
    await settings.refresh();
    expect(settings.get(cartDays())).toBe(45);
    expect(settings.get(cartLines())).toBe(50);
    expect(asked).toEqual([
      {
        filter: { _id: { $in: ['commerce.cartDays', 'commerce.cartLines'] } },
        options: { maxTimeMS: expect.any(Number) as number },
      },
    ]);
    // A record taken away (by hand) is the default again at the next read.
    await settings.refresh();
    expect(settings.get(cartDays())).toBe(30);
  });

  it('a kept value that no longer fits is its default, with one warning until it fits again', async () => {
    const logger = recordingLogger();
    const tooMany = () => Promise.resolve([record('commerce.cartDays', 500)]);
    const { db } = fakeDb([
      tooMany,
      tooMany,
      () => Promise.resolve([record('commerce.cartDays', 60)]),
      tooMany,
    ]);
    const settings = createSettings(options({ db, logger }));
    await settings.refresh();
    expect(settings.get(cartDays())).toBe(30);
    await settings.refresh();
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        fields: { key: 'commerce.cartDays' },
        message: 'A kept setting no longer fits; its default is used.',
      },
    ]);
    await settings.refresh();
    expect(settings.get(cartDays())).toBe(60);
    await settings.refresh();
    expect(settings.get(cartDays())).toBe(30);
    expect(logger.lines).toHaveLength(2);
  });

  it('a read that fails keeps the last copy, with a warning', async () => {
    const logger = recordingLogger();
    const down = new Error('The database is down.');
    const { db } = fakeDb([
      () => Promise.resolve([record('commerce.cartDays', 45)]),
      () => Promise.reject(down),
    ]);
    const settings = createSettings(options({ db, logger }));
    await settings.refresh();
    await expect(settings.refresh()).resolves.toBeUndefined();
    expect(settings.get(cartDays())).toBe(45);
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        fields: { err: down, service: 'commerce' },
        message: 'The settings were not read; the last ones stay.',
      },
    ]);
  });

  it('start reads at once and then every minute, once however often it is called, until stop', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { db, asked } = fakeDb([
      () => Promise.resolve([]),
      () => Promise.resolve([]),
      () => Promise.resolve([record('commerce.cartDays', 45)]),
    ]);
    const settings = createSettings(options({ db }));
    expect(SETTINGS_REFRESH_MS).toBe(60_000);
    await settings.start();
    await settings.start();
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(SETTINGS_REFRESH_MS - 1);
    expect(asked).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked).toHaveLength(3);
    expect(settings.get(cartDays())).toBe(45);
    settings.stop();
    await vi.advanceTimersByTimeAsync(SETTINGS_REFRESH_MS * 3);
    expect(asked).toHaveLength(3);
    settings.stop();
  });

  it('its own refresh time, when given', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { db, asked } = fakeDb();
    const settings = createSettings(options({ db, refreshMs: 1_000 }));
    const intervals = vi.spyOn(globalThis, 'setInterval');
    await settings.start();
    // Its timer never keeps the process up.
    const timer = intervals.mock.results[0]?.value as NodeJS.Timeout;
    expect(timer.hasRef()).toBe(false);
    intervals.mockRestore();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(asked).toHaveLength(2);
    settings.stop();
  });

  it('a key not of the service changes nothing and asks nothing', async () => {
    const settings = createSettings(options());
    await expect(settings.set('commerce.couponDays', 5, changeBy(undefined))).resolves.toBe(
      undefined,
    );
  });

  it('a change is refused before the database: no one, no grant, no authenticator, an old code', async () => {
    const settings: Settings = createSettings(options());
    const set = (actor: Actor | undefined) =>
      settings.set('commerce.cartDays', 45, changeBy(actor));
    await expect(set(undefined)).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    // Reading Master's page is not changing a setting: the setting's own permission is asked.
    await expect(
      set(
        actorWith({
          grants: [
            { role: 'master', permission: 'gateway.settings.read', scope: { type: 'global' } },
          ],
        }),
      ),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    await expect(set(actorWith({ authenticator: false }))).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    await expect(
      set(
        actorWith({
          grants: [
            {
              role: 'master',
              permission: 'commerce.settings.change',
              scope: { type: 'global' },
              validUntil: AT.getTime(),
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    for (const stepUpUntil of [undefined, AT.getTime()]) {
      const actor = actorWith();
      if (stepUpUntil === undefined) delete actor.stepUpUntil;
      else actor.stepUpUntil = stepUpUntil;
      await expect(set(actor)).rejects.toMatchObject({ status: 403, code: 'STEP_UP_REQUIRED' });
    }
    expect(settings.get(cartDays())).toBe(30);
  });

  it('a value outside its bounds, or not whole, is a 400 on `value`, before the database', async () => {
    const settings = createSettings(options());
    const cases: [number, string][] = [
      [0, 'cartDays is 1 or more.'],
      [91, 'cartDays is 90 or less.'],
      [1.5, 'cartDays is a whole number.'],
    ];
    for (const [value, message] of cases) {
      await expect(
        settings.set('commerce.cartDays', value, changeBy(actorWith())),
        String(value),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_FAILED',
        details: { issues: [{ path: 'value', message }] },
      });
    }
    // The bounds themselves pass the checks, and reach the database.
    for (const value of [1, 90, null]) {
      await expect(settings.set('commerce.cartDays', value, changeBy(actorWith()))).rejects.toThrow(
        'The database was reached.',
      );
    }
  });
});

describe('the settings facade (D-522)', () => {
  // One test: the facade is made once, by the first call, so only that test reaches its calls.
  it('is one object for each service, named for it; a change names one setting, a whole number or the default, and why', () => {
    const facade = settingsFacadeOf('commerce');
    expect(settingsFacadeOf('commerce')).toBe(facade);
    expect(settingsFacadeOf('media')).not.toBe(facade);
    expect(facade.service).toBe('commerce');
    expect(Object.keys(facade.methods)).toEqual(['settingStates', 'setSetting']);

    const { input, output } = facade.methods.setSetting;
    const asked = {
      key: 'commerce.cartDays',
      value: 45,
      reason: 'Carts are kept longer for the sale.',
      ip: '203.0.113.9',
      browser: 'Firefox',
    };
    expect(input.safeParse(asked).success).toBe(true);
    expect(input.safeParse({ ...asked, value: null, ip: null, browser: null }).success).toBe(true);
    const messages = (value: unknown) =>
      input.safeParse(value).error?.issues.map((issue) => issue.message);
    expect(messages({ ...asked, value: 1.5 })).toEqual(['value is a whole number.']);
    expect(messages({ ...asked, value: '45' })).toEqual(['value is a whole number.']);
    expect(messages({ ...asked, reason: '' })).toEqual(['reason must not be empty.']);
    expect(messages({ ...asked, reason: 5 })).toEqual(['reason is text.']);
    expect(messages({ ...asked, reason: 'r'.repeat(501) })).toEqual([
      'reason is 500 characters or less.',
    ]);
    expect(messages({ ...asked, ip: 'i'.repeat(65) })).toEqual(['ip is 64 characters or less.']);
    expect(messages({ ...asked, browser: 'b'.repeat(513) })).toEqual([
      'browser is 512 characters or less.',
    ]);
    expect(input.safeParse({ ...asked, key: 'cartDays' }).success).toBe(false);
    expect(input.safeParse({ ...asked, actor: {} }).success).toBe(false);
    expect(input.safeParse({ ...asked, reason: undefined }).success).toBe(false);

    const state: SettingState = {
      key: 'commerce.cartDays',
      group: 'Carts',
      title: 'Days a cart is kept',
      description: 'How long a cart no one touches stays.',
      unit: 'days',
      min: 1,
      max: 90,
      value: 45,
      defaultValue: 30,
      source: 'set',
      changedAt: AT.toISOString(),
      changedBy: 'a'.repeat(24),
    };
    expect(output.safeParse(state).success).toBe(true);
    const { input: none, output: page } = facade.methods.settingStates;
    expect(none.safeParse({}).success).toBe(true);
    expect(none.safeParse({ key: 'commerce.cartDays' }).success).toBe(false);
    expect(none.safeParse('all').error?.issues.map((issue) => issue.message)).toEqual([
      'settingStates takes nothing.',
    ]);
    expect(page.safeParse({ settings: [state] }).success).toBe(true);
    expect(page.safeParse({ settings: [{ ...state, source: 'env' }] }).success).toBe(false);
  });

  it('gives the store’s states and changes with the call’s actor and request; a key not of the service is a 404', async () => {
    const state: SettingState = {
      key: 'commerce.cartDays',
      group: 'Carts',
      title: 'Days a cart is kept',
      description: 'How long a cart no one touches stays.',
      unit: 'days',
      min: 1,
      max: 90,
      value: 45,
      defaultValue: 30,
      source: 'set',
      changedAt: AT.toISOString(),
      changedBy: 'a'.repeat(24),
    };
    const asked: unknown[] = [];
    const store: Settings = {
      get: () => {
        throw new Error('not read here');
      },
      refresh: () => Promise.resolve(),
      start: () => Promise.resolve(),
      stop: () => undefined,
      states: () => Promise.resolve([state]),
      set: (key, value, change) => {
        asked.push({ key, value, change });
        return Promise.resolve(key === state.key ? { changed: true, state } : undefined);
      },
    };
    const facade = settingsImplementation(store);
    const actor = actorWith();
    // The service authorizes the call's own actor (SR-071): never one from the input.
    const call = { actor, requestId: 'r-1' };
    await expect(facade.settingStates({}, call)).resolves.toEqual({ settings: [state] });
    const given = { ip: null, browser: 'Firefox', reason: 'Carts are kept longer for the sale.' };
    await expect(
      facade.setSetting({ key: 'commerce.cartDays', value: null, ...given }, call),
    ).resolves.toEqual(state);
    expect(asked).toEqual([
      { key: 'commerce.cartDays', value: null, change: { ...given, actor, requestId: 'r-1' } },
    ]);
    await expect(
      facade.setSetting({ key: 'commerce.couponDays', value: 5, ...given }, call),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});
