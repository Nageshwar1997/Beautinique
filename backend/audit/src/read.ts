// Reading audit (docs/tasks/05-audit/TASK.md §3, D-486 rule 9, D-487): pages of entries and of
// security events, the newest first. A day still in the entries is read there; a day in a chunk is
// read from its chunk, so a window reaches the days whose entries the TTL has taken.
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import {
  AUDIT_PAGE_SIZE,
  type auditEntryItemSchema,
  type securityEventItemSchema,
} from '@beautinique/shared-contracts';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type Db, type Filter } from 'mongodb';
import type { input } from 'zod';

import { chainReads, ChunkBroken } from './chain.ts';
import { AUDIT_ENTRIES, ENTRY_TTL_DAYS, SECURITY_EVENTS } from './collections.ts';
import { addDays, DAY_MS, dayOf, dayStart } from './days.ts';
import type { AuditEntry, StoredEntry } from './entries.ts';
import type { SecurityRecord } from './security.ts';

export type EntryItem = input<typeof auditEntryItemSchema>;
export type SecurityEventItem = input<typeof securityEventItemSchema>;

/** Where a page goes on from: the last item's `recordedAt` and id. */
export interface PageCursor {
  at: Date;
  id: string;
}

export interface Page<T> {
  items: T[];
  next: string | null;
}

/**
 * A page of entries, with the window's days that are lost, the newest first: the TTL took them
 * before their chunk (D-487), or this page reached them and their chunk is broken.
 */
export interface EntriesPage extends Page<EntryItem> {
  lostDays: string[];
}

/** The window of time asked for: from (inclusive) to (exclusive). */
export interface Window {
  from: Date;
  to: Date;
}

export interface EntryFilters {
  requestId?: string | undefined;
  accountId?: string | undefined;
  action?: string | undefined;
  targetType?: string | undefined;
  targetId?: string | undefined;
}

export interface SecurityFilters {
  kind?: string | undefined;
  accountId?: string | undefined;
}

export const cursorText = ({ at, id }: PageCursor): string => `${String(at.getTime())}.${id}`;

/** A cursor as the contract has already checked it (`AUDIT_CURSOR`). */
export function cursorOf(text: string): PageCursor {
  const [at = '', id = ''] = text.split('.');
  return { at: new Date(Number(at)), id };
}

const PAGE_PLUS_ONE = AUDIT_PAGE_SIZE + 1;

// The items after the cursor, the newest first: an earlier time, or the same time and a smaller id.
const beforeCursor = (cursor: PageCursor | undefined) =>
  cursor === undefined
    ? {}
    : {
        $or: [
          { recordedAt: { $lt: cursor.at } },
          { recordedAt: cursor.at, _id: { $lt: new ObjectId(cursor.id) } },
        ],
      };
const newestFirst = { recordedAt: -1, _id: -1 } as const;

function pageOf<T extends { recordedAt: string; id: string }>(found: T[]): Page<T> {
  const items = found.slice(0, AUDIT_PAGE_SIZE);
  const last = items.at(-1);
  return {
    items,
    next:
      found.length > AUDIT_PAGE_SIZE && last !== undefined
        ? cursorText({ at: new Date(last.recordedAt), id: last.id })
        : null,
  };
}

/** An entry as it is read: its id, its content with dates as UTC text, and its hash. */
export function entryItemOf(id: string, entry: AuditEntry, contentHash: string): EntryItem {
  return {
    id,
    service: entry.service,
    action: entry.action,
    permission: entry.permission,
    actor: entry.actor,
    target: entry.target,
    scope: entry.scope,
    changes: entry.changes,
    reason: entry.reason,
    result: entry.result,
    ip: entry.ip,
    browser: entry.browser,
    requestId: entry.requestId,
    occurredAt: entry.occurredAt.toISOString(),
    recordedAt: entry.recordedAt.toISOString(),
    contentHash,
  };
}

const entryFilterOf = (filters: EntryFilters): Filter<StoredEntry> => ({
  ...(filters.requestId === undefined ? {} : { requestId: filters.requestId }),
  ...(filters.accountId === undefined ? {} : { 'actor.accountId': filters.accountId }),
  ...(filters.action === undefined ? {} : { action: filters.action }),
  ...(filters.targetType === undefined ? {} : { 'target.type': filters.targetType }),
  ...(filters.targetId === undefined ? {} : { 'target.id': filters.targetId }),
});

// The same filters on an entry read from a chunk.
const entryMatches = (entry: AuditEntry, filters: EntryFilters): boolean =>
  (filters.requestId === undefined || entry.requestId === filters.requestId) &&
  (filters.accountId === undefined || entry.actor?.accountId === filters.accountId) &&
  (filters.action === undefined || entry.action === filters.action) &&
  (filters.targetType === undefined || entry.target?.type === filters.targetType) &&
  (filters.targetId === undefined || entry.target?.id === filters.targetId);

/** A stretch of the window read from one place: the entries, or one day's chunk. */
type Stretch =
  | { from: Date; to: Date; chunk?: undefined }
  | { from: Date; to: Date; chunk: { day: string; parts: number } };

export interface Reader {
  /** A page of entries in a window, or of one request when there is no window. */
  entries(
    filters: EntryFilters,
    window: Window | undefined,
    cursor: PageCursor | undefined,
  ): Promise<EntriesPage>;
  securityEvents(
    filters: SecurityFilters,
    window: Window,
    cursor: PageCursor | undefined,
  ): Promise<Page<SecurityEventItem>>;
}

