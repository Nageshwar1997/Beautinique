import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { OPS_ITEMS_MAX, serviceOpsSchema } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';

import { DEAD_LETTERS_COLLECTION } from '../src/inbox.ts';
import { dailyJobKinds, opsFacadeOf, opsImplementation, readServiceOps } from '../src/ops.ts';
import type { Ticker } from '../src/ticker.ts';
import { dailyJob, onTimer, TIMERS_COLLECTION } from '../src/timers.ts';

describe("a service's ops facade (D-508)", () => {
  it('is one object for each service, with the same three calls', () => {
    const audit = opsFacadeOf('audit');
    expect(opsFacadeOf('audit')).toBe(audit);
    expect(opsFacadeOf('media')).not.toBe(audit);
    expect(audit.service).toBe('audit');
    expect(Object.keys(audit.methods)).toEqual(['opsState', 'opsRetryDelivery', 'opsRetryTimer']);
    expect(audit.methods.opsState.output).toBe(serviceOpsSchema);
    expect(audit.methods.opsState.input.safeParse({ any: 1 }).success).toBe(false);
    expect(
      audit.methods.opsState.input.safeParse('all').error?.issues.map((issue) => issue.message),
    ).toEqual(['opsState takes nothing.']);
    expect(
      audit.methods.opsRetryDelivery.input.safeParse({ eventId: 'x', subscriber: 'audit' }).success,
    ).toBe(false);
    const letter = { eventId: 'a'.repeat(24), subscriber: 'audit.chain' };
    expect(audit.methods.opsRetryDelivery.input.parse(letter)).toEqual(letter);
    expect(
      audit.methods.opsRetryTimer.input.parse({ kind: 'audit.day.close', ref: '2026-12-13' }),
    ).toEqual({ kind: 'audit.day.close', ref: '2026-12-13' });
  });

  it("never tries a timer of another service's kind: nothing is read", async () => {
    const collection = vi.fn();
    const ops = opsImplementation({
      service: 'audit',
      db: { collection } as unknown as Db,
      clock: createFakeClock(new Date('2026-12-14T03:30:00.000Z')),
      timers: [],
      ticker: () => undefined,
      outbox: false,
    });
    const call = { actor: undefined, requestId: 'r-1' };
    expect(
      await ops.opsRetryTimer({ kind: 'media.retention.daily', ref: '2026-12-13' }, call),
    ).toBe(false);
    // `audit` alone is not the start of `auditx.`'s kinds either.
    expect(await ops.opsRetryTimer({ kind: 'auditx.day.close', ref: '2026-12-13' }, call)).toBe(
      false,
    );
    // Audit produces no events: its user may not read an outbox, so nothing is read for it.
    expect(
      await ops.opsRetryDelivery({ eventId: 'a'.repeat(24), subscriber: 'notify' }, call),
    ).toBe(false);
    expect(collection).not.toHaveBeenCalled();
  });

  it('RT-24: reads each list with its time limit, its index order and its limit; a ticker before its first pass has none', async () => {
    const reads: unknown[] = [];
    const collection = (name: string) => ({
      findOne: (filter: unknown, options: unknown) => {
        reads.push([name, 'findOne', filter, options]);
        return Promise.resolve(null);
      },
      countDocuments: (filter: unknown, options: unknown) => {
        reads.push([name, 'count', filter, options]);
        return Promise.resolve(0);
      },
      find: (filter: unknown, options: unknown) => ({
        limit: (most: number) => ({
          toArray: () => {
            reads.push([name, 'find', filter, options, most]);
            return Promise.resolve([]);
          },
        }),
      }),
    });
    const run = async () => {};
    const ops = await readServiceOps({
      db: { collection } as unknown as Db,
      timers: [dailyJob({ kind: 'audit.day.close', at: { hour: 0, minute: 5 }, run })],
      ticker: () => ({ lastSweepAt: () => null }) as unknown as Ticker,
    });

    expect(ops).toEqual({
      lastSweepAt: null,
      dailyJobs: [{ kind: 'audit.day.close', lastDoneDay: null, state: 'not_started' }],
      deadLetters: { open: 0, items: [] },
      failedTimers: [],
    });
    const time = { maxTimeMS: QUERY_MAX_TIME_MS };
    const refOnly = { projection: { _id: 0, ref: 1 }, ...time };
    const byKindRef = { kind: 1, ref: 1 };
    expect(reads).toHaveLength(5);
    expect(reads).toEqual(
      expect.arrayContaining([
        [TIMERS_COLLECTION, 'findOne', { kind: 'audit.day.close', status: 'pending' }, refOnly],
        [
          TIMERS_COLLECTION,
          'findOne',
          { kind: 'audit.day.close', status: 'failed' },
          { ...refOnly, sort: byKindRef },
        ],
        [DEAD_LETTERS_COLLECTION, 'count', { resolvedAt: null }, time],
        [
          DEAD_LETTERS_COLLECTION,
          'find',
          { resolvedAt: null },
          { ...time, sort: { resolvedAt: 1, failedAt: -1 } },
          OPS_ITEMS_MAX,
        ],
        [
          TIMERS_COLLECTION,
          'find',
          { status: 'failed' },
          { ...time, sort: byKindRef },
          OPS_ITEMS_MAX,
        ],
      ]),
    );
  });

  it('takes the daily jobs from the handlers that start a chain', () => {
    const run = async () => {};
    expect(
      dailyJobKinds([
        dailyJob({ kind: 'audit.day.close', at: { hour: 0, minute: 5 }, run }),
        onTimer('audit.entry.expire', run),
      ]),
    ).toEqual(['audit.day.close']);
  });
});
