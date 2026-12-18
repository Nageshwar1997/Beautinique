import { AppError } from '@beautinique/backend-server-kit';
import {
  defineAuditActions,
  defineKillSwitch,
  type AuditActions,
  type KillSwitch,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { describe, expect, it } from 'vitest';

import {
  createKillSwitches,
  killSwitchesFacadeOf,
  killSwitchesImplementation,
  pausedError,
  SETTINGS_COLLECTION,
  settingsCollection,
  type KillSwitches,
  type KillSwitchState,
} from '../src/kill-switches.ts';
import { createOutbox } from '../src/outbox.ts';
import { clockAt } from './utils/fixtures.ts';

const checkout = (): KillSwitch =>
  defineKillSwitch({
    key: 'commerce.checkout',
    title: 'Checkout',
    message: 'Checkout is paused right now. Your cart is saved.',
    description: 'No new order is placed.',
    code: 'COMMERCE_CHECKOUT_PAUSED',
  });

const commerceAudit = (): AuditActions<'commerce'> =>
  defineAuditActions('commerce', {
    'killSwitch.changed': { description: 'A kill switch was turned on or off.', shown: ['on'] },
  });

// No database is touched while a store is made: only its calls read and write.
const options = (overrides: Partial<Parameters<typeof createKillSwitches>[0]> = {}) => {
  const clock = clockAt();
  return {
    service: 'commerce' as const,
    client: Object.create(null) as MongoClient,
    db: { collection: () => ({}) } as unknown as Db,
    clock,
    outbox: createOutbox({ service: 'commerce', subscriptions: {}, clock }),
    audit: commerceAudit(),
    switches: [checkout()],
    ...overrides,
  };
};

const actor = {
  accountId: 'a'.repeat(24),
  personId: 'p'.repeat(24),
  role: 'master',
  app: 'master' as const,
  sessionId: 's'.repeat(24),
};

describe('a service’s kill switches (SR-009, D-521)', () => {
  it('is made only with the service’s own switches, each once, and its audited change', () => {
    expect(() => createKillSwitches(options())).not.toThrow();
    expect(() =>
      createKillSwitches(
        options({
          switches: [
            defineKillSwitch({
              key: 'media.uploads',
              title: 'Uploads',
              message: 'Uploads are paused right now.',
              description: 'No upload.',
              code: 'MEDIA_UPLOADS_PAUSED',
            }),
          ],
        }),
      ),
    ).toThrow('The kill switch media.uploads is not of commerce.');
    expect(() => createKillSwitches(options({ switches: [checkout(), checkout()] }))).toThrow(
      'The kill switch commerce.checkout is on the list twice.',
    );
    expect(() =>
      createKillSwitches(
        options({
          audit: defineAuditActions('commerce', {
            'order.placed': { description: 'An order was placed.', shown: [] },
          }),
        }),
      ),
    ).toThrow('The audited actions of commerce have no commerce.killSwitch.changed.');
    expect(() =>
      createKillSwitches({
        ...options(),
        audit: defineAuditActions('payments', {
          'killSwitch.changed': { description: 'A kill switch was changed.', shown: ['on'] },
        }),
      }),
    ).toThrow('The audited actions of commerce have no commerce.killSwitch.changed.');
    expect(Object.isFrozen(createKillSwitches(options()))).toBe(true);
  });

  it('a stopped flow answers a 503 with the switch’s own code and words (DS-6.7)', () => {
    const error = pausedError(checkout());
    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(503);
    expect(error.code).toBe('COMMERCE_CHECKOUT_PAUSED');
    expect(error.message).toBe('Checkout is paused right now. Your cart is saved.');
    expect(error.retryAfterSeconds).toBeUndefined();
  });

  it('keeps its settings in a `settings` collection of reference data, kept until changed', () => {
    expect(SETTINGS_COLLECTION).toBe('settings');
    expect(settingsCollection.name).toBe('settings');
    expect(settingsCollection.retention).toBe('ref');
    expect(settingsCollection.indexes).toEqual([]);
    // The whole of it: a static definition is checked here, by a test that ends at once.
    expect(settingsCollection.schema).toEqual({
      bsonType: 'object',
      required: ['_id', 'value', 'changedAt', 'changedBy'],
      properties: {
        _id: { bsonType: 'string', minLength: 3, maxLength: 120 },
        changedAt: { bsonType: 'date' },
        changedBy: { bsonType: ['string', 'null'] },
      },
    });
    expect(settingsCollection.expiry).toEqual({
      never: 'A setting stays as the owner set it, until the owner changes it.',
    });
    expect('none' in settingsCollection.accountDelete).toBe(true);
  });
});

describe('the kill switches facade (D-521)', () => {
  // One test: the facade is made once, by the first call, so only that test reaches its calls.
  it('is one object for each service, named for it; a change names one switch, on or off, and who asked and from where', () => {
    const facade = killSwitchesFacadeOf('commerce');
    expect(killSwitchesFacadeOf('commerce')).toBe(facade);
    expect(killSwitchesFacadeOf('media')).not.toBe(facade);
    expect(facade.service).toBe('commerce');
    expect(Object.keys(facade.methods)).toEqual(['killSwitchStates', 'setKillSwitch']);

    const { input, output } = facade.methods.setKillSwitch;
    const messages = (value: unknown) =>
      input.safeParse(value).error?.issues.map((issue) => issue.message);
    const good = {
      key: 'commerce.checkout',
      on: true,
      actor,
      requestId: 'r-1',
      ip: '203.0.113.9',
      browser: null,
    };
    expect(input.safeParse(good).success).toBe(true);
    expect(input.safeParse({ ...good, key: 'checkout' }).success).toBe(false);
    expect(input.safeParse({ ...good, on: 'yes' }).success).toBe(false);
    expect(input.safeParse({ ...good, actor: { ...actor, app: 'nowhere' } }).success).toBe(false);
    expect(input.safeParse({ ...good, requestId: '' }).success).toBe(false);
    expect(input.safeParse({ ...good, requestId: 'r'.repeat(65) }).success).toBe(false);
    expect(input.safeParse({ ...good, ip: 'i'.repeat(65) }).success).toBe(false);
    expect(input.safeParse({ ...good, browser: 'b'.repeat(512) }).success).toBe(true);
    expect(input.safeParse({ ...good, browser: 'b'.repeat(513) }).success).toBe(false);
    expect(input.safeParse({ ...good, extra: 1 }).success).toBe(false);
    expect(messages({ ...good, requestId: 7 })).toEqual(['requestId is text.']);
    expect(messages({ ...good, requestId: '' })).toEqual(['requestId must not be empty.']);
    expect(messages({ ...good, requestId: 'r'.repeat(65) })).toEqual([
      'requestId is 64 characters or less.',
    ]);
    expect(messages({ ...good, ip: 7 })).toEqual(['ip is text.']);
    expect(messages({ ...good, ip: '' })).toEqual(['ip must not be empty.']);
    expect(messages({ ...good, ip: 'i'.repeat(65) })).toEqual(['ip is 64 characters or less.']);
    expect(messages({ ...good, browser: 7 })).toEqual(['browser is text.']);
    expect(messages({ ...good, browser: '' })).toEqual(['browser must not be empty.']);
    expect(messages({ ...good, browser: 'b'.repeat(513) })).toEqual([
      'browser is 512 characters or less.',
    ]);
    const state = { key: 'commerce.checkout', on: true, changedAt: null, changedBy: null };
    expect(output.safeParse({ changed: true, state }).success).toBe(true);
    expect(output.safeParse({ changed: true }).success).toBe(false);
    expect(output.safeParse({ changed: true, state, extra: 1 }).success).toBe(false);
    const { input: none, output: page } = facade.methods.killSwitchStates;
    expect(none.safeParse({}).success).toBe(true);
    expect(none.safeParse({ key: 'commerce.checkout' }).error?.issues[0]?.message).toBe(
      'killSwitchStates takes nothing.',
    );
    expect(page.safeParse({ switches: [state] }).success).toBe(true);
    expect(page.safeParse({ switches: [{ ...state, on: 'yes' }] }).success).toBe(false);
    expect(page.safeParse({ switches: [state], extra: 1 }).success).toBe(false);
  });

  it('gives the store’s states and changes; a key not of the service is a 404', async () => {
    const state: KillSwitchState = {
      key: 'commerce.checkout',
      on: true,
      changedAt: '2026-12-18T04:30:00.000Z',
      changedBy: actor.accountId,
    };
    const asked: unknown[] = [];
    const store: KillSwitches = {
      isOn: () => Promise.resolve(false),
      refuseIfOn: () => Promise.resolve(),
      states: () => Promise.resolve([state]),
      set: (key, on, change) => {
        asked.push({ key, on, change });
        return Promise.resolve(key === state.key ? { changed: true, state } : undefined);
      },
    };
    const facade = killSwitchesImplementation(store);
    // The store does not read the call: the actor and the request come in the change.
    const call = { actor: undefined, requestId: 'r-1' };
    await expect(facade.killSwitchStates({}, call)).resolves.toEqual({ switches: [state] });
    const change = { actor, requestId: 'r-1', ip: null, browser: 'Firefox' };
    await expect(
      facade.setKillSwitch({ key: 'commerce.checkout', on: true, ...change }, call),
    ).resolves.toEqual({ changed: true, state });
    expect(asked).toEqual([{ key: 'commerce.checkout', on: true, change }]);
    await expect(
      facade.setKillSwitch({ key: 'commerce.refunds', on: true, ...change }, call),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });
});
