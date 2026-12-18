import { describe, expect, it } from 'vitest';
import { array, int, int32, number, string, uint32, type ZodType } from 'zod';

import { definePermission, defineSetting } from '../src/index.ts';

describe('definePermission', () => {
  it('SR-037: keeps the name, the scope, the authenticator, the step-up and the sub-role flag', () => {
    const permission = definePermission({
      name: 'finance.payout_batch.approve',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });

    expect(permission).toEqual({
      name: 'finance.payout_batch.approve',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
    expect(Object.isFrozen(permission)).toBe(true);
  });

  it('SR-037: a name must be <service>.<resource>.<action>, with a service of the list', () => {
    const make = (name: string) => () =>
      definePermission({
        name: name as never,
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: true,
      });

    expect(make('catalog.listing.approve')).not.toThrow();
    expect(make('logistics.hub.switch')).not.toThrow();
    for (const wrong of [
      'approve',
      'catalog.approve',
      'shop.listing.approve',
      'catalog.Listing.approve',
      'catalog.listing.approve.now',
      '',
    ]) {
      expect(make(wrong), wrong).toThrow(RangeError);
    }
  });

  it('SR-037: a step-up needs an authenticator', () => {
    expect(() =>
      definePermission({
        name: 'finance.payout_batch.approve',
        scope: 'global',
        authenticator: false,
        stepUp: true,
        subRoleAllowed: false,
      }),
    ).toThrow('step-up without an authenticator');
  });
});

const WORDS = { title: 'A setting', group: 'A group', unit: 'count' } as const;

const change = (name: string, stepUp = true) =>
  definePermission({
    name: name as never,
    scope: 'global',
    authenticator: true,
    stepUp,
    subRoleAllowed: false,
  });

const bounded = () =>
  int('The value must be a whole number.')
    .min(1, 'The value must be at least 1.')
    .max(100, 'The value must be at most 100.');

describe('defineSetting', () => {
  it('CR-12: keeps the key, its service, its words, the shape of the value and a default that passes it', () => {
    const setting = defineSetting({
      ...WORDS,
      key: 'gateway.rateLimit.signIn.perIp',
      schema: number('The value must be a number.')
        .int('The value must be a whole number.')
        .min(1, 'The value must be at least 1.'),
      defaultValue: 20,
      description: 'Password sign-ins from one IP in ten minutes.',
    });

    expect(setting).toMatchObject({
      key: 'gateway.rateLimit.signIn.perIp',
      service: 'gateway',
      title: 'A setting',
      group: 'A group',
      unit: 'count',
      defaultValue: 20,
      description: 'Password sign-ins from one IP in ten minutes.',
      change: null,
      bounds: null,
    });
    expect(setting.schema.safeParse(0).success).toBe(false);
    expect(Object.isFrozen(setting)).toBe(true);
  });

  it('CR-12: the default is the parsed value of the schema', () => {
    const setting = defineSetting({
      ...WORDS,
      unit: 'other',
      key: 'notify.digest.hours',
      schema: array(string('An item must be text.').trim(), 'The value must be a list.'),
      defaultValue: [' 09:00 '],
      description: 'When the digest goes.',
    });

    expect(setting.defaultValue).toEqual(['09:00']);
  });

  it('CR-12: a key is <service>.<name> in camelCase', () => {
    const make = (key: string) => () =>
      defineSetting({
        ...WORDS,
        key: key as never,
        schema: string('The value is required.'),
        defaultValue: 'x',
        description: 'd',
      });

    expect(make('identity.session.idleMinutes')).not.toThrow();
    for (const wrong of [
      'session',
      'identity',
      'identity.',
      'shop.session.idle',
      'identity.Session',
      'identity.session_idle',
      '',
    ]) {
      expect(make(wrong), wrong).toThrow(RangeError);
    }
  });

  it('CR-12: a default that does not pass its own schema', () => {
    expect(() =>
      defineSetting({
        ...WORDS,
        key: 'gateway.rateLimit.signIn.perIp',
        schema: number('The value must be a number.')
          .int('The value must be a whole number.')
          .min(1, 'The value must be at least 1.'),
        defaultValue: 0,
        description: 'd',
      }),
    ).toThrow('does not pass its own schema');
  });

  it('D-522: no setting takes null, which sends it back to its default', () => {
    expect(() =>
      defineSetting({
        ...WORDS,
        key: 'notify.digest.hour',
        schema: bounded().nullable(),
        defaultValue: 9,
        description: 'd',
      }),
    ).toThrow('The setting notify.digest.hour takes null, which means "back to the default".');
  });

  it('D-522: a setting Master changes keeps its permission and the bounds of its whole number', () => {
    const permission = change('identity.settings.change');
    const setting = defineSetting({
      ...WORDS,
      key: 'identity.signIn.lock.windowMinutes',
      schema: bounded(),
      defaultValue: 15,
      description: 'd',
      change: permission,
    });

    expect(setting.change).toBe(permission);
    expect(setting.bounds).toEqual({ min: 1, max: 100 });
    expect(Object.isFrozen(setting.bounds)).toBe(true);
  });

  it('D-522, SR-043: only a permission of its own service changes a setting, and with a fresh code', () => {
    const make = (permission: ReturnType<typeof change>) => () =>
      defineSetting({
        ...WORDS,
        key: 'identity.signIn.lock.windowMinutes',
        schema: bounded(),
        defaultValue: 15,
        description: 'd',
        change: permission,
      });

    expect(make(change('media.settings.change'))).toThrow(
      'The setting identity.signIn.lock.windowMinutes is changed by a permission of identity only.',
    );
    expect(make(change('identity.settings.change', false))).toThrow(
      'The permission that changes identity.signIn.lock.windowMinutes asks for a fresh code.',
    );
  });

  it('D-522: a setting Master changes is a whole number with a min and a max', () => {
    const make = (schema: ZodType, defaultValue: unknown) => () =>
      defineSetting({
        ...WORDS,
        key: 'media.match.unknownMax',
        schema,
        defaultValue,
        description: 'd',
        change: change('media.settings.change'),
      });
    const message =
      'The setting media.match.unknownMax is changed from Master, so it is a whole number with a min and a max.';

    expect(make(bounded(), 5)).not.toThrow();
    // The 32-bit whole numbers are whole numbers too.
    expect(make(int32().min(1).max(10), 5)).not.toThrow();
    expect(make(uint32().min(1).max(10), 5)).not.toThrow();
    expect(make(number().min(1).max(10), 5)).toThrow(message);
    expect(make(int().max(10), 5)).toThrow(message);
    expect(make(int().min(1), 5)).toThrow(message);
    expect(make(string(), 'x')).toThrow(message);
    expect(
      make(
        int()
          .min(Number.MIN_SAFE_INTEGER + 1)
          .max(Number.MAX_SAFE_INTEGER - 1),
        5,
      ),
    ).not.toThrow();
  });

  it('D-522: the title, the group and the description are short text with no space at the ends', () => {
    const make = (words: Partial<{ title: string; group: string; description: string }>) => () =>
      defineSetting({
        ...WORDS,
        key: 'media.match.unknownMax',
        schema: string(),
        defaultValue: 'x',
        description: 'd',
        ...words,
      });

    expect(
      make({ title: 'x'.repeat(60), group: 'x'.repeat(40), description: 'x'.repeat(200) }),
    ).not.toThrow();
    expect(make({ title: 'x'.repeat(61) })).toThrow(
      'The title of the setting media.match.unknownMax is 1 to 60 characters, with no space at its ends.',
    );
    expect(make({ group: 'x'.repeat(41) })).toThrow(
      'The group of the setting media.match.unknownMax is 1 to 40 characters',
    );
    expect(make({ description: 'x'.repeat(201) })).toThrow(
      'The description of the setting media.match.unknownMax is 1 to 200 characters',
    );
    for (const wrong of ['', ' ', ' a', 'a ']) {
      expect(make({ title: wrong }), JSON.stringify(wrong)).toThrow(RangeError);
    }
  });
});

describe('definePermission and defineSetting: the messages (RULES RT-22)', () => {
  it('SR-037, CR-12: a wrong name or key says what it must be', () => {
    expect(() =>
      definePermission({
        name: 'approve' as never,
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: true,
      }),
    ).toThrow(
      'The permission approve is not <service>.<resource>.<action>, with a service of the list.',
    );
    expect(() =>
      defineSetting({
        ...WORDS,
        key: 'session' as never,
        schema: string('The value is required.'),
        defaultValue: 'x',
        description: 'd',
      }),
    ).toThrow('The settings key session is not <service>.<name>, in camelCase.');
  });
});
