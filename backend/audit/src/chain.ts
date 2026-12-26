// The chain of audit's days (docs/tasks/05-audit/TASK.md §3, D-486 rules 6 to 8, D-487): each IST
// day is closed with a hash over the day before's, its anchor goes to the logs cluster, every day is
// checked again, and an old day's entries go into gzip chunks before their TTL takes them.
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

import { isDuplicateKey } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { Binary, type Db, type ObjectId } from 'mongodb';

import {
  AUDIT_CHUNKS,
  AUDIT_DAYS,
  AUDIT_ENTRIES,
  CHUNK_AGE_DAYS,
  ENTRY_TTL_DAYS,
} from './collections.ts';
import { addDays, DAY_MS, dayNumber, dayOf, dayStart } from './days.ts';
import { canonicalOf, givesHash, type AuditEntry, type StoredEntry } from './entries.ts';

/** The hash before the first day of the chain. */
export const GENESIS_HASH = '0'.repeat(64);

/** The most entries in one part of a chunk, and the most bytes of its text before gzip. */
export const PART_ENTRIES = 5_000;
export const PART_BYTES = 8 * 1024 * 1024;

/** The days checked every day: the last closed ones, and the last chunked ones. */
export const RECENT_DAYS = 7;

/** The other days are checked on one day of 7: when their number and today's match, mod 7. */
export const CHECK_EVERY_DAYS = 7;

/** The most days the chunk job puts in chunks in one run: a long sleep catches up over days. */
export const CHUNK_DAYS_PER_RUN = 31;

/** A day not in chunks this many days after it is behind: 8 days before its entries go. */
export const CHUNK_BEHIND_DAYS = CHUNK_AGE_DAYS + 7;

/** How long one read of a job may take: a day of entries is more than a request's read. */
export const JOB_MAX_TIME_MS = 60_000;

/** The widest range of days the check reads the anchors of. */
const FIRST_DAY = '1970-01-01';
const LAST_DAY = '9999-12-31';

/** One closed day (`audit_days`). */
export interface AuditDay {
  day: string;
  count: number;
  previousHash: string;
  hash: string;
  closedAt: Date;
}

/** A day's anchor on the logs cluster: its day, hash and count. */
export interface DayAnchor {
  day: string;
  hash: string;
  count: number;
}

/** Where the anchors are kept, outside the audit cluster (SR-100 rule 1): logs' facade. */
export interface AnchorStore {
  put(anchor: DayAnchor): Promise<void>;
  /** Every anchor from `from` to `to`, the oldest first. */
  range(from: string, to: string): Promise<DayAnchor[]>;
}

export type ChainAlertKind = 'audit.day.summary' | 'audit.chain.broken' | 'audit.chunk.behind';

/** Raises an alert of notify; it throws when notify does not take it, so that the job tries again. */
export type ChainAlert = (
  kind: ChainAlertKind,
  key: string,
  details: Readonly<Record<string, string | number>>,
) => Promise<void>;

interface ChunkPart {
  day: string;
  part: number;
  count: number;
  sha256: string;
  data: Binary;
  chunkedAt: Date;
}

interface ChunkDone {
  day: string;
  part: 'done';
  parts: number;
  count: number;
  chunkedAt: Date;
}

/** One thing that does not match, and the day it is on. */
export interface ChainProblem {
  day: string;
  what:
    | 'first'
    | 'missing'
    | 'link'
    | 'entries'
    | 'entry'
    | 'chunk'
    | 'anchor'
    | 'anchorMissing'
    | 'dayMissing';
}

const sha256 = (data: string | Uint8Array): string =>
  createHash('sha256').update(data).digest('hex');

/**
 * A day's hash (D-486 rule 6): SHA-256 of the day before's hash, the day, its count and each entry's
 * `contentHash` in the order of `recordedAt` and `_id`, one to a line.
 */
export function dayHashOf(
  previousHash: string,
  day: string,
  contentHashes: readonly string[],
): string {
  return sha256([previousHash, day, String(contentHashes.length), ...contentHashes].join('\n'));
}

