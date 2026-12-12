// Reading the request logs (docs/tasks/04-logs/TASK.md §3.5, D-402, D-493): a window of time, of one
// request or all, the newest first, a page at a time. Audit asks, after its own entry of the read.
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';

import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { LOGS_PAGE_SIZE } from '@beautinique/shared-contracts';
import { ObjectId, type Binary, type Db, type Filter } from 'mongodb';

import type { LogChunk } from './chunks.ts';
import { LOG_CHUNKS } from './collections.ts';
import type { RequestLinesQuery } from './facade.ts';
import type { RequestLine } from './line.ts';
import type { SummaryLine } from './rejected.ts';

const gunzipped = promisify(gunzip);

/** The most chunks one page reads: a page with few matches ends early, with its `next`. */
export const CHUNKS_PER_PAGE = 200;
/**
 * How far before the window a chunk may start and still hold its lines: a chunk is written every
 * 60 s, and held longer only while the database did not answer (D-479).
 */
export const CHUNK_SPAN_MAX_MS = 3_600_000;

export type LogItem = RequestLine | SummaryLine;

export interface LogsPage {
  items: LogItem[];
  next: string | null;
}

interface Cursor {
  at: Date;
  id: ObjectId;
  line: number;
}

type StoredChunk = Omit<LogChunk, 'data'> & { _id: ObjectId; data: Binary };

/** A cursor as the contract has already checked it (`LOGS_CURSOR`). */
function cursorOf(text: string): Cursor {
  const [at = '0', id = '', line = '0'] = text.split('.');
  return { at: new Date(Number(at)), id: new ObjectId(id), line: Number(line) };
}

const cursorText = (chunk: StoredChunk, line: number): string =>
  `${String(chunk.startAt.getTime())}.${chunk._id.toHexString()}.${String(line)}`;

// The lines of a chunk as they were written: one JSON a line; a line that does not read is skipped.
function linesOf(text: string): LogItem[] {
  const lines: LogItem[] = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    try {
      lines.push(JSON.parse(line) as LogItem);
    } catch {
      // A broken line is never in the answer.
    }
  }
  return lines;
}

const timeOf = (item: LogItem): number =>
  Date.parse(item.kind === 'summary' ? item.lastAt : item.at);

export interface RequestLogsReader {
  read(query: RequestLinesQuery): Promise<LogsPage>;
}

export function createRequestLogsReader(
  db: Db,
  { pageSize = LOGS_PAGE_SIZE, chunksPerPage = CHUNKS_PER_PAGE } = {},
): RequestLogsReader {
  const chunks = db.collection<StoredChunk>(LOG_CHUNKS);

  return {
    async read({ from, to, requestId, cursor }) {
      const start = new Date(from);
      const end = new Date(to);
      const after = cursor === undefined ? undefined : cursorOf(cursor);
      const filter: Filter<StoredChunk> = {
        startAt: { $gte: new Date(start.getTime() - CHUNK_SPAN_MAX_MS), $lt: end },
        endAt: { $gte: start },
        ...(after === undefined
          ? {}
          : {
              // Its own chunk again only for the lines before the cursor's; at line 0, none are left.
              $or: [
                { startAt: { $lt: after.at } },
                {
                  startAt: after.at,
                  _id: after.line === 0 ? { $lt: after.id } : { $lte: after.id },
                },
              ],
            }),
      };
      const found = chunks
        .find(filter)
        .sort({ startAt: -1, _id: -1 })
        .limit(chunksPerPage)
        .maxTimeMS(QUERY_MAX_TIME_MS);

      const items: LogItem[] = [];
      let read = 0;
      let last: StoredChunk | undefined;
      for await (const chunk of found) {
        read += 1;
        last = chunk;
        const lines = linesOf((await gunzipped(chunk.data.buffer)).toString('utf8'));
        const from = after?.id.equals(chunk._id) === true ? after.line : lines.length;
        for (let index = Math.min(from, lines.length) - 1; index >= 0; index -= 1) {
          const item = lines[index] as LogItem;
          const at = timeOf(item);
          if (at < start.getTime() || at >= end.getTime()) continue;
          if (requestId !== undefined && (item.kind === 'summary' || item.requestId !== requestId))
            continue;
          items.push(item);
          if (items.length === pageSize) return { items, next: cursorText(chunk, index) };
        }
      }
      // Every chunk of the window was read, or this page's share of them: the next page goes on.
      const more = read === chunksPerPage && last !== undefined;
      return { items, next: more ? cursorText(last as StoredChunk, 0) : null };
    },
  };
}
