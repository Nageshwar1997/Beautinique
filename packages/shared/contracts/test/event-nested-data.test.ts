import { describe, expect, it } from 'vitest';
import {
  array,
  discriminatedUnion,
  intersection,
  lazy,
  literal,
  record,
  strictObject,
  string,
  tuple,
  union,
  type ZodRawShape,
  type ZodType,
} from 'zod';

import { defineEvent, identityAuditActions } from '../src/index.ts';

const define = (data: ZodRawShape) => () =>
  defineEvent({ type: 'commerce.order.placed', version: 1, data, description: 'd' });

// The refusal, with the paths of the names in `data` that never go in an event.
const refusal = (paths: string) =>
  `The event commerce.order.placed has ${paths} in its data: a secret, a code or personal data never goes in an event.`;

describe('defineEvent: a name that never goes in an event, at any depth (docs/ARCHITECTURE.md §3 rule 8)', () => {
  it('SR-015, SR-063: in an object inside the data, named by its path', () => {
    expect(define({ shipping: strictObject({ address: string() }) })).toThrow(
      refusal('shipping.address'),
    );
    expect(
      define({ order: strictObject({ buyer: strictObject({ password: string() }) }) }),
    ).toThrow(refusal('order.buyer.password'));
  });

  it('SR-054, SR-077: in the item of a list, the value of a record and the parts of a tuple', () => {
    expect(define({ lines: array(strictObject({ pan: string() })) })).toThrow(
      refusal('lines[].pan'),
    );
    expect(define({ byId: record(string(), strictObject({ secret: string() })) })).toThrow(
      refusal('byId[].secret'),
    );
    expect(
      define({
        pair: tuple([strictObject({ cookie: string() })], strictObject({ apiKey: string() })),
      }),
    ).toThrow(refusal('pair[].cookie, pair[].apiKey'));
  });

  it('SR-063: inside optional, nullable and default, a pipe and an intersection', () => {
    expect(
      define({
        maybe: strictObject({ otp: string() }).optional(),
        empty: strictObject({ token: string() }).nullable().default(null),
      }),
    ).toThrow(refusal('maybe.otp, empty.token'));
    expect(
      define({
        moved: strictObject({ deliveryCode: string() }).transform((value) => value),
        both: intersection(strictObject({ accessToken: string() }), strictObject({ id: string() })),
      }),
    ).toThrow(refusal('moved.deliveryCode, both.accessToken'));
  });

  it('SR-054: in each option of a union and of a discriminated union', () => {
    expect(
      define({
        payer: union([strictObject({ bankAccount: string() }), string()]),
        paidBy: discriminatedUnion('kind', [
          strictObject({ kind: literal('upi'), vpa: string() }),
          strictObject({ kind: literal('bank'), accountNumber: string() }),
        ]),
      }),
    ).toThrow(refusal('payer.bankAccount, paidBy.accountNumber'));
  });

  it('SR-063: one schema in two places is refused at both', () => {
    const person = strictObject({ password: string() });
    expect(define({ buyer: person, seller: person })).toThrow(
      refusal('buyer.password, seller.password'),
    );
  });

  it('CR-12: a schema that holds itself is walked once on each path, so the check ends', () => {
    const category: ZodType = strictObject({
      name: string(),
      get children() {
        return array(category);
      },
    });
    expect(define({ category })).not.toThrow();

    const thread: ZodType = lazy(() =>
      strictObject({ refreshToken: string(), replies: array(thread) }),
    );
    expect(define({ thread })).toThrow(refusal('thread.refreshToken'));
  });

  it('SR-071: the ids of those things are fine at any depth, and the audit events still define', () => {
    expect(
      define({
        shipping: strictObject({
          addressId: string(),
          lines: array(strictObject({ id: string() })),
        }),
      }),
    ).not.toThrow();
    expect(identityAuditActions.event.type).toBe('identity.audit.recorded');
  });
});
