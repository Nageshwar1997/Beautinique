import { describe, expect, it } from 'vitest';

import {
  isSensitiveKey,
  MAX_DEPTH,
  MAX_ITEMS,
  normalizedKeys,
  REDACTED,
  redactFields,
} from '../src/index.ts';

const NONE = new Set<string>();

describe('isSensitiveKey', () => {
  it('SR-098: the keys of secrets and personal data, in any case and with -, _ or space', () => {
    for (const key of [
      'password',
      'Password',
      'newPassword',
      'passwordHash',
      'password_reset_token',
      'codeHash',
      'tokenHash',
      'secretKey',
      'token',
      'accessToken',
      'refresh_token',
      'csrf-token',
      'secret',
      'clientSecret',
      'client_secret',
      'apiKey',
      'x-api-key',
      'api-key',
      'authorization',
      'Authorization',
      'proxy-authorization',
      'cookie',
      'Cookie',
      'set-cookie',
      'Set-Cookie',
      'code',
      'otp',
      'OTP',
      'otpCode',
      'recoveryCode',
      'recovery_codes',
      'deliveryCode',
      'pan',
      'PAN',
      'panNumber',
      'bankAccount',
      'account_number',
      'email',
      'phone',
      'mobile',
      'address',
      'addressLine1',
      'fullAddress',
      'x-razorpay-signature',
      'signature',
      'my key with spaces token',
      'privateKey',
      'private_key',
      'NOTIFY_VAPID_PRIVATE_KEY',
      'privateKeyPem',
    ]) {
      expect(isSensitiveKey(key, NONE), key).toBe(true);
    }
  });

  it('SR-098: the keys that a log needs are not taken out', () => {
    for (const key of [
      'statusCode',
      'errorCode',
      'orderId',
      'requestId',
      'route',
      'status',
      'durationMs',
      'tokenCount',
      'codeVersion',
      'panel',
      'addressId',
      'emailSent',
      'phoneme',
      'accountId',
      'publicKey',
      'keyId',
      'privacy',
    ]) {
      expect(isSensitiveKey(key, NONE), key).toBe(false);
    }
  });

  it('SR-098: a service can add the names of its own secret headers', () => {
    const extra = normalizedKeys(['X-Edge-Key', 'x_app_header']);
    expect(normalizedKeys(undefined)).toEqual(NONE);

    expect(isSensitiveKey('x-edge-key', extra)).toBe(true);
    expect(isSensitiveKey('X_EDGE_KEY', extra)).toBe(true);
    expect(isSensitiveKey('xappheader', extra)).toBe(true);
    expect(isSensitiveKey('x-edge-key', NONE)).toBe(false);
  });
});