export function createReader({ db, clock }: { db: Db; clock: Clock }): Reader {
  // On the service's own client and in a request's time: the chain's client is for its jobs.
  const chain = chainReads(db, QUERY_MAX_TIME_MS);
  const entries = db.collection<StoredEntry & { _id: ObjectId }>(AUDIT_ENTRIES);
  const security = db.collection<SecurityRecord & { recordedAt: Date; _id: ObjectId }>(
    SECURITY_EVENTS,
  );

  const fromEntries = async (
    filter: Filter<StoredEntry & { _id: ObjectId }>,
    limit: number,
  ): Promise<EntryItem[]> => {
    const found = await entries
      .find(filter)
      .sort(newestFirst)
      .limit(limit)
      .maxTimeMS(QUERY_MAX_TIME_MS)
      .toArray();
    return found.map(({ _id, contentHash, ...entry }) =>
      entryItemOf(_id.toHexString(), entry, contentHash),
    );
  };

  // The window's days, the newest first: a day in a chunk alone, the days between in one stretch.
  // A day from the chain's first on, with no chunk and past the TTL's edge (the same edge as the
  // chain's check, a day spare), is lost: the TTL took its entries before a chunk was made.
  // `kept` is the oldest day whose entries are all still there.
  async function stretchesOf({
    from,
    to,
  }: Window): Promise<{ stretches: Stretch[]; lost: string[]; kept: string }> {
    const [chunked, first] = await Promise.all([chain.chunkedDays(), chain.firstDay()]);
    const kept = dayOf(new Date(clock.now().getTime() - (ENTRY_TTL_DAYS - 1) * DAY_MS));
    const stretches: Stretch[] = [];
    const lost: string[] = [];
    const last = new Date(to.getTime() - 1);
    for (let day = dayOf(last); dayStart(day) >= dayStart(dayOf(from)); day = addDays(day, -1)) {
      const start = new Date(Math.max(dayStart(day).getTime(), from.getTime()));
      const end = new Date(Math.min(dayStart(addDays(day, 1)).getTime(), to.getTime()));
      const parts = chunked.get(day);
      const previous = stretches.at(-1);
      if (parts === undefined && first !== undefined && day >= first && day < kept) lost.push(day);
      if (parts !== undefined) stretches.push({ from: start, to: end, chunk: { day, parts } });
      else if (previous !== undefined && previous.chunk === undefined) previous.from = start;
      else stretches.push({ from: start, to: end });
    }
    return { stretches, lost, kept };
  }

  async function fromChunk(
    stretch: Stretch & { chunk: { day: string; parts: number } },
    filters: EntryFilters,
    cursor: PageCursor | undefined,
    limit: number,
  ): Promise<EntryItem[]> {
    const found: EntryItem[] = [];
    for await (const { id, contentHash, entry } of chain.chunkEntries(
      stretch.chunk.day,
      stretch.chunk.parts,
    )) {
      const at = entry.recordedAt.getTime();
      const inWindow = at >= stretch.from.getTime() && at < stretch.to.getTime();
      const after =
        cursor === undefined ||
        at < cursor.at.getTime() ||
        (at === cursor.at.getTime() && id < cursor.id);
      if (inWindow && after && entryMatches(entry, filters)) {
        found.push(entryItemOf(id, entry, contentHash));
      }
    }
    // A chunk is in the order of the chain, the oldest first.
    return found.reverse().slice(0, limit);
  }

  return {
    async entries(filters, window, cursor) {
      const match = entryFilterOf(filters);
      if (window === undefined) {
        // One request: only the entries still kept (its days in chunks need a window).
        const page = pageOf(
          await fromEntries({ ...match, ...beforeCursor(cursor) }, PAGE_PLUS_ONE),
        );
        return { ...page, lostDays: [] };
      }
      const found: EntryItem[] = [];
      const { stretches, lost, kept } = await stretchesOf(window);
      const broken: string[] = [];
      for (const stretch of stretches) {
        const need = PAGE_PLUS_ONE - found.length;
        if (need <= 0) break;
        // A stretch all after the cursor has nothing for this page.
        if (cursor !== undefined && stretch.from > cursor.at) continue;
        if (stretch.chunk !== undefined) {
          try {
            found.push(...(await fromChunk(stretch, filters, cursor, need)));
            continue;
          } catch (thrown) {
            if (!(thrown instanceof ChunkBroken)) throw thrown;
          }
          // The chain's daily check raises the alert of a broken chunk; the rest of the window is
          // read, and the day itself while its entries are still kept.
          if (stretch.chunk.day < kept) {
            broken.push(stretch.chunk.day);
            continue;
          }
        }
        found.push(
          ...(await fromEntries(
            {
              ...match,
              recordedAt: { $gte: stretch.from, $lt: stretch.to },
              ...beforeCursor(cursor),
            },
            need,
          )),
        );
      }
      return { ...pageOf(found), lostDays: [...lost, ...broken].sort().reverse() };
    },

    async securityEvents(filters, { from, to }, cursor) {
      const found = await security
        .find({
          recordedAt: { $gte: from, $lt: to },
          ...(filters.kind === undefined ? {} : { kind: filters.kind }),
          ...(filters.accountId === undefined ? {} : { accountId: filters.accountId }),
          ...beforeCursor(cursor),
        })
        .sort(newestFirst)
        .limit(PAGE_PLUS_ONE)
        .maxTimeMS(QUERY_MAX_TIME_MS)
        .toArray();
      return pageOf(
        found.map((record) => ({
          id: record._id.toHexString(),
          kind: record.kind,
          counted: record.counted,
          count: record.count,
          accountId: record.accountId,
          personId: record.personId,
          app: record.app,
          sessionId: record.sessionId,
          ip: record.ip,
          browser: record.browser,
          requestId: record.requestId,
          firstAt: record.firstAt.toISOString(),
          lastAt: record.lastAt.toISOString(),
          recordedAt: record.recordedAt.toISOString(),
        })),
      );
    },
  };
}