/** An entry as one line of a chunk: its canonical JSON, with its id as text. */
export function lineOf(entry: StoredEntry & { _id: ObjectId }): string {
  return canonicalOf({ ...entry, _id: entry._id.toHexString() });
}

/** An entry read back from a line: its id, its hash, and whether its content still gives that hash. */
export interface LineEntry {
  id: string;
  contentHash: string;
  entry: AuditEntry;
  /** Worked out when it is asked for: a page of a chunk's entries does not need it. */
  readonly valid: boolean;
}

export function entryOfLine(line: string): LineEntry {
  const { _id: id, contentHash: hash, ...content } = JSON.parse(line) as Record<string, unknown>;
  const contentHash = String(hash);
  const entry = {
    ...content,
    occurredAt: new Date(content['occurredAt'] as string),
    recordedAt: new Date(content['recordedAt'] as string),
  } as unknown as AuditEntry;
  return {
    id: String(id),
    contentHash,
    entry,
    get valid() {
      return givesHash(entry, contentHash);
    },
  };
}

/** A chunk whose part is gone, out of order or not its SHA-256 any more. */
export class ChunkBroken extends Error {
  readonly day: string;

  constructor(day: string) {
    super(`The chunk of ${day} is broken.`);
    this.name = 'ChunkBroken';
    this.day = day;
  }
}

/**
 * What a day's entries give again: their hashes in order, and whether one does not match. The rest
 * are not looked at after that one, so a day costs one search for a half that is not there (`givesHash`).
 */
interface Recount {
  hashes: string[];
  bad: boolean;
}

export interface ChainOptions {
  db: Db;
  clock: Clock;
  anchors: AnchorStore;
  alert: ChainAlert;
  /**
   * A day that was behind is in chunks at last, so its `audit.chunk.behind` can be put right. It
   * never throws: the day is not looked at again. A chain that is only checked needs none.
   */
  chunkedLate?: (day: string) => Promise<void>;
  logger: { error(fields: Readonly<Record<string, unknown>>, message: string): void };
}

export interface Chain extends ChainReads {
  /** Closes every day not closed up to `day`, then anchors and tells the ones it closed. */
  close(day: string): Promise<AuditDay[]>;
  /** Checks the chain (the job of `day`); gives what does not match, and alerts on it. */
  verify(day: string): Promise<ChainProblem[]>;
  /** Puts the closed days older than the chunk's age into chunks (the job of `day`). */
  chunk(day: string): Promise<string[]>;
}

/** What is read of the chain: by its jobs, and by a page of the entries (`read.ts`). */
export interface ChainReads {
  /** The days whose chunk is done, with their part count. */
  chunkedDays(): Promise<Map<string, number>>;
  /** The first closed day: before it the chain had no day, so no entry was lost there. */
  firstDay(): Promise<string | undefined>;
  /** The entries of a chunked day, in order, read back from its parts. */
  chunkEntries(day: string, parts: number): AsyncGenerator<LineEntry>;
}

/** The reads of the chain, each with this long on the server: a job's time, or a request's. */
export function chainReads(db: Db, maxTimeMS: number): ChainReads {
  const days = db.collection<AuditDay>(AUDIT_DAYS);
  const chunks = db.collection<ChunkPart | ChunkDone>(AUDIT_CHUNKS);
  const parts = db.collection<ChunkPart>(AUDIT_CHUNKS);

  async function chunkedDays(): Promise<Map<string, number>> {
    const done = await chunks
      .find({ part: 'done' }, { projection: { _id: 0, day: 1, parts: 1 } })
      .hint('day_1_part_1')
      .maxTimeMS(maxTimeMS)
      .toArray();
    return new Map(done.map((record) => [record.day, (record as ChunkDone).parts]));
  }

  async function firstDay(): Promise<string | undefined> {
    const first = await days.findOne(
      {},
      { sort: { day: 1 }, projection: { _id: 0, day: 1 }, maxTimeMS },
    );
    return first?.day;
  }

  async function* chunkEntries(day: string, partCount: number): AsyncGenerator<LineEntry> {
    const found = parts
      .find({ day, part: { $gte: 0, $lt: partCount } })
      .sort({ part: 1 })
      .maxTimeMS(maxTimeMS);
    let expected = 0;
    for await (const part of found) {
      const data = part.data.buffer;
      if (part.part !== expected || sha256(data) !== part.sha256) {
        throw new ChunkBroken(day);
      }
      expected += 1;
      const lines = gunzipSync(data).toString('utf8').split('\n');
      lines.pop();
      if (lines.length !== part.count) throw new ChunkBroken(day);
      for (const line of lines) yield entryOfLine(line);
    }
    if (expected !== partCount) throw new ChunkBroken(day);
  }

  return { chunkedDays, firstDay, chunkEntries };
}

