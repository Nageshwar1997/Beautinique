import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { ERRORS, OPS_DAILY, OPS_HOURS } from '../src/collections.ts';
import {
  bandwidthTooFast,
  createOpsMonitor,
  createStatusWindow,
  MONTH_BANDWIDTH_BYTES,
  processProbe,
  type Measures,
} from '../src/ops.ts';
import { fakeDb } from './utils/fake-db.ts';
import { memoryLogger } from './utils/lines.ts';

const START = new Date('2026-12-10T10:00:30.000Z');

describe('the share of 5xx of the last 5 minutes (§3.3 rule 2)', () => {
  it('is told only over 50 requests, and forgets the minutes that are past', () => {
    const window = createStatusWindow();
    for (let index = 0; index < 49; index += 1) window.observe(200, START);
    window.observe(503, START);
    expect(window.percent(START)).toBe(2);
    window.observe(500, START);
    expect(window.percent(START)).toBe(3.9);

    const later = new Date(START.getTime() + 5 * 60_000);
    expect(window.percent(later)).toBeUndefined();
  });

  it('is undefined below 50 requests', () => {
    const window = createStatusWindow();
    window.observe(500, START);
    expect(window.percent(START)).toBeUndefined();
  });
});

describe("SR-105: the bytes' pace", () => {
  it('is too fast at 3 times the day share of the month', () => {
    const hourAtPace = (3 * MONTH_BANDWIDTH_BYTES) / 30 / 24;
    expect(bandwidthTooFast(hourAtPace)).toBe(false);
    expect(bandwidthTooFast(hourAtPace + 1_000)).toBe(true);
    expect(bandwidthTooFast(1_000, 1_000)).toBe(true);
  });
});

describe('the process probe', () => {
  it('measures the memory and the event loop in whole numbers', () => {
    const probe = processProbe();
    try {
      const measures = probe() as Measures;
      expect(measures.rssMb).toBeGreaterThan(0);
      expect(Number.isInteger(measures.heapUsedMb)).toBe(true);
      expect(measures.eventLoopDelayMs).toBeGreaterThanOrEqual(0);
    } finally {
      probe.stop();
    }
  });
});

