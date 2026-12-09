import { describe, expect, it } from 'vitest';
import { number, string } from 'zod';

import { defineEvent, EVENT_MAX_BYTES, eventEnvelopeSchema } from '../src/index.ts';

// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const orderPlaced = defineEvent({
    type: 'commerce.order.placed',
    version: 1,
    data: {
      orderId: string('orderId is required.'),
      totalPaise: number('totalPaise must be a number.')
        .int('totalPaise must be a whole number.')
        .min(0, 'totalPaise must be at least 0.'),
    },
    description: 'A customer placed an order.',
  });
  return { orderPlaced };
};

const envelope = {
  eventId: 'evt_1',
  type: 'commerce.order.placed',
  version: 1,
  occurredAt: '2026-11-26T09:00:00.000Z',
  producer: 'commerce',
  aggregate: { type: 'order', id: '66f0a1b2c3d4e5f6a7b8c9d0', version: 3 },
  actor: { type: 'account', id: '66f0a1b2c3d4e5f6a7b8c9d1' },
  correlationId: 'corr_1',
  causationId: 'cause_1',
  data: { orderId: '66f0a1b2c3d4e5f6a7b8c9d0', totalPaise: 4900 },
};

describe('defineEvent', () => {
  it('SR-071: keeps the type, the version, the producer and an envelope for them', () => {
    const { orderPlaced } = fixtures();
    expect(orderPlaced).toMatchObject({
      type: 'commerce.order.placed',
      version: 1,
      producer: 'commerce',
    });
    expect(Object.isFrozen(orderPlaced)).toBe(true);
    expect(orderPlaced.schema.safeParse(envelope).success).toBe(true);
  });

  it('SR-071: an event of another producer, type or version is refused', () => {
    const { orderPlaced } = fixtures();
    expect(orderPlaced.schema.safeParse({ ...envelope, producer: 'catalog' }).success).toBe(false);
    expect(
      orderPlaced.schema.safeParse({ ...envelope, type: 'commerce.order.cancelled' }).success,
    ).toBe(false);
    expect(orderPlaced.schema.safeParse({ ...envelope, version: 2 }).success).toBe(false);
  });

  it('SR-071: the data has the fields of the event and no more, no less', () => {
    const { orderPlaced } = fixtures();
    const data = envelope.data;
    expect(
      orderPlaced.schema.safeParse({ ...envelope, data: { ...data, note: 'x' } }).success,
    ).toBe(false);
    expect(
      orderPlaced.schema.safeParse({ ...envelope, data: { orderId: data.orderId } }).success,
    ).toBe(false);
    expect(
      orderPlaced.schema.safeParse({ ...envelope, data: { ...data, totalPaise: 49.5 } }).success,
    ).toBe(false);
  });

  it('SR-071: the envelope has no other field, and its parts have their form', () => {
    const { orderPlaced } = fixtures();
    expect(orderPlaced.schema.safeParse({ ...envelope, extra: 1 }).success).toBe(false);
    expect(orderPlaced.schema.safeParse({ ...envelope, occurredAt: '26 Nov 2026' }).success).toBe(
      false,
    );
    expect(
      orderPlaced.schema.safeParse({ ...envelope, actor: { type: 'robot', id: 'x' } }).success,
    ).toBe(false);
    expect(
      orderPlaced.schema.safeParse({
        ...envelope,
        aggregate: { type: 'order', id: '', version: 0 },
      }).success,
    ).toBe(false);
    expect(orderPlaced.schema.safeParse({ ...envelope, correlationId: '' }).success).toBe(false);
  });

  it('SR-071: the plain envelope takes any data, for the dispatcher that has not yet found the event', () => {
    expect(eventEnvelopeSchema.safeParse(envelope).success).toBe(true);
    expect(eventEnvelopeSchema.safeParse({ ...envelope, type: 'order.placed' }).success).toBe(
      false,
    );
    expect(eventEnvelopeSchema.safeParse({ ...envelope, producer: 'shop' }).success).toBe(false);
  });

  it('CR-12: the type is <service>.<aggregate>.<pastTense>, and the version a whole number from 1', () => {
    const make =
      (type: string, version = 1) =>
      () =>
        defineEvent({ type: type as never, version, data: {}, description: 'd' });

    expect(make('commerce.orderLine.delivered')).not.toThrow();
    expect(make('finance.creditNote.issued')).not.toThrow();
    for (const wrong of [
      'placed',
      'commerce.placed',
      'shop.order.placed',
      'commerce.Order.placed',
      'commerce.order.Placed',
      '',
    ]) {
      expect(make(wrong), wrong).toThrow('not <service>.<aggregate>.<pastTense>');
    }
    expect(make('commerce.order.placed', 0)).toThrow('whole number from 1');
    expect(make('commerce.order.placed', 1.5)).toThrow('whole number from 1');
  });

  it('SR-015, SR-054, SR-063, SR-077: a secret, a code or personal data never goes in the data', () => {
    for (const key of [
      'otp',
      'password',
      'passwordHash',
      'token',
      'accessToken',
      'secret',
      'apiKey',
      'cookie',
      'deliveryCode',
      'pan',
      'bankAccount',
      'accountNumber',
      'address',
      'OTP',
      'Address',
    ]) {
      expect(
        () =>
          defineEvent({
            type: 'identity.account.created',
            version: 1,
            data: { [key]: string(`${key} is required.`) },
            description: 'd',
          }),
        key,
      ).toThrow('never goes in an event');
    }
    // Ids of those things are fine: whoever needs more asks the owner.
    expect(() =>
      defineEvent({
        type: 'identity.account.created',
        version: 1,
        data: {
          accountId: string('accountId is required.'),
          addressId: string('addressId is required.'),
        },
        description: 'd',
      }),
    ).not.toThrow();
  });
});

