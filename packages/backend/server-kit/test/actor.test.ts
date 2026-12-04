import { describe, expect, it } from 'vitest';

import { actorSchema, grantSchema, scopeSchema } from '../src/index.ts';

const grant = {
  role: 'catalog-reviewer',
  permission: 'catalog.listing.approve',
  scope: { type: 'seller', id: 's1' },
};
const actor = {
  accountId: 'a1',
  personId: 'p1',
  app: 'seller',
  sessionId: 's1',
  deviceId: 'd1',
  authenticator: true,
  grants: [grant],
};

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

describe('scopeSchema, grantSchema and actorSchema: every message (CR-41, RULES RT-22)', () => {
  it('SR-029, SR-037: a whole actor, a scope with an id of any length, and one without an id, pass', () => {
    expect(messages(actorSchema, actor)).toBeUndefined();
    expect(messages(scopeSchema, { type: 'seller', id: 'seller-66f0a1b2' })).toBeUndefined();
    expect(messages(scopeSchema, { type: 'national' })).toBeUndefined();
  });

  it('SR-029: a scope says what is wrong, by the name of the field', () => {
    const cases: [unknown, string][] = [
      [{ type: 'planet' }, 'type must be a scope type.'],
      [{ type: 'seller', id: 5 }, 'id must be text.'],
      [{ type: 'seller', id: '' }, 'id must not be empty.'],
      ['seller', 'A scope is { type, id } and nothing else.'],
    ];
    for (const [value, message] of cases)
      expect(messages(scopeSchema, value), message).toEqual([message]);
  });

  it('SR-037: a grant says what is wrong, by the name of the field', () => {
    const cases: [unknown, string][] = [
      [{ ...grant, role: undefined }, 'role is required.'],
      [{ ...grant, role: '' }, 'role must not be empty.'],
      [{ ...grant, permission: 5 }, 'permission is required.'],
      [{ ...grant, permission: '' }, 'permission must not be empty.'],
      [{ ...grant, validFrom: '1' }, 'validFrom must be a number.'],
      [{ ...grant, validUntil: '1' }, 'validUntil must be a number.'],
      [
        'catalog.listing.approve',
        'A grant is { role, permission, scope, validFrom, validUntil } and nothing else.',
      ],
    ];
    for (const [value, message] of cases)
      expect(messages(grantSchema, value), message).toEqual([message]);
  });

  it('SR-029: an actor says what is wrong, by the name of the field', () => {
    const cases: [unknown, string][] = [
      [{ ...actor, accountId: 5 }, 'accountId is required.'],
      [{ ...actor, accountId: '' }, 'accountId must not be empty.'],
      [{ ...actor, personId: undefined }, 'personId is required.'],
      [{ ...actor, personId: '' }, 'personId must not be empty.'],
      [{ ...actor, app: 'shop' }, 'app must be one of the apps.'],
      [{ ...actor, sessionId: 5 }, 'sessionId is required.'],
      [{ ...actor, sessionId: '' }, 'sessionId must not be empty.'],
      [{ ...actor, deviceId: undefined }, 'deviceId is required.'],
      [{ ...actor, deviceId: '' }, 'deviceId must not be empty.'],
      [{ ...actor, authenticator: 'yes' }, 'authenticator must be true or false.'],
      [{ ...actor, stepUpUntil: '1' }, 'stepUpUntil must be a number.'],
      [{ ...actor, grants: grant }, 'grants must be a list.'],
      [
        'a1',
        'An actor is { accountId, personId, app, sessionId, deviceId, authenticator, stepUpUntil, grants } and nothing else.',
      ],
    ];
    for (const [value, message] of cases)
      expect(messages(actorSchema, value), message).toEqual([message]);
  });
});
