import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, it } from 'vitest';

import { ERRORS, OPS_DAILY, OPS_HOURS } from '../src/collections.ts';
import {
  bandwidthTooFast,
  combineParts,
  createOpsMonitor,
  createStatusWindow,
  detailOf,
  MONTH_BANDWIDTH_BYTES,
  OPS_THRESHOLDS,
  PROBE_TIMEOUT_MS,
  processProbe,
  SUMMED_MEASURES,
  type Measures,
  type PartsProbe,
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
  const setup = (measures: () => Measures, percent: () => number | undefined = () => undefined) => {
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
      serverErrorPercent: percent,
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
      // The first look at a measure under its threshold puts right what an earlier process raised.
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'deadLetters' },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'rssMb' },
    ]);
    expect(logger.errors.map((line) => line.message)).toContain(
      'A probe of the ops snapshot failed.',
    );
  });

  it('tells a measure that stays over its threshold again every 10 minutes, with its value now', async () => {
    let rssMb = 450;
    const { monitor, clock, calls } = setup(() => ({ rssMb }));
    const told: string[] = [];
    for (let minute = 0; minute <= 25; minute += 1) {
      const before = calls.length;
      await monitor.sample();
      for (const { call, details } of calls.slice(before).filter((one) => one.key === 'rssMb')) {
        const value = (details as { value: number } | undefined)?.value ?? 'back';
        told.push(`${String(minute)} ${call} ${String(value)}`);
      }
      clock.advance(60_000);
      rssMb = minute === 23 ? 300 : rssMb + 1;
    }
    expect(told).toEqual(['0 raise 450', '10 raise 460', '20 raise 470', '24 resolve back']);
  });

  it('D-512: a new process puts right, once, what an earlier one raised and left open', async () => {
    // The process that raised the alert slept: the next one starts with the measure back under.
    const { monitor, calls } = setup(() => ({ rssMb: 300 }));

    await monitor.sample();
    await monitor.sample();

    expect(calls.filter((call) => call.kind === 'logs.ops.threshold')).toEqual([
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'rssMb' },
    ]);
  });

  it('D-512: a measure over at the first look is raised, never put right first', async () => {
    const { monitor, calls } = setup(() => ({ rssMb: 450 }));

    await monitor.sample();
    await monitor.sample();

    expect(
      calls
        .filter((call) => call.kind === 'logs.ops.threshold')
        .map(({ call, key }) => `${call} ${key}`),
    ).toEqual(['raise rssMb']);
  });

  it('a dead letter, the 5xx share and a fast hour of bytes are alerts too', async () => {
    const bytes = MONTH_BANDWIDTH_BYTES;
    const { monitor, calls } = setup(
      () => ({ deadLetters: 1, bytesSentHour: bytes }),
      () => 2.5,
    );

    const measures = await monitor.sample();

    expect(measures.serverErrorPercent).toBe(2.5);
    const alerts = calls.filter((call) => call.kind !== 'logs.day.summary');
    expect(alerts.map((call) => [call.kind, call.key])).toEqual([
      ['logs.ops.threshold', 'deadLetters'],
      ['logs.ops.threshold', 'serverErrorPercent'],
      ['logs.bandwidth.fast', 'bytesSentHour'],
    ]);
    // Notify takes text or a whole number: a share goes as text (D-494).
    expect(alerts[1]?.details).toEqual({
      measure: 'serverErrorPercent',
      value: '2.5',
      threshold: 2,
    });
    expect(detailOf(2)).toBe(2);
    expect(detailOf(0.5)).toBe('0.5');
  });

  it('the 5xx alert closes after 5 snapshots with too few requests, and opens again', async () => {
    let percent: number | undefined = 40;
    const { monitor, clock, calls } = setup(
      () => ({}),
      () => percent,
    );
    const step = async (times: number) => {
      const before = calls.length;
      for (let time = 0; time < times; time += 1) {
        await monitor.sample();
        clock.advance(60_000);
      }
      return calls
        .slice(before)
        .filter(({ key }) => key === 'serverErrorPercent')
        .map(({ call }) => call);
    };
    expect(await step(2)).toEqual(['raise']);
    percent = undefined;
    expect(await step(4)).toEqual([]);
    // A share in between is a new count: it did not stay quiet.
    percent = 40;
    expect(await step(1)).toEqual([]);
    percent = undefined;
    expect(await step(4)).toEqual([]);
    expect(await step(1)).toEqual(['resolve']);
    expect(await step(10)).toEqual([]);
    percent = 40;
    expect(await step(1)).toEqual(['raise']);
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
        // 15:00 IST.
        hour: new Date('2026-12-10T09:30:00.000Z'),
        instance: 'p1',
        samples: 2,
        measures: { rssMb: { max: 200, mean: 150 } },
      },
    ]);
    await monitor.flush();
    await monitor.flush();
    expect(collection(OPS_HOURS).docs).toHaveLength(2);
  });

  it('the mean of a measure is of the samples that have it', async () => {
    let answers = false;
    const { monitor, clock, collection } = setup(() => {
      answers = !answers;
      return answers ? { rssMb: 50, redisConnections: 7 } : { redisConnections: 7 };
    });
    for (let sample = 0; sample < 10; sample += 1) {
      await monitor.sample();
      clock.advance(60_000);
    }
    await monitor.flush();
    expect(collection(OPS_HOURS).docs[0]).toMatchObject({
      samples: 10,
      measures: { rssMb: { max: 50, mean: 50 }, redisConnections: { max: 7, mean: 7 } },
    });
  });

  it('the last minutes of an IST day are in the summary of that day', async () => {
    let rssMb = 100;
    const { monitor, clock, collection } = setup(() => ({ rssMb }));
    // 23:20 IST on 10 December, then 23:40 IST, then 00:00:30 IST of the next day.
    clock.set(new Date('2026-12-10T17:50:00.000Z'));
    await monitor.sample();
    rssMb = 390;
    clock.set(new Date('2026-12-10T18:10:00.000Z'));
    await monitor.sample();
    rssMb = 120;
    clock.set(new Date('2026-12-10T18:30:30.000Z'));
    await monitor.sample();
    const days = collection(OPS_DAILY).docs;
    expect(days.find((day) => day['day'] === '2026-12-10')).toMatchObject({
      ops: { rssMbMax: 390 },
    });
    expect(collection(OPS_HOURS).docs.map((hour) => hour['hour'])).toEqual([
      new Date('2026-12-10T17:30:00.000Z'),
    ]);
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
          // Notify takes text or a whole number: a share goes as text (D-494).
          serverErrorPercentMax: '1.5',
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

describe("the parts of the process: each service's and each queue's measures (§3.3, D-494)", () => {
  const setup = (parts: () => readonly PartsProbe[], probeTimeoutMs?: number) => {
    const clock = createFakeClock(START);
    const { db, collection } = fakeDb({ [OPS_DAILY]: 'day' });
    const calls: { call: string; kind: string; key: string; details?: unknown }[] = [];
    const logger = memoryLogger();
    const monitor = createOpsMonitor({
      db,
      clock,
      logger,
      probes: [() => ({ rssMb: 100 })],
      parts,
      raise: (kind, key, details) => {
        if (kind !== 'logs.day.summary') calls.push({ call: 'raise', kind, key, details });
        return Promise.resolve();
      },
      resolve: (kind, key) => {
        calls.push({ call: 'resolve', kind, key });
        return Promise.resolve();
      },
      instance: 'p1',
      serverErrorPercent: () => undefined,
      ...(probeTimeoutMs === undefined ? {} : { probeTimeoutMs }),
    });
    return { monitor, clock, calls, logger, collection };
  };
  const partOf =
    (name: string, measures: () => Measures): PartsProbe =>
    () =>
      Promise.resolve([{ name, measures: measures() }]);

  it('AC-LOGS-4: the thresholds of the parts: outbox 60 s, dead letter 0, pool 1,000 ms and queue 100', () => {
    expect(OPS_THRESHOLDS).toMatchObject({
      outboxAgeSeconds: 60,
      deadLetters: 0,
      dbPoolWaitMs: 1_000,
      queueDepth: 100,
    });
  });

  it('AC-LOGS-4: a part over a threshold is its own alert, named by the part, with its own news when it is back', async () => {
    let identityAge = 95;
    let auditAge = 0;
    const { monitor, calls } = setup(() => [
      partOf('identity', () => ({ outboxAgeSeconds: identityAge, dbPoolWaitMs: 1_000 })),
      partOf('audit', () => ({ outboxAgeSeconds: auditAge, deadLetters: 1 })),
      () =>
        Promise.resolve([
          { name: 'notify', measures: { queueDepth: 101 } },
          { name: 'heavy', measures: { queueDepth: 100 } },
        ]),
    ]);

    await monitor.sample();
    // Another part over the same measure is an alert of its own, while the first is still over.
    auditAge = 61;
    await monitor.sample();
    identityAge = 60;
    await monitor.sample();
    await monitor.sample();

    // The first sample also puts right, once, each measure it finds under its threshold.
    expect(calls).toEqual([
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'rssMb' },
      {
        call: 'raise',
        kind: 'logs.ops.threshold',
        key: 'outboxAgeSeconds:identity',
        details: { measure: 'outboxAgeSeconds', part: 'identity', value: 95, threshold: 60 },
      },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'dbPoolWaitMs:identity' },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'outboxAgeSeconds:audit' },
      {
        call: 'raise',
        kind: 'logs.ops.threshold',
        key: 'deadLetters:audit',
        details: { measure: 'deadLetters', part: 'audit', value: 1, threshold: 0 },
      },
      {
        call: 'raise',
        kind: 'logs.ops.threshold',
        key: 'queueDepth:notify',
        details: { measure: 'queueDepth', part: 'notify', value: 101, threshold: 100 },
      },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'queueDepth:heavy' },
      {
        call: 'raise',
        kind: 'logs.ops.threshold',
        key: 'outboxAgeSeconds:audit',
        details: { measure: 'outboxAgeSeconds', part: 'audit', value: 61, threshold: 60 },
      },
      { call: 'resolve', kind: 'logs.ops.threshold', key: 'outboxAgeSeconds:identity' },
    ]);
  });

  it("AC-LOGS-4: the snapshot has the process's one number: the largest age and wait, the sum of the counts", async () => {
    const { monitor } = setup(() => [
      partOf('identity', () => ({ outboxAgeSeconds: 5, dbPoolWaitMs: 40 })),
      partOf('audit', () => ({ outboxAgeSeconds: 3, deadLetters: 2, dbPoolWaitMs: 70 })),
      partOf('commerce', () => ({ deadLetters: 1 })),
      () =>
        Promise.resolve([
          { name: 'notify', measures: { queueDepth: 4 } },
          { name: 'heavy', measures: { queueDepth: 6 } },
        ]),
    ]);

    expect(await monitor.sample()).toEqual({
      rssMb: 100,
      outboxAgeSeconds: 5,
      dbPoolWaitMs: 70,
      deadLetters: 3,
      queueDepth: 10,
    });
    expect(SUMMED_MEASURES).toEqual(new Set(['queueDepth', 'deadLetters']));
    expect(
      combineParts({ rssMb: 1, queueDepth: 2 }, [{ name: 'a', measures: { queueDepth: 3 } }]),
    ).toEqual({ rssMb: 1, queueDepth: 5 });
    expect(combineParts({}, [])).toEqual({});
  });

  it('a part that fails or does not answer in its time is a log line; the others count', async () => {
    const { monitor, logger } = setup(
      () => [
        () => Promise.reject(new Error('The database is down.')),
        () => new Promise<never>(() => undefined),
        partOf('notify', () => ({ dbPoolWaitMs: 3 })),
      ],
      20,
    );

    expect(await monitor.sample()).toEqual({ rssMb: 100, dbPoolWaitMs: 3 });
    const failed = logger.errors.filter(
      (line) => line.message === 'A probe of the ops snapshot failed.',
    );
    expect(failed.map((line) => (line.fields['err'] as Error).message)).toEqual([
      'The database is down.',
      'The probe did not answer in 20 ms.',
    ]);
    expect(PROBE_TIMEOUT_MS).toBe(5_000);
  });

  it('a process probe that does not answer in its time is a log line too, and the parts are read at each snapshot', async () => {
    const clock = createFakeClock(START);
    const { db } = fakeDb({ [OPS_DAILY]: 'day' });
    const logger = memoryLogger();
    const parts: PartsProbe[] = [];
    const monitor = createOpsMonitor({
      db,
      clock,
      logger,
      probes: [() => new Promise<never>(() => undefined), () => ({ inFlight: 2 })],
      parts: () => parts,
      raise: () => Promise.resolve(),
      resolve: () => Promise.resolve(),
      instance: 'p1',
      serverErrorPercent: () => undefined,
      probeTimeoutMs: 20,
    });

    expect(await monitor.sample()).toEqual({ inFlight: 2 });
    parts.push(partOf('identity', () => ({ dbPoolWaitMs: 9 })));
    expect(await monitor.sample()).toEqual({ inFlight: 2, dbPoolWaitMs: 9 });
    expect(logger.errors.map((line) => (line.fields['err'] as Error).message)).toEqual([
      'The probe did not answer in 20 ms.',
      'The probe did not answer in 20 ms.',
    ]);
  });

  it('with no parts given, the snapshot is the process alone', async () => {
    const clock = createFakeClock(START);
    const { db } = fakeDb({ [OPS_DAILY]: 'day' });
    const monitor = createOpsMonitor({
      db,
      clock,
      logger: memoryLogger(),
      probes: [() => ({ inFlight: 1 })],
      raise: () => Promise.resolve(),
      resolve: () => Promise.resolve(),
      instance: 'p1',
      serverErrorPercent: () => undefined,
    });

    expect(await monitor.sample()).toEqual({ inFlight: 1 });
  });
});
