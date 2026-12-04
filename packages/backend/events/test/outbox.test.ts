import { EVENT_MAX_BYTES } from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';

import { createOutbox } from '../src/outbox.ts';
import { aboutOrder, clockAt, orderPlaced, paymentCaptured } from './utils/fixtures.ts';

// A database and a session that only say what was asked of them: the checks before any write.
function fakeDb(): { db: Db; insertOne: ReturnType<typeof vi.fn> } {
  const insertOne = vi.fn(() => Promise.resolve({ acknowledged: true }));
  const db = { collection: () => ({ insertOne }) } as unknown as Db;
  return { db, insertOne };
}
const session = (inTransaction: boolean) =>
  ({ inTransaction: () => inTransaction }) as unknown as ClientSession;

describe('the outbox of a producer (docs/ARCHITECTURE.md §3 rules 1, 2, 7 and 8)', () => {
  const subscriptions = { 'commerce.order.placed': ['payments', 'notify'] };

  it('AC-PLATFORM-2: an event outside a transaction is refused, and nothing is written', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db, insertOne } = fakeDb();

    await expect(
      outbox.append(db, session(false), orderPlaced, aboutOrder('A', 1)),
    ).rejects.toThrow(
      'The event commerce.order.placed must be written in the transaction of its change.',
    );
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('SR-071: an event of another producer is refused', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db, insertOne } = fakeDb();

    await expect(
      outbox.append(db, session(true), paymentCaptured, {
        ...aboutOrder('A', 1),
        data: { paymentId: 'P' },
      }),
    ).rejects.toThrow('The event payments.payment.captured is of payments, not commerce.');
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('SR-077: an event that does not match its contract is refused with the fields, never their values', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db, insertOne } = fakeDb();
    const event = aboutOrder('A', 1);

    const refused = outbox.append(db, session(true), orderPlaced, {
      ...event,
      data: { orderId: 'secret-value-42', lines: 'many' as unknown as number },
    });

    await expect(refused).rejects.toThrow(
      /^The event commerce.order.placed is not right: lines must be a number\.$/,
    );
    await expect(refused).rejects.not.toThrow(/secret-value-42/);
    expect(insertOne).not.toHaveBeenCalled();
  });

  it('AC-PLATFORM-2: an event bigger than 16 KB is refused (§3 rule 7)', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db } = fakeDb();
    const event = aboutOrder('A', 1);

    await expect(
      outbox.append(db, session(true), orderPlaced, {
        ...event,
        data: { orderId: 'A'.repeat(17_000), lines: 1 },
      }),
    ).rejects.toThrow('The event commerce.order.placed is more than 16384 bytes');
  });

  it('AC-PLATFORM-2: an event of 16 KB exactly is taken (§3 rule 7)', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db, insertOne } = fakeDb();
    const sized = (orderId: string) => ({ ...aboutOrder('A', 1), data: { orderId, lines: 1 } });
    await outbox.append(db, session(true), orderPlaced, sized('A'));
    const first = insertOne.mock.calls[0] as unknown as [{ payload: string }];
    const room = EVENT_MAX_BYTES - Buffer.byteLength(first[0].payload);

    await outbox.append(db, session(true), orderPlaced, sized('A'.repeat(1 + room)));
    const largest = insertOne.mock.calls[1] as unknown as [{ payload: string }];
    expect(Buffer.byteLength(largest[0].payload)).toBe(EVENT_MAX_BYTES);
  });

  it('SR-077: each field of an event that is not right is named, one after the other', async () => {
    const outbox = createOutbox({ service: 'commerce', subscriptions, clock: clockAt() });
    const { db } = fakeDb();

    await expect(
      outbox.append(db, session(true), orderPlaced, {
        ...aboutOrder('A', 1),
        data: { orderId: 7 as unknown as string, lines: 'many' as unknown as number },
      }),
    ).rejects.toThrow(
      'The event commerce.order.placed is not right: orderId is required. lines must be a number.',
    );
  });

  it('SR-071: subscriptions are checked at boot: an event of another service, a wrong or twice given subscriber', () => {
    const clock = clockAt();
    expect(() =>
      createOutbox({
        service: 'commerce',
        subscriptions: { 'payments.payment.captured': ['finance'] },
        clock,
      }),
    ).toThrow(
      'The event payments.payment.captured is not of commerce, so commerce cannot send it.',
    );
    expect(() =>
      createOutbox({
        service: 'commerce',
        subscriptions: { 'commerce.order.placed': ['shop'] },
        clock,
      }),
    ).toThrow(
      'The subscriber shop is not <service> or <service>.<name>, with a service of the list.',
    );
    expect(() =>
      createOutbox({
        service: 'commerce',
        subscriptions: { 'commerce.order.placed': ['Finance'] },
        clock,
      }),
    ).toThrow(RangeError);
    // The whole name is <service> or <service>.<name>, not a part of it.
    for (const subscriber of ['xfinance', '1finance', 'finance!', 'finance.reviews-x']) {
      expect(
        () =>
          createOutbox({
            service: 'commerce',
            subscriptions: { 'commerce.order.placed': [subscriber] },
            clock,
          }),
        subscriber,
      ).toThrow(
        `The subscriber ${subscriber} is not <service> or <service>.<name>, with a service of the list.`,
      );
    }
    expect(() =>
      createOutbox({
        service: 'commerce',
        subscriptions: { 'commerce.order.placed': ['notify', 'notify'] },
        clock,
      }),
    ).toThrow('The subscriber notify of commerce.order.placed is given twice.');
    expect(() =>
      createOutbox({
        service: 'commerce',
        subscriptions: { 'commerce.order.placed': ['catalog.reviews', 'catalog'] },
        clock,
      }),
    ).not.toThrow();
  });
});
