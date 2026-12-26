import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import type { Logger } from '@beautinique/backend-server-kit';

const gzipped = promisify(gzip);

/** A chunk is written at least this often while lines come (docs/ARCHITECTURE.md §8 rule 2). */
export const CHUNK_EVERY_MS = 60_000;
/** The most lines in one chunk; a full chunk is written at once. */
export const CHUNK_MAX_LINES = 1_000;
/** The most lines held while the database does not answer; past it the oldest go, and are counted. */
export const BUFFER_MAX_LINES = 10_000;
/**
 * The longest time from a chunk's first line to its last: the reader looks for the chunks of a
 * window this far before it. Only lines held while the database did not answer come to it.
 */
export const CHUNK_SPAN_MAX_MS = 3_600_000;

/** One document of `log_chunks`: the lines as gzip NDJSON, with the time of the first and last. */
export interface LogChunk {
  startAt: Date;
  endAt: Date;
  count: number;
  data: Buffer;
}

export interface ChunkWriterOptions {
  insert: (chunk: LogChunk) => Promise<void>;
  logger: Logger;
  maxLines?: number;
  maxBuffered?: number;
}

export interface ChunkWriter {
  /** One line (JSON text) at its time; a full chunk starts a write. */
  append(text: string, at: Date): void;
  /** Writes every line held, a chunk at a time; stops at the first chunk that fails, which stays held. */
  flush(): Promise<void>;
  /** The lines held now. */
  readonly size: number;
}

interface Held {
  text: string;
  at: Date;
}

/**
 * The buffer of request lines (D-479): a chunk is written when it is full or on `flush()` (every
 * 60 s, and on the way out). A chunk that fails stays held for the next flush; past `maxBuffered`
 * the oldest lines go, and how many is logged. Writes happen one at a time.
 */
export function createChunkWriter({
  insert,
  logger,
  maxLines = CHUNK_MAX_LINES,
  maxBuffered = BUFFER_MAX_LINES,
}: ChunkWriterOptions): ChunkWriter {
  let held: Held[] = [];
  let queue: Promise<void> = Promise.resolve();

  const trim = (): void => {
    const extra = held.length - maxBuffered;
    if (extra <= 0) return;
    held = held.slice(extra);
    logger.error(
      { dropped: extra },
      'Request lines were dropped: the logs database has not taken a chunk for a while.',
    );
  };

  // The oldest lines that go in one chunk: `maxLines` at most, over `CHUNK_SPAN_MAX_MS` at most.
  const nextLines = (): Held[] => {
    let first = Infinity;
    let last = -Infinity;
    const taken = held.slice(0, maxLines);
    const beyond = taken.findIndex((line) => {
      first = Math.min(first, line.at.getTime());
      last = Math.max(last, line.at.getTime());
      return last - first > CHUNK_SPAN_MAX_MS;
    });
    return beyond === -1 ? taken : taken.slice(0, beyond);
  };

  // Writes one chunk of the oldest lines; `false` when there was none or it failed.
  const writeOne = async (): Promise<boolean> => {
    const taken = nextLines();
    if (taken.length === 0) return false;
    held = held.slice(taken.length);
    const times = taken.map((line) => line.at.getTime());
    try {
      const data = await gzipped(`${taken.map((line) => line.text).join('\n')}\n`);
      await insert({
        startAt: new Date(Math.min(...times)),
        endAt: new Date(Math.max(...times)),
        count: taken.length,
        data,
      });
      return true;
    } catch (error) {
      held = [...taken, ...held];
      trim();
      logger.error(
        { err: error, lines: taken.length },
        'A chunk of request logs was not written; the next flush tries again.',
      );
      return false;
    }
  };

  const run = (work: () => Promise<void>): Promise<void> => {
    queue = queue.then(work);
    return queue;
  };

  return {
    append(text, at) {
      held.push({ text, at });
      trim();
      if (held.length >= maxLines) {
        void run(async () => {
          if (held.length >= maxLines) await writeOne();
        });
      }
    },
    flush() {
      return run(async () => {
        while (await writeOne());
      });
    },
    get size() {
      return held.length;
    },
  };
}
