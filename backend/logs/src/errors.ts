// The errors of the server and of the apps (docs/tasks/04-logs/TASK.md §3.2, D-286, D-493): each
// one by its fingerprint, counted in memory and written a window at a time, because the logs app user
// only inserts and finds (D-400). A fingerprint never seen before is the owner's alert.
import { createHash } from 'node:crypto';

import { maskSensitiveText, type SerializedError } from '@beautinique/backend-logger';
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Logger } from '@beautinique/backend-server-kit';
import { CLIENT_ERRORS_PER_PAGE_LOAD } from '@beautinique/shared-contracts';
import { MongoBulkWriteError, type Db } from 'mongodb';

import { ERRORS } from './collections.ts';
import type { ErrorRecord } from './facade.ts';

export type { ErrorRecord } from './facade.ts';

/** The logger of the logs service. */
export type LogsLogger = Logger & {
  info(fields: Readonly<Record<string, unknown>>, message: string): void;
  warn(fields: Readonly<Record<string, unknown>>, message: string): void;
};

/** The most fingerprints one window counts apart; past it they go in one `overflow` count. */
export const TALLY_FINGERPRINTS_MAX = 200;
/** The most fingerprints of the apps in one hour (SR-099); past it they go in one count. */
export const APP_GROUPS_PER_HOUR = 20;
/** The page loads counted in an hour; past it the count starts again, so memory stays small. */
export const PAGE_LOADS_MAX = 10_000;
/** The fingerprints a process remembers as known; past it it forgets them all and asks again. */
export const KNOWN_MAX = 10_000;
/** The fingerprint of the errors counted together past a limit. */
export const OVERFLOW = 'overflow';

const HOUR_MS = 3_600_000;
const FRAMES = 5;
const MESSAGE_MAX = 300;
const STACK_MAX = 2_000;
const DETAIL_MAX = 200;

// What changes from one error of a kind to the next, so it is not in the fingerprint: ids, numbers.
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HEX_ID = /\b[0-9a-f]{12,}\b/gi;
const NUMBER = /\d+/g;
// The hash in the name of a built file (`pages-B3TzwYH2.js`): every release has another.
const CHUNK_HASH = /-[\w-]{8}(?=\.(?:js|css)\b)/g;
// A frame of a stack: `at fn (file:line:col)` or `at file:line:col`; only the function and the
// file's name are kept, never the line, the column or the folders.
const FRAME = /^\s*at (?:(.+?) \()?(?:.*[/\\])?([^/\\():]+)(?::\d+){0,2}\)?\s*$/;

/**
 * The text of an error with its personal data masked (SR-077) and its ids, numbers and built files'
 * hashes taken out: what stays the same for one bug.
 */
export function normalizedMessage(message: string): string {
  return maskSensitiveText(message, MESSAGE_MAX)
    .replace(CHUNK_HASH, '-#')
    .replace(UUID, ':id')
    .replace(HEX_ID, ':id')
    .replace(NUMBER, '#')
    .trim();
}

/** The first frames of a stack as `function@file`, without lines, columns, folders or hashes. */
export function topFrames(stack: string | undefined): string[] {
  if (stack === undefined) return [];
  const frames: string[] = [];
  for (const line of stack.split('\n')) {
    const found = FRAME.exec(line);
    if (found === null) continue;
    frames.push(`${found[1] ?? '<anonymous>'}@${(found[2] ?? '').replace(CHUNK_HASH, '-#')}`);
    if (frames.length === FRAMES) break;
  }
  return frames;
}

export interface FingerprintInput {
  source: ErrorRecord['source'];
  where: string;
  type: string;
  code?: string | number | undefined;
  message: string;
  stack?: string | undefined;
}

/**
 * The fingerprint of an error (§3.2 rule 1): one bug is one fingerprint, whatever the ids, numbers
 * and lines of its message and stack. 16 hex characters of a SHA-256.
 */
export function fingerprintOf(input: FingerprintInput): string {
  const parts = [
    input.source,
    input.where,
    input.type,
    input.code === undefined ? '' : String(input.code),
    normalizedMessage(input.message),
    ...topFrames(input.stack),
  ];
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16);
}

export interface ErrorTally {
  /** One error at its time. */
  add(input: FingerprintInput & { route?: string; appVersion?: string }, at: Date): void;
  /** The records counted so far, and a fresh count. */
  drain(): ErrorRecord[];
  /** The fingerprints counted now. */
  readonly size: number;
}

