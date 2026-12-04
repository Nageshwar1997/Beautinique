import { EVENT_MAX_BYTES } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { createInbox, onEvent, type DeliveryRequest } from '../src/inbox.ts';
import { clockAt, orderPlaced, recordingAlert, recordingLogger } from './utils/fixtures.ts';

// An inbox whose database is never reached: what it turns away before any read or write.
function inboxOf() {
  const logger = recordingLogger();
  const inbox = createInbox({
    subscriber: 'payments',
    client: Object.create(null) as MongoClient,
    db: { collection: () => Object.create(null) as unknown } as unknown as Db,
    clock: clockAt(),
    logger,
    alert: recordingAlert(),
    handlers: [onEvent(orderPlaced, () => Promise.resolve())],
  });
  return { inbox, logger };
}

const attempt = (payload: string): DeliveryRequest => ({
  subscriber: 'payments',
  payload,
  attempt: 1,
  maxAttempts: 8,
});
const head = { eventId: '6747a1b2c3d4e5f601234567', type: orderPlaced.type, version: 1 };
const headOf = (fields: Record<string, unknown>) =>
  JSON.stringify({ ...head, producer: 'commerce', ...fields });

describe('the inbox, before it reads the database (docs/ARCHITECTURE.md §3 rule 4)', () => {
  it('AC-PLATFORM-3: a try with no head of an event, or one no handler takes, is failed and told', async () => {
    const { inbox, logger } = inboxOf();
    const noHead = { subscriber: 'payments', type: undefined, version: undefined };
    const cases: [string, Record<string, unknown>][] = [
      ['not json', noHead],
      ['null', noHead],
      ['5', noHead],
      [headOf({ eventId: 5 }), noHead],
      [headOf({ type: 5 }), noHead],
      [headOf({ version: '1' }), noHead],
      [headOf({ producer: 5 }), noHead],
      [headOf({ data: 'x'.repeat(EVENT_MAX_BYTES) }), noHead],
      [
        headOf({ type: 'commerce.order.unknown' }),
        { subscriber: 'payments', type: 'commerce.order.unknown', version: 1 },
      ],
      [headOf({ version: 2 }), { subscriber: 'payments', type: orderPlaced.type, version: 2 }],
    ];

    for (const [payload, fields] of cases) {
      expect(await inbox.receive(attempt(payload)), payload.slice(0, 60)).toBe('failed');
      expect(logger.lines.at(-1), payload.slice(0, 60)).toStrictEqual({
        level: 'error',
        fields,
        message: 'An event came that no handler takes.',
      });
    }
  });

  it('AC-PLATFORM-3: an event that does not match its contract is failed before its last try, and told with its issues', async () => {
    const { inbox, logger } = inboxOf();

    expect(await inbox.receive(attempt(headOf({})))).toBe('failed');
    const told = logger.lines.at(-1);
    expect(told).toMatchObject({
      level: 'error',
      fields: { subscriber: 'payments', eventId: head.eventId },
      message: 'An event did not match its contract.',
    });
    const issues = told?.fields['issues'] as unknown[];
    expect(issues.length).toBeGreaterThan(0);
    for (const issue of issues) expect(issue).toEqual(expect.stringMatching(/\w/));
  });
});