describe('redactFields', () => {
  it('AC-PLATFORM-14: keeps the key and hides its value at every depth, and in lists', () => {
    const result = redactFields({
      orderId: 'o1',
      password: 'pw-1',
      user: { id: 'u1', otp: '123456', profile: { pan: 'ABCPE1234F', city: 'Pune' } },
      list: [{ token: 't', ok: 1 }, 'plain', [{ cookie: 'c', ok: 2 }]],
      req: { headers: { authorization: 'Bearer x', 'set-cookie': ['s=1'], accept: 'json' } },
    });

    expect(result).toEqual({
      orderId: 'o1',
      password: REDACTED,
      user: { id: 'u1', otp: REDACTED, profile: { pan: REDACTED, city: 'Pune' } },
      list: [{ token: REDACTED, ok: 1 }, 'plain', [{ cookie: REDACTED, ok: 2 }]],
      req: { headers: { authorization: REDACTED, 'set-cookie': REDACTED, accept: 'json' } },
    });
  });

  it('SR-098, D-465: the key stays and its value is the one mask, whatever the value was', () => {
    const result = redactFields({
      password: 'pw',
      otp: 123456,
      pan: { a: 1 },
      token: ['t', 'u'],
      email: null,
      address: undefined,
      ok: true,
    });

    expect(result).toEqual({
      password: REDACTED,
      otp: REDACTED,
      pan: REDACTED,
      token: REDACTED,
      email: REDACTED,
      address: REDACTED,
      ok: true,
    });
    expect(REDACTED).toBe('[redacted]');
  });

  it('AC-PLATFORM-14: never changes what it was given', () => {
    const input = { password: 'pw', nested: { token: 't', list: [{ otp: '1' }] } };
    const before = JSON.stringify(input);

    redactFields(input);

    expect(JSON.stringify(input)).toBe(before);
  });

  it('SR-098: an object that is the same twice side by side is read twice, and a loop is cut', () => {
    const shared = { id: 1, password: 'x' };
    expect(redactFields({ a: shared, b: shared })).toEqual({
      a: { id: 1, password: REDACTED },
      b: { id: 1, password: REDACTED },
    });

    const loop: Record<string, unknown> = { id: 1 };
    loop.self = loop;
    expect(redactFields(loop)).toEqual({ id: 1, self: '<circular>' });
  });

  it('SR-098: cuts the depth, so a long chain cannot fill the stack', () => {
    // A chain just past the limit first, so a change to the cut fails here before the long one runs.
    for (const length of [MAX_DEPTH + 2, 100_000]) {
      let deep: Record<string, unknown> = { leaf: 'x' };
      for (let level = 0; level < length; level += 1) deep = { next: deep };

      let result: unknown = redactFields(deep);
      let levels = 0;
      while (typeof result === 'object' && result !== null && levels <= length) {
        result = (result as Record<string, unknown>).next;
        levels += 1;
      }

      expect([length, levels, result]).toEqual([length, MAX_DEPTH, '<too deep>']);
    }
  });

  it('CR-40: a list is cut at 100 items with a note, and an object with many keys is read once', () => {
    const list = Array.from({ length: 100_000 }, (_, index) => index);
    const cut = redactFields({ list }) as { list: unknown[] };

    expect(cut.list).toHaveLength(MAX_ITEMS + 1);
    expect(cut.list.at(-1)).toBe('<99900 more items>');
    expect(redactFields({ list: [1, 2] })).toEqual({ list: [1, 2] });
    expect(redactFields({ list: Array.from({ length: MAX_ITEMS }, (_, index) => index) })).toEqual({
      list: Array.from({ length: MAX_ITEMS }, (_, index) => index),
    });

    const wide: Record<string, number> = {};
    for (let key = 0; key < 100_000; key += 1) wide[`key${String(key)}`] = key;
    wide.password = 1;
    const result = redactFields(wide) as Record<string, unknown>;
    expect(Object.keys(result)).toHaveLength(100_001);
    expect(result.password).toBe(REDACTED);
    expect(result.key99999).toBe(99_999);
  });

  it('SR-077: bytes are written as their size, never as themselves', () => {
    const result = redactFields({
      buffer: Buffer.from('secret-bytes'),
      array: new Uint8Array(4),
      raw: new ArrayBuffer(8),
    });

    expect(result).toEqual({
      buffer: '<binary 12 bytes>',
      array: '<binary 4 bytes>',
      raw: '<binary 8 bytes>',
    });
  });

  it('SR-098: an error anywhere in a log is written as its type, message and stack, and nothing of its fields', () => {
    const error = Object.assign(new Error('Request failed for asha@example.com'), {
      code: 'ECONNRESET',
      config: { headers: { Authorization: 'Bearer secret-token' } },
      response: { headers: { 'set-cookie': 's=1' } },
    });

    const result = redactFields({ details: { cause: error } }) as {
      details: { cause: Record<string, unknown> };
    };

    expect(Object.keys(result.details.cause).sort()).toEqual(['code', 'message', 'stack', 'type']);
    expect(result.details.cause.message).toBe('Request failed for <email>');
    expect(JSON.stringify(result)).not.toContain('secret-token');
  });

  it('SR-098: a value that says how it is written, a date, and what is not an object are left as they are', () => {
    const date = new Date('2026-11-26T09:00:00.000Z');
    class ObjectIdLike {
      toJSON(): string {
        return '66f0a1b2c3d4e5f6a7b8c9d0';
      }
    }
    const id = new ObjectIdLike();
    class Money {
      paise: number;
      token = 'x';
      constructor(paise: number) {
        this.paise = paise;
      }
    }

    expect(redactFields({ date, id, n: 5, s: 'text', b: true, none: null, u: undefined })).toEqual({
      date,
      id,
      n: 5,
      s: 'text',
      b: true,
      none: null,
      u: undefined,
    });
    // An instance of a class is read by its fields, like a plain object.
    expect(redactFields({ money: new Money(4900) })).toEqual({
      money: { paise: 4900, token: REDACTED },
    });
    expect(redactFields('text')).toBe('text');
    expect(redactFields(undefined)).toBeUndefined();
    expect(redactFields(null)).toBeNull();
    expect(
      redactFields(Object.assign(Object.create(null) as object, { password: 'x', ok: 1 })),
    ).toEqual({
      password: REDACTED,
      ok: 1,
    });
  });

  it('SR-098: the keys that a service adds have their value hidden too', () => {
    const result = redactFields(
      { 'x-edge-key': 'k', ok: 1, nested: { 'X-Edge-Key': 'k' } },
      normalizedKeys(['x-edge-key']),
    );

    expect(result).toEqual({ 'x-edge-key': REDACTED, ok: 1, nested: { 'X-Edge-Key': REDACTED } });
  });
});