/**
 * The errors of a window, one record a fingerprint with its count, first and last time and one
 * sample (the first). Past `max` fingerprints the rest are one `overflow` count, so a storm of new
 * errors cannot fill the memory.
 */
export function createErrorTally(max = TALLY_FINGERPRINTS_MAX): ErrorTally {
  let records = new Map<string, ErrorRecord>();

  const sample = (
    input: FingerprintInput & { route?: string; appVersion?: string },
    fingerprint: string,
    at: string,
  ): ErrorRecord => ({
    fingerprint,
    source: input.source,
    where: input.where,
    type: input.type.slice(0, 64),
    ...(input.code === undefined ? {} : { code: String(input.code).slice(0, 64) }),
    message:
      fingerprint === OVERFLOW
        ? 'More fingerprints than one window counts apart.'
        : maskSensitiveText(input.message, MESSAGE_MAX),
    ...(input.stack === undefined || fingerprint === OVERFLOW
      ? {}
      : { stack: maskSensitiveText(input.stack, STACK_MAX) }),
    ...(input.route === undefined ? {} : { route: input.route }),
    ...(input.appVersion === undefined ? {} : { appVersion: input.appVersion }),
    count: 1,
    firstAt: at,
    lastAt: at,
  });

  return {
    add(input, at) {
      let fingerprint = fingerprintOf(input);
      if (!records.has(fingerprint) && records.size >= max) fingerprint = OVERFLOW;
      const record = records.get(fingerprint);
      const time = at.toISOString();
      if (record === undefined) {
        records.set(fingerprint, sample(input, fingerprint, time));
        return;
      }
      record.count += 1;
      if (time > record.lastAt) record.lastAt = time;
      if (time < record.firstAt) record.firstAt = time;
    },
    drain() {
      const drained = [...records.values()];
      records = new Map();
      return drained;
    },
    get size() {
      return records.size;
    },
  };
}

export interface AppErrorGate {
  /**
   * Whether an app's error is taken (SR-099): at most 10 from one page load, and at most 20
   * fingerprints of the apps in an hour; past them an error is dropped, or counted in `overflow`.
   */
  admit(pageLoadId: string, fingerprint: string, at: Date): 'take' | 'overflow' | 'drop';
}

export function createAppErrorGate({
  perPageLoad = CLIENT_ERRORS_PER_PAGE_LOAD,
  groupsPerHour = APP_GROUPS_PER_HOUR,
  pageLoadsMax = PAGE_LOADS_MAX,
} = {}): AppErrorGate {
  let hour: number | undefined;
  const pageLoads = new Map<string, number>();
  const groups = new Set<string>();

  return {
    admit(pageLoadId, fingerprint, at) {
      const now = Math.floor(at.getTime() / HOUR_MS);
      if (now !== hour) {
        hour = now;
        pageLoads.clear();
        groups.clear();
      }
      if (!pageLoads.has(pageLoadId) && pageLoads.size >= pageLoadsMax) pageLoads.clear();
      const sent = (pageLoads.get(pageLoadId) ?? 0) + 1;
      pageLoads.set(pageLoadId, sent);
      if (sent > perPageLoad) return 'drop';
      if (groups.has(fingerprint)) return 'take';
      if (groups.size >= groupsPerHour) return 'overflow';
      groups.add(fingerprint);
      return 'take';
    },
  };
}

/** Raises one of logs' alerts; never throws (a failure is a log line). */
export type RaiseAlert = (
  kind: 'logs.error.new',
  key: string,
  details: Readonly<Record<string, string | number>>,
) => Promise<void>;

// A detail is never a link (notify refuses one, SR-099): `://` and `www.` lose their meaning.
const unlinked = (text: string): string =>
  text.replaceAll('://', ': //').replace(/www\./gi, 'www .').slice(0, DETAIL_MAX);

/** The places of the records that the database refused; a failure of the whole insert is thrown. */
function refusedOf(thrown: unknown): ReadonlySet<number> {
  const refused = thrown instanceof MongoBulkWriteError ? [thrown.writeErrors].flat() : [];
  if (refused.length === 0) throw thrown;
  return new Set(refused.map(({ index }) => index));
}

export interface ErrorStore {
  /**
   * Writes the records of a window; a fingerprint seen for the first time is an alert. A record that
   * the database refuses does not take the others with it: it is thrown after they are done.
   */
  record(records: readonly ErrorRecord[], at: Date): Promise<void>;
}

