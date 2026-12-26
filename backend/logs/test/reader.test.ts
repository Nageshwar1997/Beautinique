import { gzipSync } from 'node:zlib';

import { Binary, ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { CHUNK_SPAN_MAX_MS } from '../src/chunks.ts';
import { LOG_CHUNKS } from '../src/collections.ts';
import { createRequestLogsReader } from '../src/reader.ts';
import { fakeDb } from './utils/fake-db.ts';
import { lineOf } from './utils/lines.ts';

const at = (minute: number, second = 0) =>
  new Date(Date.UTC(2026, 11, 10, 1, minute, second)).toISOString();

// A chunk of lines, written in order: the first line's time is its start, the last's its end.
function chunkOf(texts: string[], startAt: string, endAt: string) {
  return {
    _id: new ObjectId(),
    startAt: new Date(startAt),
    endAt: new Date(endAt),
    count: texts.length,
    data: new Binary(gzipSync(`${texts.join('\n')}\n`)),
  };
}

const setup = (options?: { pageSize?: number; chunksPerPage?: number }) => {
  const { db, collection } = fakeDb();
  const chunks = collection(LOG_CHUNKS);
  const first = [
    lineOf({ at: at(0, 10), requestId: 'r1' }),
    lineOf({ at: at(0, 20), requestId: 'r2' }),
  ];
  const second = [
    lineOf({ at: at(1, 10), requestId: 'r3', status: 500 }),
    lineOf({ at: at(1, 20), requestId: 'r1' }),
  ];
  const summary = {
    kind: 'summary',
    of: 'rejected',
    network: '203.0.113.0',
    route: '/*',
    count: 120,
    firstAt: at(1, 30),
    lastAt: at(1, 50),
  };
  chunks.docs.push(
    chunkOf(
      first.map((line) => JSON.stringify(line)),
      at(0, 10),
      at(0, 20),
    ),
    chunkOf(
      [...second.map((line) => JSON.stringify(line)), JSON.stringify(summary), '{broken'],
      at(1, 10),
      at(1, 50),
    ),
    // A chunk long before the window.
    chunkOf(
      [JSON.stringify(lineOf({ at: '2026-12-09T01:00:00.000Z' }))],
      '2026-12-09T01:00:00.000Z',
      '2026-12-09T01:00:00.000Z',
    ),
  );
  return { reader: createRequestLogsReader(db, options), first, second, summary };
};

const WINDOW = { from: at(0), to: at(5) };

describe('reading the request logs (§3.5, D-493)', () => {
  it('gives the lines of the window, the newest first, with the summaries, and no broken line', async () => {
    const { reader, first, second, summary } = setup();
    const page = await reader.read(WINDOW);
    expect(page).toEqual({
      items: [summary, second[1], second[0], first[1], first[0]],
      next: null,
    });
  });

  it('gives only the lines of one request, never a summary', async () => {
    const { reader } = setup();
    const page = await reader.read({ ...WINDOW, requestId: 'r1' });
    expect(page.items.map((item) => item.kind === 'summary' || item.requestId)).toEqual([
      'r1',
      'r1',
    ]);
  });

  it('keeps out the lines outside the window, even in a chunk of it', async () => {
    const { reader, second } = setup();
    const page = await reader.read({ from: at(1, 10), to: at(1, 20) });
    expect(page.items).toEqual([second[0]]);
  });

  it('goes page by page with the cursor, and the last page has no next', async () => {
    const { reader, first, second, summary } = setup({ pageSize: 2 });
    const one = await reader.read(WINDOW);
    expect(one.items).toEqual([summary, second[1]]);
    expect(one.next).toMatch(/^\d+\.[a-f0-9]{24}\.1$/);
    const two = await reader.read({ ...WINDOW, cursor: one.next as string });
    expect(two.items).toEqual([second[0], first[1]]);
    const three = await reader.read({ ...WINDOW, cursor: two.next as string });
    expect(three).toEqual({ items: [first[0]], next: null });
  });

  it('reads at most its share of chunks, and the next page goes on from there', async () => {
    const { reader, first } = setup({ chunksPerPage: 1 });
    const one = await reader.read({ ...WINDOW, requestId: 'r2' });
    expect(one.items).toEqual([]);
    expect(one.next).toMatch(/\.0$/);
    const two = await reader.read({ ...WINDOW, requestId: 'r2', cursor: one.next as string });
    expect(two.items).toEqual([first[1]]);
  });

  it('looks back for a chunk that started before the window, at most an hour', () => {
    expect(CHUNK_SPAN_MAX_MS).toBe(3_600_000);
  });
});