export function createChain({
  db,
  clock,
  anchors,
  alert,
  chunkedLate,
  logger,
}: ChainOptions): Chain {
  const entries = db.collection<StoredEntry & { _id: ObjectId }>(AUDIT_ENTRIES);
  const days = db.collection<AuditDay>(AUDIT_DAYS);
  const chunks = db.collection<ChunkPart | ChunkDone>(AUDIT_CHUNKS);
  const parts = db.collection<ChunkPart>(AUDIT_CHUNKS);
  const reads = chainReads(db, JOB_MAX_TIME_MS);

  const dayRange = (day: string) => ({
    recordedAt: { $gte: dayStart(day), $lt: dayStart(addDays(day, 1)) },
  });
  const inOrder = { recordedAt: 1, _id: 1 } as const;

  const dayRecord = (day: string) =>
    days.findOne({ day }, { projection: { _id: 0 }, maxTimeMS: JOB_MAX_TIME_MS });

  async function closeDay(day: string, previousHash: string): Promise<AuditDay> {
    const hashes: string[] = [];
    const found = entries
      .find(dayRange(day), { projection: { _id: 0, contentHash: 1 } })
      .sort(inOrder)
      .maxTimeMS(JOB_MAX_TIME_MS);
    for await (const { contentHash } of found) hashes.push(contentHash);
    const record: AuditDay = {
      day,
      count: hashes.length,
      previousHash,
      hash: dayHashOf(previousHash, day, hashes),
      closedAt: clock.now(),
    };
    try {
      await days.insertOne({ ...record });
      return record;
    } catch (thrown) {
      // Another run closed it first: its record is the day's.
      if (!isDuplicateKey(thrown)) throw thrown;
      return (await dayRecord(day)) as AuditDay;
    }
  }

  /** The day of the oldest entry still there; none when audit has no entry. */
  async function oldestEntryDay(): Promise<string | undefined> {
    const oldest = await entries.findOne(
      {},
      { sort: inOrder, projection: { _id: 0, recordedAt: 1 }, maxTimeMS: JOB_MAX_TIME_MS },
    );
    return oldest === null ? undefined : dayOf(oldest.recordedAt);
  }

  async function closeThrough(day: string): Promise<AuditDay[]> {
    dayNumber(day);
    const [last] = await days
      .find({}, { projection: { _id: 0 } })
      .sort({ day: -1 })
      .limit(1)
      .maxTimeMS(JOB_MAX_TIME_MS)
      .toArray();
    let start: string;
    let previousHash: string;
    if (last === undefined) {
      // The first close begins with the oldest entry's day, so that no entry is outside the chain.
      const first = await oldestEntryDay();
      start = first !== undefined && first < day ? first : day;
      previousHash = GENESIS_HASH;
    } else {
      start = addDays(last.day, 1);
      previousHash = last.hash;
    }
    const closed: AuditDay[] = [];
    for (let current = start; current <= day; current = addDays(current, 1)) {
      const record = await closeDay(current, previousHash);
      closed.push(record);
      previousHash = record.hash;
    }
    return closed;
  }

  async function close(day: string): Promise<AuditDay[]> {
    const closed = await closeThrough(day);
    // Run again (the anchor failed before): the day is closed, and its anchor is put again.
    const told = closed.length > 0 ? closed : [await dayRecord(day)].filter((r) => r !== null);
    for (const { day: closedDay, hash, count } of told) {
      await anchors.put({ day: closedDay, hash, count });
    }
    // After every anchor: a try that stops at an alert leaves no closed day without its own.
    for (const record of told) {
      await alert('audit.day.summary', record.day, {
        day: record.day,
        count: record.count,
        hash: record.hash,
      });
    }
    return closed;
  }

  // A day's entries again from its chunk; a part that is gone or changed is a broken chunk.
  async function recountChunk(day: string, partCount: number): Promise<Recount | undefined> {
    const recount: Recount = { hashes: [], bad: false };
    try {
      for await (const line of reads.chunkEntries(day, partCount)) {
        recount.hashes.push(line.contentHash);
        recount.bad ||= !line.valid;
      }
    } catch (thrown) {
      if (thrown instanceof ChunkBroken) return undefined;
      throw thrown;
    }
    return recount;
  }

  async function recountEntries(day: string): Promise<Recount> {
    const recount: Recount = { hashes: [], bad: false };
    const found = entries
      .find(dayRange(day), { projection: { _id: 0 } })
      .sort(inOrder)
      .maxTimeMS(JOB_MAX_TIME_MS);
    for await (const { contentHash, ...content } of found) {
      recount.hashes.push(contentHash);
      recount.bad ||= !givesHash(content, contentHash);
    }
    return recount;
  }

  const matches = (record: AuditDay, recount: Recount | undefined): boolean =>
    recount !== undefined &&
    !recount.bad &&
    recount.hashes.length === record.count &&
    dayHashOf(record.previousHash, record.day, recount.hashes) === record.hash;

  // Every anchor, not only the chain's days: one before or after them is a day the chain lost.
  async function anchorProblems(all: readonly AuditDay[]): Promise<ChainProblem[]> {
    const anchored = new Map(
      (await anchors.range(FIRST_DAY, LAST_DAY)).map((anchor) => [anchor.day, anchor]),
    );
    const problems: ChainProblem[] = [];
    for (const record of all) {
      const anchor = anchored.get(record.day);
      anchored.delete(record.day);
      if (anchor === undefined) problems.push({ day: record.day, what: 'anchorMissing' });
      else if (anchor.hash !== record.hash || anchor.count !== record.count) {
        problems.push({ day: record.day, what: 'anchor' });
      }
    }
    // An anchor whose day is not in the chain any more.
    for (const day of anchored.keys()) problems.push({ day, what: 'dayMissing' });
    return problems;
  }

  async function verify(day: string): Promise<ChainProblem[]> {
    const today = dayNumber(day);
    const all = await days
      .find({}, { projection: { _id: 0 } })
      .sort({ day: 1 })
      .maxTimeMS(JOB_MAX_TIME_MS)
      .toArray();
    const problems: ChainProblem[] = [];
    let previous: AuditDay | undefined;
    for (const record of all) {
      if (previous === undefined) {
        if (record.previousHash !== GENESIS_HASH) problems.push({ day: record.day, what: 'first' });
      } else {
        const expected = addDays(previous.day, 1);
        if (record.day !== expected) problems.push({ day: expected, what: 'missing' });
        if (record.previousHash !== previous.hash) problems.push({ day: record.day, what: 'link' });
      }
      previous = record;
    }
    // The days that were never closed: from the last closed one, or from the oldest entry when none
    // is, up to `day`. A new audit has no entry up to `day`, so no day is missing yet.
    const notClosed = previous === undefined ? await oldestEntryDay() : addDays(previous.day, 1);
    if (notClosed !== undefined && notClosed <= day) {
      problems.push({ day: notClosed, what: 'missing' });
    }

    const sampled = (record: AuditDay, recent: ReadonlySet<string>): boolean =>
      recent.has(record.day) ||
      dayNumber(record.day) % CHECK_EVERY_DAYS === today % CHECK_EVERY_DAYS;
    const chunked = await reads.chunkedDays();
    const recentClosed = new Set(all.slice(-RECENT_DAYS).map((record) => record.day));
    const recentChunked = new Set([...chunked.keys()].sort().slice(-RECENT_DAYS));
    // A day whose entries are all still there: its start is not yet past the TTL (a day spare).
    const fresh = dayOf(new Date(clock.now().getTime() - (ENTRY_TTL_DAYS - 1) * DAY_MS));
    for (const record of all) {
      const parts = chunked.get(record.day);
      if (parts !== undefined && sampled(record, recentChunked)) {
        if (!matches(record, await recountChunk(record.day, parts))) {
          problems.push({ day: record.day, what: 'chunk' });
        }
      }
      if (record.day >= fresh && sampled(record, recentClosed)) {
        const recount = await recountEntries(record.day);
        if (recount.bad) problems.push({ day: record.day, what: 'entry' });
        else if (!matches(record, recount)) problems.push({ day: record.day, what: 'entries' });
      }
    }
    problems.push(...(await anchorProblems(all)));

    const [firstProblem] = problems;
    if (firstProblem !== undefined) {
      logger.error(
        { problems: problems.slice(0, 50), count: problems.length },
        'The audit chain does not match its days, its chunks or its anchors.',
      );
      await alert('audit.chain.broken', firstProblem.day, {
        day: firstProblem.day,
        what: firstProblem.what,
        problems: problems.length,
      });
    }
    return problems;
  }

  async function writeParts(day: string): Promise<number> {
    let part = 0;
    let lines: string[] = [];
    let bytes = 0;
    const flush = async () => {
      if (lines.length === 0) return;
      const data = gzipSync(`${lines.join('\n')}\n`);
      try {
        await parts.insertOne({
          day,
          part,
          count: lines.length,
          sha256: sha256(data),
          data: new Binary(data),
          chunkedAt: clock.now(),
        });
      } catch (thrown) {
        // A run before wrote this part: reading the parts back checks it.
        if (!isDuplicateKey(thrown)) throw thrown;
      }
      part += 1;
      lines = [];
      bytes = 0;
    };
    const found = entries.find(dayRange(day)).sort(inOrder).maxTimeMS(JOB_MAX_TIME_MS);
    for await (const entry of found) {
      const line = lineOf(entry);
      const size = Buffer.byteLength(line) + 1;
      if (lines.length >= PART_ENTRIES || bytes + size > PART_BYTES) await flush();
      lines.push(line);
      bytes += size;
    }
    await flush();
    return part;
  }

  async function chunkDay(record: AuditDay): Promise<boolean> {
    const written = await writeParts(record.day);
    if (!matches(record, await recountChunk(record.day, written))) {
      logger.error({ day: record.day }, "A day's chunk does not give its hash again.");
      return false;
    }
    try {
      await chunks.insertOne({
        day: record.day,
        part: 'done',
        parts: written,
        count: record.count,
        chunkedAt: clock.now(),
      });
    } catch (thrown) {
      if (!isDuplicateKey(thrown)) throw thrown;
    }
    return true;
  }

  async function chunk(day: string): Promise<string[]> {
    const due = addDays(day, -CHUNK_AGE_DAYS);
    const chunked = await reads.chunkedDays();
    const waiting = (
      await days
        .find({ day: { $lte: due } }, { projection: { _id: 0 } })
        .sort({ day: 1 })
        .maxTimeMS(JOB_MAX_TIME_MS)
        .toArray()
    ).filter((record) => !chunked.has(record.day));
    const ageOf = (waitingDay: string): number => dayNumber(day) - dayNumber(waitingDay);
    const done = new Set<string>();
    const broken: string[] = [];
    for (const record of waiting.slice(0, CHUNK_DAYS_PER_RUN)) {
      if (!(await chunkDay(record))) {
        broken.push(record.day);
        continue;
      }
      done.add(record.day);
      if (ageOf(record.day) > CHUNK_BEHIND_DAYS) await chunkedLate?.(record.day);
    }
    // After every chunk: no day waits for an alert that notify does not take.
    for (const brokenDay of broken) {
      await alert('audit.chain.broken', brokenDay, { day: brokenDay, what: 'chunk' });
    }
    const behind = waiting.find((record) => !done.has(record.day));
    if (behind !== undefined) {
      const age = ageOf(behind.day);
      if (age > CHUNK_BEHIND_DAYS) {
        await alert('audit.chunk.behind', behind.day, { day: behind.day, ageDays: age });
      }
    }
    return [...done];
  }

  return { close, verify, chunk, ...reads };
}
