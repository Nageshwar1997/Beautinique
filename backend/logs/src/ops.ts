// The ops snapshot (docs/tasks/04-logs/TASK.md §3.3, D-297, D-493, D-494): every 60 s, while the
// server is awake, the measures of the process and of what the composition root gives, and those of
// its parts (each service, each job queue); a measure over its threshold is one alert, a part's on
// its own, and its return under it is the "resolved" news. An hour of samples is one record of the
// process, and the first process to see an IST day end writes that day's summary once.
import { monitorEventLoopDelay } from 'node:perf_hooks';

import { isDuplicateKey, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { istDay, type Clock } from '@beautinique/shared-clock';
import type { Db } from 'mongodb';

import { ERRORS, OPS_DAILY, OPS_HOURS } from './collections.ts';
import type { LogsLogger } from './errors.ts';

/** How often a snapshot is taken (§3.3 rule 1). */
export const SNAPSHOT_EVERY_MS = 60_000;

/** The measures of a snapshot (SR-105, docs/ARCHITECTURE.md §8 rule 6). */
export const MEASURES = [
  'rssMb',
  'heapUsedMb',
  'eventLoopDelayMs',
  'inFlight',
  'queueDepth',
  'outboxAgeSeconds',
  'deadLetters',
  'redisMemoryPercent',
  'redisConnections',
  'dbPoolWaitMs',
  'bytesSentHour',
  'serverErrorPercent',
] as const;

export type MeasureName = (typeof MEASURES)[number];
export type Measures = Partial<Record<MeasureName, number>>;

/** One part of the snapshot: what the composition root can measure (the gateway, Redis). */
export type Probe = () => Measures | Promise<Measures>;

/** A part of the process (a service, or a job queue) and its measures (D-494). */
export interface Part {
  readonly name: string;
  readonly measures: Measures;
}

/** The measures of parts of the process: each part is checked against the thresholds on its own. */
export type PartsProbe = () => Promise<readonly Part[]>;

/**
 * The parts' measures that are counts: the process's number is their sum. Of the others (an age, a
 * wait) it is the largest (D-494).
 */
export const SUMMED_MEASURES: ReadonlySet<MeasureName> = new Set(['queueDepth', 'deadLetters']);

/** A probe that does not answer in this long has failed, and the snapshot goes on without it. */
export const PROBE_TIMEOUT_MS = 5_000;

/**
 * The thresholds of docs/ARCHITECTURE.md §8 rule 8 (examples, D-493, D-494): a measure above its
 * own is an alert. The event loop's is the mean delay of the last minute, so a minute above 500 ms.
 */
export const OPS_THRESHOLDS: Readonly<Partial<Record<MeasureName, number>>> = Object.freeze({
  rssMb: 400,
  eventLoopDelayMs: 500,
  outboxAgeSeconds: 60,
  deadLetters: 0,
  redisMemoryPercent: 60,
  serverErrorPercent: 2,
  // D-494: a pool's longest wait for a connection, and a queue's jobs not done yet.
  dbPoolWaitMs: 1_000,
  queueDepth: 100,
});

/** The bandwidth of a month (Render's free plan, D-493): its day's share sets SR-105's pace. */
export const MONTH_BANDWIDTH_BYTES = 100 * 1024 ** 3;
/** SR-105: bytes sent at 3 times the pace of the month's day share are an alert of severity 1. */
export const BANDWIDTH_PACE = 3;
/** The share of 5xx is told only over this many requests in 5 minutes, so one 500 is not 100%. */
export const SERVER_ERROR_MIN_REQUESTS = 50;

/**
 * How long until an alert that goes on is told again: notify counts it on its item, and pushes it
 * again each hour by day only while it is told (docs/OPERATIONS.md §7 rule 4).
 */
export const TELL_AGAIN_MS = 10 * 60_000;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const WINDOW_MINUTES = 5;
/** An IST hour begins 30 minutes past a UTC one, so an hour's record is of one IST day. */
const IST_HOUR_OFFSET_MS = 30 * MINUTE_MS;
const DAY_HOURS = 24;
const DAYS_IN_MONTH = 30;
const MB = 1024 * 1024;

export type RaiseOps = (
  kind: 'logs.ops.threshold' | 'logs.bandwidth.fast' | 'logs.day.summary',
  key: string,
  details: Readonly<Record<string, string | number>>,
) => Promise<void>;
export type ResolveOps = (
  kind: 'logs.ops.threshold' | 'logs.bandwidth.fast',
  key: string,
) => Promise<void>;

/** The process's own measures: memory and the event loop's delay of the last minute. */
export function processProbe(): Probe & { stop(): void } {
  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();
  const probe = (): Measures => {
    const memory = process.memoryUsage();
    const delay = Number.isNaN(histogram.mean) ? 0 : histogram.mean / 1e6;
    histogram.reset();
    return {
      rssMb: Math.round(memory.rss / MB),
      heapUsedMb: Math.round(memory.heapUsed / MB),
      eventLoopDelayMs: Math.round(delay),
    };
  };
  return Object.assign(probe, {
    stop: () => {
      histogram.disable();
    },
  });
}

/** The 5xx of the last 5 minutes, from the request lines that logs takes (§3.3 rule 2). */
export function createStatusWindow(minutes = WINDOW_MINUTES) {
  const buckets = new Map<number, { all: number; failed: number }>();
  return {
    observe(status: number, at: Date): void {
      const minute = Math.floor(at.getTime() / MINUTE_MS);
      const bucket = buckets.get(minute) ?? { all: 0, failed: 0 };
      bucket.all += 1;
      if (status >= 500) bucket.failed += 1;
      buckets.set(minute, bucket);
    },
    /** The share of 5xx in percent, or undefined below the least number of requests. */
    percent(now: Date): number | undefined {
      const current = Math.floor(now.getTime() / MINUTE_MS);
      let all = 0;
      let failed = 0;
      for (const [minute, bucket] of buckets) {
        if (minute <= current - minutes) {
          buckets.delete(minute);
          continue;
        }
        all += bucket.all;
        failed += bucket.failed;
      }
      return all < SERVER_ERROR_MIN_REQUESTS ? undefined : Math.round((failed / all) * 1000) / 10;
    },
  };
}

/**
 * A measure as an alert's detail: notify takes text or a whole number (D-483), so a share like 2.5
 * goes as text.
 */
export const detailOf = (value: number): string | number =>
  Number.isInteger(value) ? value : String(value);

/** What a probe answers in its time, or a failure that tells it did not (a hung connection). */
async function answered<T>(work: () => T | Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`The probe did not answer in ${String(timeoutMs)} ms.`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(work), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The process's one number of each measure of its parts: the sum of a count, the largest else. */
export function combineParts(own: Measures, parts: readonly Part[]): Measures {
  const combined: Measures = { ...own };
  for (const part of parts) {
    for (const name of MEASURES) {
      const value = part.measures[name];
      if (value === undefined) continue;
      const before = combined[name];
      combined[name] =
        before === undefined
          ? value
          : SUMMED_MEASURES.has(name)
            ? before + value
            : Math.max(before, value);
    }
  }
  return combined;
}

const istHourOf = (at: Date): number => Math.floor((at.getTime() + IST_HOUR_OFFSET_MS) / HOUR_MS);

/** Whether the bytes of an hour go faster than SR-105 allows. */
export const bandwidthTooFast = (bytesSentHour: number, monthBytes = MONTH_BANDWIDTH_BYTES) =>
  bytesSentHour * DAY_HOURS > (BANDWIDTH_PACE * monthBytes) / DAYS_IN_MONTH;

interface HourTotals {
  /** The IST hour: its count since the epoch, from `istHourOf`. */
  hour: number;
  samples: number;
  /** How many of the samples have each measure: one that a probe missed is not a 0. */
  counted: Measures;
  max: Measures;
  sum: Measures;
}

export interface OpsMonitorOptions {
  db: Db;
  clock: Clock;
  logger: LogsLogger;
  probes: readonly Probe[];
  /** The parts of the process, read at each snapshot: its services and its job queues (D-494). */
  parts?: () => readonly PartsProbe[];
  raise: RaiseOps;
  resolve: ResolveOps;
  instance: string;
  /** The share of 5xx of the last 5 minutes. */
  serverErrorPercent: (now: Date) => number | undefined;
  thresholds?: Readonly<Partial<Record<MeasureName, number>>>;
  monthBandwidthBytes?: number;
  probeTimeoutMs?: number;
}

export interface OpsMonitor {
  /** One snapshot: its measures, its alerts, and the hour's and the day's records when due. */
  sample(): Promise<Measures>;
  /** Writes the hour so far (at the end of the process). */
  flush(): Promise<void>;
}

export function createOpsMonitor({
  db,
  clock,
  logger,
  probes,
  parts = () => [],
  raise,
  resolve,
  instance,
  serverErrorPercent,
  thresholds = OPS_THRESHOLDS,
  monthBandwidthBytes = MONTH_BANDWIDTH_BYTES,
  probeTimeoutMs = PROBE_TIMEOUT_MS,
}: OpsMonitorOptions): OpsMonitor {
  const hours = db.collection<{
    hour: Date;
    instance: string;
    samples: number;
    measures: Record<string, { max: number; mean: number }>;
  }>(OPS_HOURS);
  const daily = db.collection(OPS_DAILY);
  const errors = db.collection<{ fingerprint: string; count: number; recordedAt: Date }>(ERRORS);
  // What is over its threshold now, and when that was last told.
  const over = new Map<string, number>();
  // What this process has looked at once. An earlier process may have raised what is now back: it
  // slept or restarted with the alert open, and `over` did not live on. So the first look at a
  // measure under its threshold puts it right (D-512); with nothing open that is one read.
  const looked = new Set<string>();
  // The snapshots in a row with too few requests for a share of 5xx.
  let quiet = 0;
  let totals: HourTotals | undefined;
  let summedDay: string | undefined;

  // Every probe at once, each in its time: one that fails or hangs is a log line, and the rest count.
  const measure = async (): Promise<{ own: Measures; parted: Part[] }> => {
    const [ownResults, partResults] = await Promise.all([
      Promise.allSettled(probes.map((probe) => answered(probe, probeTimeoutMs))),
      Promise.allSettled(parts().map((probe) => answered(probe, probeTimeoutMs))),
    ]);
    const own: Measures = {};
    const parted: Part[] = [];
    for (const result of [...ownResults, ...partResults]) {
      if (result.status === 'rejected') {
        logger.error({ err: result.reason }, 'A probe of the ops snapshot failed.');
      }
    }
    for (const result of ownResults) {
      if (result.status === 'fulfilled') Object.assign(own, result.value);
    }
    for (const result of partResults) {
      if (result.status === 'fulfilled') parted.push(...result.value);
    }
    const percent = serverErrorPercent(clock.now());
    if (percent !== undefined) own.serverErrorPercent = percent;
    return { own, parted };
  };

  // An alert when a measure goes over, told again every `TELL_AGAIN_MS` while it is, and the news when
  // it is back.
  const check = async (
    key: string,
    isOver: boolean,
    kind: 'logs.ops.threshold' | 'logs.bandwidth.fast',
    details: Readonly<Record<string, string | number>>,
  ): Promise<void> => {
    const first = !looked.has(key);
    looked.add(key);
    const now = clock.now().getTime();
    if (isOver && now - (over.get(key) ?? 0) >= TELL_AGAIN_MS) {
      over.set(key, now);
      await raise(kind, key, details);
    } else if (!isOver && (over.has(key) || first)) {
      over.delete(key);
      await resolve(kind, key);
    }
  };

  const writeHour = async (done: HourTotals): Promise<void> => {
    const measures: Record<string, { max: number; mean: number }> = {};
    for (const name of MEASURES) {
      const max = done.max[name];
      const sum = done.sum[name];
      const counted = done.counted[name];
      if (max === undefined || sum === undefined || counted === undefined) continue;
      measures[name] = { max, mean: Math.round((sum / counted) * 10) / 10 };
    }
    await hours.insertOne({
      hour: new Date(done.hour * HOUR_MS - IST_HOUR_OFFSET_MS),
      instance,
      samples: done.samples,
      measures,
    });
  };

  const add = (measures: Measures, now: Date): HourTotals | undefined => {
    const hour = istHourOf(now);
    const done = totals !== undefined && totals.hour !== hour ? totals : undefined;
    if (totals === undefined || done !== undefined)
      totals = { hour, samples: 0, counted: {}, max: {}, sum: {} };
    totals.samples += 1;
    for (const name of MEASURES) {
      const value = measures[name];
      if (value === undefined) continue;
      totals.max[name] = Math.max(totals.max[name] ?? value, value);
      totals.sum[name] = (totals.sum[name] ?? 0) + value;
      totals.counted[name] = (totals.counted[name] ?? 0) + 1;
    }
    return done;
  };

  // The day before today (IST), summed once: by the first process to insert it.
  const sumDay = async (now: Date): Promise<void> => {
    const today = istDay(now);
    if (summedDay === today) return;
    const startOfToday = Date.parse(`${today}T00:00:00+05:30`);
    const dayStart = new Date(startOfToday - DAY_HOURS * HOUR_MS);
    const dayEnd = new Date(startOfToday);
    const day = istDay(dayStart);
    const ops: Record<string, number> = {};
    for await (const record of hours
      .find({ hour: { $gte: dayStart, $lt: dayEnd } })
      .maxTimeMS(QUERY_MAX_TIME_MS)) {
      for (const [name, { max }] of Object.entries(record.measures)) {
        ops[`${name}Max`] = Math.max(ops[`${name}Max`] ?? max, max);
      }
    }
    let count = 0;
    const fingerprints = new Set<string>();
    for await (const record of errors
      .find(
        { recordedAt: { $gte: dayStart, $lt: dayEnd } },
        { projection: { fingerprint: 1, count: 1 } },
      )
      .maxTimeMS(QUERY_MAX_TIME_MS)) {
      count += record.count;
      fingerprints.add(record.fingerprint);
    }
    try {
      await daily.insertOne({
        day,
        ops,
        errors: { count, fingerprints: fingerprints.size },
        createdAt: now,
      });
    } catch (thrown) {
      if (!isDuplicateKey(thrown)) throw thrown;
      summedDay = today;
      return;
    }
    summedDay = today;
    await raise('logs.day.summary', day, {
      day,
      errors: count,
      fingerprints: fingerprints.size,
      ...(ops['rssMbMax'] === undefined ? {} : { rssMbMax: ops['rssMbMax'] }),
      ...(ops['eventLoopDelayMsMax'] === undefined
        ? {}
        : { eventLoopDelayMsMax: ops['eventLoopDelayMsMax'] }),
      ...(ops['serverErrorPercentMax'] === undefined
        ? {}
        : { serverErrorPercentMax: detailOf(ops['serverErrorPercentMax']) }),
    });
  };

  return {
    async sample() {
      const now = clock.now();
      const { own, parted } = await measure();
      quiet = own.serverErrorPercent === undefined ? quiet + 1 : 0;
      for (const [name, threshold] of Object.entries(thresholds)) {
        const value =
          own[name as MeasureName] ??
          // Too few requests for as long as the window is: no 5xx share, so its alert closes. Not at
          // the first of them: near the least number it would open and close each minute.
          (name === 'serverErrorPercent' && quiet >= WINDOW_MINUTES ? 0 : undefined);
        if (value === undefined) continue;
        await check(name, value > threshold, 'logs.ops.threshold', {
          measure: name,
          value: detailOf(value),
          threshold: detailOf(threshold),
        });
      }
      // A part's measure has its own alert: the key and the details name the part (D-494).
      for (const part of parted) {
        for (const [name, threshold] of Object.entries(thresholds)) {
          const value = part.measures[name as MeasureName];
          if (value === undefined) continue;
          await check(`${name}:${part.name}`, value > threshold, 'logs.ops.threshold', {
            measure: name,
            part: part.name,
            value: detailOf(value),
            threshold: detailOf(threshold),
          });
        }
      }
      if (own.bytesSentHour !== undefined) {
        await check(
          'bytesSentHour',
          bandwidthTooFast(own.bytesSentHour, monthBandwidthBytes),
          'logs.bandwidth.fast',
          { bytesSentHour: own.bytesSentHour },
        );
      }
      const measures = combineParts(own, parted);
      const done = add(measures, now);
      try {
        if (done !== undefined) await writeHour(done);
        await sumDay(now);
      } catch (error) {
        logger.error({ err: error }, 'The ops snapshot could not be written.');
      }
      return measures;
    },
    async flush() {
      const done = totals;
      totals = undefined;
      if (done !== undefined) await writeHour(done);
    },
  };
}
