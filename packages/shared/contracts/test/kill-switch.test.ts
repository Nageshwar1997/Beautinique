import { describe, expect, it } from 'vitest';

import {
  AUDIT_PRODUCERS,
  defineKillSwitch,
  KILL_SWITCH_DESCRIPTION_MAX,
  KILL_SWITCH_MESSAGE_MAX,
  KILL_SWITCH_TITLE_MAX,
  mediaAuditActions,
  type KillSwitchDefinition,
} from '../src/index.ts';

const checkout: KillSwitchDefinition = {
  key: 'commerce.checkout',
  title: 'Checkout',
  message: 'Checkout is paused right now. Your cart is saved.',
  description: 'No new order is placed; carts stay.',
  code: 'COMMERCE_CHECKOUT_PAUSED',
};

describe('a kill switch (SR-009, D-521)', () => {
  it('knows its owner service from its key, and is frozen', () => {
    const killSwitch = defineKillSwitch(checkout);
    expect(killSwitch).toEqual({ ...checkout, service: 'commerce' });
    expect(Object.isFrozen(killSwitch)).toBe(true);
  });

  it('has a key of <service>.<name> in camelCase, of a service of the list', () => {
    expect(defineKillSwitch({ ...checkout, key: 'commerce.newSignUps' }).key).toBe(
      'commerce.newSignUps',
    );
    for (const key of [
      'commerce',
      'commerce.Checkout',
      'commerce.check-out',
      'commerce.a.b',
      'shop.x',
    ]) {
      expect(
        () => defineKillSwitch({ ...checkout, key: key as KillSwitchDefinition['key'] }),
        key,
      ).toThrow(`The kill switch ${key} is not <service>.<name>, in camelCase.`);
    }
  });

  it('answers a 503 code of its own service that ends in _PAUSED', () => {
    for (const code of [
      'COMMERCE_CHECKOUT',
      'MEDIA_CHECKOUT_PAUSED',
      'commerce_checkout_paused',
      'COMMERCE_PAUSED_NOW',
      '_COMMERCE_PAUSED',
      // Its own service's start, then a small letter: the whole code is the format, not its end.
      'COMMERCE_checkout_X_PAUSED',
    ]) {
      expect(() => defineKillSwitch({ ...checkout, code }), code).toThrow(
        'The code of the kill switch commerce.checkout is not COMMERCE_<NAME>_PAUSED.',
      );
    }
  });

  it('has a title, a message and a description, each with no space at its ends and not too long', () => {
    const cases = [
      ['title', KILL_SWITCH_TITLE_MAX],
      ['message', KILL_SWITCH_MESSAGE_MAX],
      ['description', KILL_SWITCH_DESCRIPTION_MAX],
    ] as const;
    for (const [name, max] of cases) {
      const error = `The ${name} of the kill switch commerce.checkout is 1 to ${String(max)} characters, with no space at its ends.`;
      expect(() => defineKillSwitch({ ...checkout, [name]: '' }), name).toThrow(error);
      expect(() => defineKillSwitch({ ...checkout, [name]: ' Pause' }), name).toThrow(error);
      expect(() => defineKillSwitch({ ...checkout, [name]: 'Pause ' }), name).toThrow(error);
      expect(() => defineKillSwitch({ ...checkout, [name]: 'x'.repeat(max + 1) }), name).toThrow(
        error,
      );
      expect(defineKillSwitch({ ...checkout, [name]: 'x'.repeat(max) })[name]).toHaveLength(max);
    }
    expect(KILL_SWITCH_TITLE_MAX).toBe(40);
    expect(KILL_SWITCH_MESSAGE_MAX).toBe(120);
    expect(KILL_SWITCH_DESCRIPTION_MAX).toBe(200);
  });
});

describe("media's audited actions (D-521)", () => {
  it('a kill switch turned on or off shows on, a setting its value (D-522), and media is a producer of the audit', () => {
    expect(mediaAuditActions.service).toBe('media');
    expect(mediaAuditActions.event.type).toBe('media.audit.recorded');
    expect(
      [...mediaAuditActions.actions.values()].map((action) => [action.id, [...action.shown]]),
    ).toEqual([
      ['media.killSwitch.changed', ['on']],
      ['media.setting.changed', ['value', 'usesDefault']],
    ]);
    expect(AUDIT_PRODUCERS).toContain(mediaAuditActions);
  });
});
