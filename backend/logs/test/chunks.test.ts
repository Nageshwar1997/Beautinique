import { gunzipSync } from 'node:zlib';

import { describe, expect, test } from 'vitest';

import { CHUNK_SPAN_MAX_MS, createChunkWriter, type LogChunk } from '../src/chunks.ts';
import { memoryLogger } from './utils/lines.ts';

const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const at = (seconds: number) => new Date(T0 + seconds * 1000);
const linesOf = (chunk: LogChunk) => gunzipSync(chunk.data).toString('utf8').trimEnd().split('\n');

function setup(options: { maxLines?: number; maxBuffered?: number; failures?: number } = {}) {
  const written: LogChunk[] = [];
  let failures = options.failures ?? 0;
  const logger = memoryLogger();
  const writer = createChunkWriter({
    insert: (chunk) => {
      if (failures > 0) {
        failures -= 1;
        return Promise.reject(new Error('The database does not answer.'));
      }
      written.push(chunk);
      return Promise.resolve();
    },
    logger,
    ...(options.maxLines === undefined ? {} : { maxLines: options.maxLines }),
    ...(options.maxBuffered === undefined ? {} : { maxBuffered: options.maxBuffered }),
  });
  return { writer, written, logger };
}

describe('the chunks of request lines (docs/ARCHITECTURE.md §8 rule 2, AC-LOGS-2)', () => {
  test('a flush writes the lines held as one gzip chunk, with the first and last time', async () => {
    const { writer, written } = setup();
    writer.append('{"n":2}', at(5));
    writer.append('{"n":1}', at(1));
    writer.append('{"n":3}', at(9));

    await writer.flush();

    expect(written).toHaveLength(1);
    const [chunk] = written as [LogChunk];
    expect(chunk.count).toBe(3);
    expect(chunk.startAt).toEqual(at(1));
    expect(chunk.endAt).toEqual(at(9));
    expect(linesOf(chunk)).toEqual(['{"n":2}', '{"n":1}', '{"n":3}']);
    expect(writer.size).toBe(0);
  });

  test('a flush with nothing held writes nothing', async () => {
    const { writer, written } = setup();
    await writer.flush();
    expect(written).toEqual([]);
  });

  test('a full chunk is written at once, without a flush', async () => {
    const { writer, written } = setup({ maxLines: 3 });
    for (let i = 0; i < 4; i += 1) writer.append(`{"n":${String(i)}}`, at(i));

    await writer.flush();

    expect(written.map((chunk) => chunk.count)).toEqual([3, 1]);
    expect(linesOf(written[0] as LogChunk)).toEqual(['{"n":0}', '{"n":1}', '{"n":2}']);
  });

  test('a flush writes everything held, a chunk of the most lines at a time', async () => {
    const { writer, written } = setup({ maxLines: 2, failures: 2 });
    for (let i = 0; i < 5; i += 1) writer.append(`{"n":${String(i)}}`, at(i));
    await writer.flush(); // the two full chunks failed while they were appended
    expect(written.map((chunk) => chunk.count)).toEqual([2, 2, 1]);
  });

  test('lines held for hours go in chunks of an hour at most, as the reader looks for them', async () => {
    const { writer, written } = setup();
    // A line a minute for 150 minutes, two of them a little out of order: no chunk was taken.
    const minutes = Array.from({ length: 150 }, (_, minute) => minute);
    [minutes[60], minutes[61]] = [61, 60];
    for (const minute of minutes) writer.append(`{"n":${String(minute)}}`, at(minute * 60));

    await writer.flush();

    const spans = written.map(({ startAt, endAt }) => endAt.getTime() - startAt.getTime());
    expect(Math.max(...spans)).toBeLessThanOrEqual(CHUNK_SPAN_MAX_MS);
    expect(written.map((chunk) => chunk.count)).toEqual([60, 61, 29]);
    expect(written.flatMap(linesOf)).toEqual(minutes.map((minute) => `{"n":${String(minute)}}`));
    expect(writer.size).toBe(0);
  });

  test('a chunk that fails stays held, in order, and the next flush writes it', async () => {
    const { writer, written, logger } = setup({ failures: 1 });
    writer.append('{"n":1}', at(1));
    writer.append('{"n":2}', at(2));

    await writer.flush();
    expect(written).toEqual([]);
    expect(writer.size).toBe(2);
    expect(logger.errors.map((entry) => entry.fields['lines'])).toEqual([2]);

    writer.append('{"n":3}', at(3));
    await writer.flush();
    expect(linesOf(written[0] as LogChunk)).toEqual(['{"n":1}', '{"n":2}', '{"n":3}']);
  });

  test('past the most lines held, the oldest go and how many is logged', async () => {
    const { writer, written, logger } = setup({ maxLines: 10, maxBuffered: 3 });
    for (let i = 1; i <= 5; i += 1) writer.append(`{"n":${String(i)}}`, at(i));

    expect(writer.size).toBe(3);
    expect(logger.errors.map((entry) => entry.fields['dropped'])).toEqual([1, 1]);
    await writer.flush();
    expect(linesOf(written[0] as LogChunk)).toEqual(['{"n":3}', '{"n":4}', '{"n":5}']);
  });

  test('the lines given back by a failed chunk count against the most held', async () => {
    const { writer, written, logger } = setup({ maxLines: 10, maxBuffered: 3, failures: 1 });
    for (let i = 1; i <= 3; i += 1) writer.append(`{"n":${String(i)}}`, at(i));
    const flushing = writer.flush();
    await Promise.resolve(); // the chunk has taken the three lines, and is being written
    expect(writer.size).toBe(0);
    writer.append('{"n":4}', at(4));
    writer.append('{"n":5}', at(5));
    await flushing;

    expect(writer.size).toBe(3);
    expect(logger.errors.map((entry) => entry.fields['dropped'])).toContain(2);
    await writer.flush();
    expect(linesOf(written[0] as LogChunk)).toEqual(['{"n":3}', '{"n":4}', '{"n":5}']);
  });

  test('one write at a time: two flushes do not write the same lines twice', async () => {
    const { writer, written } = setup();
    writer.append('{"n":1}', at(1));
    await Promise.all([writer.flush(), writer.flush()]);
    expect(written).toHaveLength(1);
  });
});
