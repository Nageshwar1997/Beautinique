import { describe, expect, test } from 'vitest';

import {
  COUNTED_KEYS_MAX,
  createSecurityCounter,
  MANY_NETWORKS,
  singleRecord,
} from '../src/security.ts';
import { securityEvent } from './utils/fixtures.ts';

const at = (iso: string) => new Date(iso);

describe('a single security event (SR-100 rule 2)', () => {
  test('is one record of its own, with its browser, session and request', () => {
    expect(singleRecord(securityEvent({ sessionId: 'ses-3' }))).toEqual({
      kind: 'identity.signIn.failed',
      counted: false,
      count: 1,
      accountId: 'acc-3',
      personId: 'per-3',
      app: 'customer',
      sessionId: 'ses-3',
      ip: '2001:db8:1:2:3:4:5:6',
      browser: 'Mozilla/5.0 (test)',
      requestId: 'req-3',
      firstAt: at('2026-12-03T09:02:10.000Z'),
      lastAt: at('2026-12-03T09:02:10.000Z'),
    });
  });
});

describe('the minute counts (SR-100 rule 2, D-486 rule 5)', () => {
  test('1,000 wrong passwords of one account from one /64 in a minute are one record', () => {
    const counter = createSecurityCounter();
    for (let index = 0; index < 1_000; index += 1) {
      const second = String(10 + (index % 40)).padStart(2, '0');
      expect(
        counter.add(
          securityEvent({
            ip: `2001:db8:1:2::${(index % 200).toString(16)}`,
            at: `2026-12-03T09:02:${second}.000Z`,
          }),
        ),
      ).toEqual([]);
    }
    expect(counter.size).toBe(1);
    expect(counter.drain()).toEqual([
      {
        kind: 'identity.signIn.failed',
        counted: true,
        count: 1_000,
        accountId: 'acc-3',
        personId: 'per-3',
        app: 'customer',
        sessionId: null,
        ip: '2001:db8:1:2::/64',
        browser: null,
        requestId: null,
        firstAt: at('2026-12-03T09:02:10.000Z'),
        lastAt: at('2026-12-03T09:02:49.000Z'),
      },
    ]);
    expect(counter.size).toBe(0);
  });

  test('another kind, network or account is another count; no IP or account is its own', () => {
    const counter = createSecurityCounter();
    counter.add(securityEvent());
    counter.add(securityEvent({ kind: 'identity.code.failed' }));
    counter.add(securityEvent({ ip: '203.0.113.7' }));
    counter.add(securityEvent({ accountId: 'acc-4' }));
    counter.add(securityEvent({ ip: null, accountId: null }));
    counter.add(securityEvent({ ip: null, accountId: null }));
    const records = counter.drain();
    expect(
      records.map((record) => [record.kind, record.ip, record.accountId, record.count]),
    ).toEqual([
      ['identity.signIn.failed', '2001:db8:1:2::/64', 'acc-3', 1],
      ['identity.code.failed', '2001:db8:1:2::/64', 'acc-3', 1],
      ['identity.signIn.failed', '203.0.113.7', 'acc-3', 1],
      ['identity.signIn.failed', '2001:db8:1:2::/64', 'acc-4', 1],
      ['identity.signIn.failed', null, null, 2],
    ]);
  });

  test('a new minute gives the counts of the one before; a late event counts in the one held', () => {
    const counter = createSecurityCounter();
    counter.add(securityEvent({ at: '2026-12-03T09:02:59.000Z' }));
    const ended = counter.add(securityEvent({ at: '2026-12-03T09:03:00.000Z' }));
    expect(ended.map((record) => [record.count, record.firstAt])).toEqual([
      [1, at('2026-12-03T09:02:59.000Z')],
    ]);
    expect(counter.add(securityEvent({ at: '2026-12-03T09:02:58.000Z' }))).toEqual([]);
    expect(counter.drain()).toMatchObject([
      {
        count: 2,
        firstAt: at('2026-12-03T09:02:58.000Z'),
        lastAt: at('2026-12-03T09:03:00.000Z'),
      },
    ]);
  });

  test('due gives the counts only once their minute has ended', () => {
    const counter = createSecurityCounter();
    expect(counter.due(at('2026-12-03T10:00:00.000Z'))).toEqual([]);
    counter.add(securityEvent({ at: '2026-12-03T09:02:10.000Z' }));
    expect(counter.due(at('2026-12-03T09:02:59.999Z'))).toEqual([]);
    expect(counter.due(at('2026-12-03T09:03:00.000Z'))).toHaveLength(1);
    expect(counter.size).toBe(0);
    expect(counter.due(at('2026-12-03T09:04:00.000Z'))).toEqual([]);
  });

  test('past the limit of keys, every new one goes in one count of its kind with no account', () => {
    expect(COUNTED_KEYS_MAX).toBe(10_000);
    const counter = createSecurityCounter(2);
    counter.add(securityEvent({ ip: '203.0.113.1' }));
    counter.add(securityEvent({ ip: '203.0.113.2' }));
    counter.add(securityEvent({ ip: '203.0.113.3' }));
    counter.add(securityEvent({ ip: '203.0.113.4', accountId: 'acc-9' }));
    counter.add(securityEvent({ ip: '203.0.113.1' }));
    expect(counter.size).toBe(3);
    const records = counter.drain();
    expect(records.map((record) => [record.ip, record.accountId, record.count])).toEqual([
      ['203.0.113.1', 'acc-3', 2],
      ['203.0.113.2', 'acc-3', 1],
      [MANY_NETWORKS, null, 2],
    ]);
    expect(records[2]).toMatchObject({ personId: null, app: null });
  });
});