describe('defineEvent: the messages of one event', () => {
  const messages = (value: unknown) =>
    fixtures()
      .orderPlaced.schema.safeParse(value)
      .error?.issues.map((issue) => issue.message);

  it('SR-071: says what the event must be, by the name of the field', () => {
    expect(messages({ ...envelope, type: 'commerce.order.cancelled' })).toEqual([
      'type must be commerce.order.placed.',
    ]);
    expect(messages({ ...envelope, version: 2 })).toEqual(['version must be 1.']);
    expect(messages({ ...envelope, producer: 'catalog' })).toEqual(['producer must be commerce.']);
    expect(messages({ ...envelope, data: { ...envelope.data, note: 'x' } })).toEqual([
      'The data of commerce.order.placed has only orderId, totalPaise.',
    ]);
    expect(messages({ ...envelope, data: { orderId: 'o1', totalPaise: 49.5 } })).toEqual([
      'totalPaise must be a whole number.',
    ]);
  });

  it('SR-071: an event with no field in its data says that it has none', () => {
    const reset = defineEvent({
      type: 'catalog.home.refreshed',
      version: 1,
      data: {},
      description: 'The home page was refreshed.',
    });
    const empty = { ...envelope, type: 'catalog.home.refreshed', producer: 'catalog', data: {} };

    expect(reset.schema.safeParse(empty).success).toBe(true);
    expect(
      reset.schema
        .safeParse({ ...empty, data: { x: 1 } })
        .error?.issues.map((issue) => issue.message),
    ).toEqual(['The data of catalog.home.refreshed has no fields.']);
  });
});

describe('eventEnvelopeSchema: the messages', () => {
  const messages = (value: unknown) =>
    eventEnvelopeSchema.safeParse(value).error?.issues.map((issue) => issue.message);

  it('SR-071: says what is wrong, by the name of the field', () => {
    expect(messages({ ...envelope, eventId: '' })).toEqual(['eventId must not be empty.']);
    expect(messages({ ...envelope, eventId: 'x'.repeat(65) })).toEqual([
      'eventId must be at most 64 characters.',
    ]);
    expect(messages({ ...envelope, type: 'placed' })).toEqual([
      'type must be <service>.<aggregate>.<pastTense>, with a service of the list.',
    ]);
    expect(messages({ ...envelope, version: 0 })).toEqual(['version must be at least 1.']);
    expect(messages({ ...envelope, version: 1.5 })).toEqual(['version must be a whole number.']);
    expect(messages({ ...envelope, occurredAt: '26 Nov 2026' })).toEqual([
      'occurredAt must be a UTC date and time, like 2026-11-26T09:00:00.000Z.',
    ]);
    expect(messages({ ...envelope, producer: 'shop' })).toEqual([
      'producer must be a service of the list.',
    ]);
    expect(messages({ ...envelope, actor: { type: 'robot', id: 'x' } })).toEqual([
      'actor.type must be account or system.',
    ]);
    expect(messages({ ...envelope, correlationId: '' })).toEqual([
      'correlationId must not be empty.',
    ]);
    expect(messages({ ...envelope, aggregate: { type: 'order', id: '', version: 0 } })).toEqual([
      'aggregate.id must not be empty.',
    ]);
    expect(messages({ ...envelope, extra: 1 })).toEqual([
      'An event must have the fields of the envelope and nothing else.',
    ]);
  });
});