describe('redactFields: the edges (RULES RT-22)', () => {
  it('SR-077, SR-098: every key of the list is redacted, in any case and with - or _', () => {
    const keys = [
      'authCode',
      'email_code',
      'verificationCode',
      'recovery-code',
      'recoveryCodes',
      'codeHash',
      'otpHash',
      'tokenHash',
      'recoveryCodeHash',
      'deliveryCode',
      'PAN',
      'panNumber',
      'bankAccount',
      'bank_account_number',
      'accountNumber',
      'email',
      'phone',
      'mobile',
      'mobileNumber',
      'address',
      'addressLine',
      'addressLine1',
      'address_line_2',
      'fullAddress',
      'otpCode',
      'set-cookie',
      'Proxy-Authorization',
    ];
    const redacted = redactFields(Object.fromEntries(keys.map((key) => [key, 'value'])));
    expect(redacted).toEqual(Object.fromEntries(keys.map((key) => [key, REDACTED])));
  });

  it('SR-098: a plain object with its own toJSON is still cleaned, with or without a prototype', () => {
    const plain = {
      password: 'Hunter2-secret',
      toJSON() {
        return { password: this.password };
      },
    };
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, plain);
    for (const value of [plain, bare]) {
      expect(JSON.stringify(redactFields({ value }))).toBe('{"value":{"password":"[redacted]"}}');
    }
  });

  it('SR-098: an object of a class that says how it is written, like a date or an id, is left to say it', () => {
    class Id {
      readonly password = 'Hunter2-secret';
      toJSON(): string {
        return 'id-1';
      }
    }
    const when = new Date('2026-11-29T10:00:00.000Z');
    expect(JSON.stringify(redactFields({ id: new Id(), when }))).toBe(
      '{"id":"id-1","when":"2026-11-29T10:00:00.000Z"}',
    );
  });

  it('CR-40: lists in lists are cut at the same depth as objects', () => {
    let deep: unknown = 'bottom';
    for (let level = 0; level < MAX_DEPTH + 2; level += 1) deep = [deep];
    let found = redactFields(deep);
    let depth = 0;
    while (Array.isArray(found)) {
      found = found[0] as unknown;
      depth += 1;
    }
    expect([depth, found]).toEqual([MAX_DEPTH, '<too deep>']);
  });
});