describe('the ops monitor (§3.3, D-493)', () => {
  const setup = (measures: () => Measures, percent?: number) => {
    const clock = createFakeClock(START);
    const { db, collection } = fakeDb({ [OPS_DAILY]: 'day' });
    const calls: { call: string; kind: string; key: string; details?: unknown }[] = [];
    const logger = memoryLogger();
    const monitor = createOpsMonitor({
      db,
      clock,
      logger,
      probes: [
        measures,
        () => {
          throw new Error('a probe broke');
        },
      ],
      raise: (kind, key, details) => {
        calls.push({ call: 'raise', kind, key, details });
        return Promise.resolve();
      },
      resolve: (kind, key) => {
        calls.push({ call: 'resolve', kind, key });
        return Promise.resolve();
      },
      instance: 'p1',
      serverErrorPercent: () => percent,
    });
    return { monitor, clock, calls, logger, collection };
  };

  it('raises a measure over its threshold once, and resolves it once when it is back', async () => {
    let rssMb = 450;
    const { monitor, calls, logger } = setup(() => ({ rssMb, deadLetters: 0 }));

    await monitor.sample();
    await monitor.sample();
    rssMb = 300;
    await monitor.sample();
    await monitor.sample();

    const threshold = calls.filter((call) => call.kind === 'logs.ops.threshold');
    expect(threshold).toEqual([
      {
        call: 'raise',
        kind: 'logs.ops.threshold',
        key: 'rssMb',
        details: { measure: 'rssMb', value: 450, threshold: 400 },
      },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'rssMb' },
    ]);
    expect(logger.errors.map((line) => line.message)).toContain(
      'A probe of the ops snapshot failed.',
    );
  });

  it('a dead letter, the 5xx share and a fast hour of bytes are alerts too', async () => {
    const bytes = MONTH_BANDWIDTH_BYTES;
    const { monitor, calls } = setup(() => ({ deadLetters: 1, bytesSentHour: bytes }), 2.5);

    const measures = await monitor.sample();

    expect(measures.serverErrorPercent).toBe(2.5);
    const alerts = calls.filter((call) => call.kind !== 'logs.day.summary');
    expect(alerts.map((call) => [call.kind, call.key])).toEqual([
      ['logs.ops.threshold', 'deadLetters'],
      ['logs.ops.threshold', 'serverErrorPercent'],
      ['logs.bandwidth.fast', 'bytesSentHour'],
    ]);
  });

  it('writes an hour when the next begins, with its samples, largest and mean', async () => {
    let rssMb = 100;
    const { monitor, clock, collection } = setup(() => ({ rssMb }));
    await monitor.sample();
    rssMb = 200;
    clock.advance(60_000);
    await monitor.sample();
    clock.advance(3_600_000);
    await monitor.sample();

    expect(collection(OPS_HOURS).docs).toEqual([
      {
        hour: new Date('2026-12-10T10:00:00.000Z'),
        instance: 'p1',
        samples: 2,
        measures: { rssMb: { max: 200, mean: 150 } },
      },
    ]);
    await monitor.flush();
    await monitor.flush();
    expect(collection(OPS_HOURS).docs).toHaveLength(2);
  });

  it("sums the day before once, from its hours and errors, and tells the owner's ops box", async () => {
    const { monitor, calls, collection } = setup(() => ({}));
    const yesterday = new Date('2026-12-09T05:00:00.000Z');
    collection(OPS_HOURS).docs.push(
      {
        hour: yesterday,
        instance: 'p1',
        samples: 60,
        measures: { rssMb: { max: 310, mean: 200 }, eventLoopDelayMs: { max: 40, mean: 5 } },
      },
      {
        hour: new Date('2026-12-09T06:00:00.000Z'),
        instance: 'p2',
        samples: 60,
        measures: { rssMb: { max: 350, mean: 220 }, serverErrorPercent: { max: 1.5, mean: 0.2 } },
      },
      // Today's hour is not the day before's.
      { hour: START, instance: 'p1', samples: 1, measures: { rssMb: { max: 999, mean: 999 } } },
    );
    collection(ERRORS).docs.push(
      { fingerprint: 'a', count: 3, recordedAt: yesterday },
      { fingerprint: 'a', count: 2, recordedAt: yesterday },
      { fingerprint: 'b', count: 1, recordedAt: yesterday },
    );

    await monitor.sample();
    await monitor.sample();

    expect(collection(OPS_DAILY).docs).toEqual([
      {
        day: '2026-12-09',
        ops: { rssMbMax: 350, eventLoopDelayMsMax: 40, serverErrorPercentMax: 1.5 },
        errors: { count: 6, fingerprints: 2 },
        createdAt: START,
      },
    ]);
    expect(calls).toEqual([
      {
        call: 'raise',
        kind: 'logs.day.summary',
        key: '2026-12-09',
        details: {
          day: '2026-12-09',
          errors: 6,
          fingerprints: 2,
          rssMbMax: 350,
          eventLoopDelayMsMax: 40,
          serverErrorPercentMax: 1.5,
        },
      },
    ]);
  });

  it('a day another process summed already is not told again', async () => {
    const { monitor, calls, collection } = setup(() => ({}));
    collection(OPS_DAILY).docs.push({ day: '2026-12-09' });

    await monitor.sample();

    expect(calls).toEqual([]);
    expect(collection(OPS_DAILY).docs).toHaveLength(1);
  });

  it('a write that fails is a log line, and the sample still answers', async () => {
    const { monitor, collection, logger } = setup(() => ({ rssMb: 1 }));
    collection(OPS_DAILY).state.failWrites = true;

    await expect(monitor.sample()).resolves.toMatchObject({ rssMb: 1 });
    expect(logger.errors.map((line) => line.message)).toContain(
      'The ops snapshot could not be written.',
    );
  });
});