export function createErrorStore({
  db,
  raise,
  logger,
  knownMax = KNOWN_MAX,
}: {
  db: Db;
  raise: RaiseAlert;
  logger: LogsLogger;
  knownMax?: number;
}): ErrorStore {
  const errors = db.collection<
    Omit<ErrorRecord, 'firstAt' | 'lastAt'> & {
      firstAt: Date;
      lastAt: Date;
      recordedAt: Date;
    }
  >(ERRORS);
  const known = new Set<string>();

  const isNew = async (fingerprint: string): Promise<boolean> => {
    if (fingerprint === OVERFLOW || known.has(fingerprint)) return false;
    const found = await errors.findOne(
      { fingerprint },
      { projection: { _id: 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
    );
    return found === null;
  };

  const remember = (fingerprint: string): void => {
    if (known.size >= knownMax) known.clear();
    known.add(fingerprint);
  };

  return {
    async record(records, at) {
      if (records.length === 0) return;
      const fresh = new Set<ErrorRecord>();
      for (const record of records) if (await isNew(record.fingerprint)) fresh.add(record);
      let refused: ReadonlySet<number> = new Set();
      let failure: unknown;
      try {
        await errors.insertMany(
          records.map((record) => ({
            ...record,
            firstAt: new Date(record.firstAt),
            lastAt: new Date(record.lastAt),
            recordedAt: at,
          })),
          { ordered: false },
        );
      } catch (thrown) {
        refused = refusedOf(thrown);
        failure = thrown;
      }
      const stored = records.filter((_record, index) => !refused.has(index));
      for (const record of stored)
        if (record.fingerprint !== OVERFLOW) remember(record.fingerprint);
      for (const record of stored) {
        if (!fresh.has(record)) continue;
        logger.warn(
          { fingerprint: record.fingerprint, source: record.source, where: record.where },
          'A new error.',
        );
        await raise('logs.error.new', record.fingerprint, {
          source: record.source,
          where: record.where,
          type: unlinked(record.type),
          message: unlinked(record.message),
          count: record.count,
        });
      }
      if (refused.size > 0) throw failure;
    },
  };
}

/** An error of a server log (the logger's `onError`), as a tally takes it. */
export const serverErrorOf = (service: string, error: SerializedError): FingerprintInput => ({
  source: 'server',
  where: service,
  type: error.type,
  code: error.code,
  message: error.message,
  stack: error.stack,
});

/** Sends a window's records to logs (its facade's `recordErrors`). */
export type SendErrors = (records: ErrorRecord[]) => Promise<unknown>;

export interface ErrorReporter {
  /** The `onError` of one service's logger: its errors go in the process's tally. */
  onError(service: string): (error: SerializedError) => void;
  /** Where the records go, once logs can be called; till then they are only counted. */
  connect(send: SendErrors): void;
  /** Sends the records counted so far; a failure is lost, and counted again next time. */
  flush(): Promise<void>;
  /** Sends every 60 s from now on; `work` ends when its send does. */
  start(every?: (ms: number, work: () => Promise<void>) => () => void): void;
  /** Stops the timer and sends what is left. */
  stop(): Promise<void>;
}

/**
 * A process's errors by fingerprint (D-493): every service's logger tells it of its errors, and
 * every 60 s their tally goes to logs in one call. A storm of one error is one record; the call's
 * own failure is not sent again (it would be one more error of the same kind next time).
 */
export function createErrorReporter({
  clock,
  everyMs = 60_000,
}: {
  clock: { now(): Date };
  everyMs?: number;
}): ErrorReporter {
  const tally = createErrorTally();
  let send: SendErrors | undefined;
  let stopTimer: (() => void) | undefined;

  const flush = async (): Promise<void> => {
    if (send === undefined || tally.size === 0) return;
    const records = tally.drain();
    try {
      await send(records);
    } catch {
      // Not logged as an error here: that would be counted again, and sent again, for ever.
    }
  };

  return {
    onError: (service) => (error) => {
      tally.add(serverErrorOf(service, error), clock.now());
    },
    connect(given) {
      send = given;
    },
    flush,
    start(
      every = (ms, work) => {
        const timer = setInterval(() => {
          void work();
        }, ms);
        timer.unref();
        return () => {
          clearInterval(timer);
        };
      },
    ) {
      stopTimer = every(everyMs, flush);
    },
    async stop() {
      stopTimer?.();
      stopTimer = undefined;
      await flush();
    },
  };
}