describe('EVENT_MAX_BYTES', () => {
  it('SR-071: an event is at most 16 KB', () => {
    expect(EVENT_MAX_BYTES).toBe(16_384);
  });
});

describe('eventEnvelopeSchema: every message (RULES RT-22)', () => {
  const messages = (value: unknown) =>
    eventEnvelopeSchema.safeParse(value).error?.issues.map((issue) => issue.message);
  const long = 'x'.repeat(65);

  it('SR-071: a field of the wrong type says it is required, or what it must be', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ eventId: 5 }, 'eventId is required.'],
      [{ type: 5 }, 'type is required.'],
      [{ version: '1' }, 'version must be a number.'],
      [{ correlationId: 5 }, 'correlationId is required.'],
      [{ causationId: 5 }, 'causationId is required.'],
      [{ aggregate: 'order' }, 'aggregate must be { type, id, version }.'],
      [{ aggregate: { ...envelope.aggregate, type: 5 } }, 'aggregate.type is required.'],
      [{ aggregate: { ...envelope.aggregate, id: 5 } }, 'aggregate.id is required.'],
      [
        { aggregate: { ...envelope.aggregate, version: 'v' } },
        'aggregate.version must be a number.',
      ],
      [{ actor: 'account' }, 'actor must be { type, id }.'],
      [{ actor: { ...envelope.actor, id: 5 } }, 'actor.id is required.'],
    ];
    for (const [change, message] of cases) {
      expect(messages({ ...envelope, ...change }), message).toEqual([message]);
    }
  });

  it('SR-071: an empty, too long or out of range value says so', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ causationId: '' }, 'causationId must not be empty.'],
      [{ causationId: long }, 'causationId must be at most 64 characters.'],
      [{ correlationId: long }, 'correlationId must be at most 64 characters.'],
      [{ aggregate: { ...envelope.aggregate, type: '' } }, 'aggregate.type must not be empty.'],
      [
        { aggregate: { ...envelope.aggregate, type: long } },
        'aggregate.type must be at most 64 characters.',
      ],
      [
        { aggregate: { ...envelope.aggregate, id: long } },
        'aggregate.id must be at most 64 characters.',
      ],
      [
        { aggregate: { ...envelope.aggregate, version: 1.5 } },
        'aggregate.version must be a whole number.',
      ],
      [
        { aggregate: { ...envelope.aggregate, version: -1 } },
        'aggregate.version must be at least 0.',
      ],
      [{ actor: { ...envelope.actor, id: '' } }, 'actor.id must not be empty.'],
      [{ actor: { ...envelope.actor, id: long } }, 'actor.id must be at most 64 characters.'],
    ];
    for (const [change, message] of cases) {
      expect(messages({ ...envelope, ...change }), message).toEqual([message]);
    }
  });

  it('SR-071: an event the system raised, with a version 0 aggregate, is an event', () => {
    expect(
      messages({
        ...envelope,
        actor: { type: 'system', id: 'ticker' },
        aggregate: { ...envelope.aggregate, version: 0 },
      }),
    ).toBeUndefined();
  });

  it('SR-015, SR-063: a refresh token never goes in the data, and the refusal names the field', () => {
    expect(() =>
      defineEvent({
        type: 'identity.session.refreshed',
        version: 1,
        data: { refreshToken: string('refreshToken is required.') },
        description: 'd',
      }),
    ).toThrow(
      'The event identity.session.refreshed has refreshToken in its data: a secret, a code or personal data never goes in an event.',
    );
  });
});

describe('defineEvent: several fields that never go in an event', () => {
  it('SR-063: the refusal names each of them', () => {
    expect(() =>
      defineEvent({
        type: 'identity.account.created',
        version: 1,
        data: { password: string('password is required.'), otp: string('otp is required.') },
        description: 'd',
      }),
    ).toThrow('has password, otp in its data');
  });
});
