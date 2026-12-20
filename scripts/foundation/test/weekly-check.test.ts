import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, test } from 'vitest';

import { ROOT } from '../src/constants/paths.ts';
import {
  ACT_AT,
  type Ask,
  istDayOf,
  parseNumber,
  readRecords,
  RECORDS_PATH,
  weeklyCheck,
  weeklyText,
  weighRecord,
  WEEKLY_LOOKS,
  WEEKLY_NUMBERS,
  type WeeklyRecord,
} from '../src/weekly-check.ts';

const doc = (name: string) => readFileSync(join(ROOT, 'docs', name), 'utf8');

// Each limit of the command, as the docs give it (docs/ARCHITECTURE.md §9, docs/RISKS.md,
// docs/OPERATIONS.md): a limit changed in one place and not the other fails here.
const SOURCES: Readonly<Record<string, { file: string; find: RegExp; scale?: number }>> = {
  'render-hours': { file: 'ARCHITECTURE.md', find: /\| Render ghante +\| (\d+)\/mahina/ },
  'render-bandwidth': {
    file: 'ARCHITECTURE.md',
    find: /\| Render outbound bandwidth \| (\d+) GB\/mahina/,
  },
  'atlas-size': {
    file: 'ARCHITECTURE.md',
    find: /\| Atlas har cluster +\| ([\d.]+) GB/,
    scale: 1024,
  },
  'atlas-out': { file: 'RISKS.md', find: /rolling 7 din me \d+ GB data andar aur (\d+) GB bahar/ },
  'neon-compute': { file: 'ARCHITECTURE.md', find: /\| Neon +\| (\d+) CU-ghante\/mahina/ },
  'neon-storage': { file: 'ARCHITECTURE.md', find: /\| Neon ki jagah +\| (\d+) GB/ },
  'neon-transfer': { file: 'RISKS.md', find: /project ka (\d+) GB\/mahina public transfer/ },
  'emails-day': { file: 'ARCHITECTURE.md', find: /\| Emails +\| (\d+)\/din/ },
  'redis-memory': { file: 'ARCHITECTURE.md', find: /Free Key Value (\d+) MB/ },
  'vercel-deploys': { file: 'OPERATIONS.md', find: /din ke (\d+) deploys/ },
};

/** Answers the questions in turn, and fails a test that asks more than it gave. */
function answers(...given: string[]): Ask & { asked: string[] } {
  const asked: string[] = [];
  const ask = (question: string) => {
    asked.push(question);
    const next = given.shift();
    if (next === undefined) throw new Error(`No answer left for: ${question}`);
    return Promise.resolve(next);
  };
  return Object.assign(ask, { asked });
}

/** Every number skipped, then each look in turn: yes, but `no` for the ids given. */
function looks(noes: readonly string[] = []): string[] {
  return WEEKLY_LOOKS.map((look) => (noes.includes(look.id) ? 'no' : 'yes'));
}

function numbersThen(values: Readonly<Record<string, string>>, noes: readonly string[] = []) {
  return [...WEEKLY_NUMBERS.map((item) => values[item.id] ?? ''), ...looks(noes)];
}

let folder: string | undefined;
afterEach(() => {
  if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
  folder = undefined;
});
function recordsFile(): string {
  folder = mkdtempSync(join(tmpdir(), 'bq-weekly-'));
  return join(folder, 'weekly-check', 'records.json');
}

describe('the weekly check’s numbers and looks', () => {
  test('ids are unique, and a number has its work exactly when it has a limit', () => {
    const ids = [...WEEKLY_NUMBERS, ...WEEKLY_LOOKS].map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const item of WEEKLY_NUMBERS)
      assert.equal(item.act !== undefined, item.limit !== undefined, item.id);
  });

  test('every limit is the one the docs give', () => {
    const limited = WEEKLY_NUMBERS.filter((item) => item.limit !== undefined);
    assert.deepEqual(limited.map((item) => item.id).sort(), Object.keys(SOURCES).sort());
    for (const item of limited) {
      const source = SOURCES[item.id];
      assert.ok(source !== undefined);
      const found = source.find.exec(doc(source.file));
      assert.ok(found?.[1] !== undefined, `${item.id}: not in ${source.file}`);
      assert.equal(item.limit, Number(found[1]) * (source.scale ?? 1), item.id);
    }
  });

  test('the records file is not in git (OPERATIONS §9 rule 2)', () => {
    const ignored = readFileSync(join(ROOT, '.gitignore'), 'utf8').split(/\r?\n/);
    assert.ok(ignored.includes(`${RECORDS_PATH.split(/[\\/]/)[0] ?? ''}/`));
  });
});

describe('parseNumber', () => {
  test('takes a whole or decimal number, with or without commas', () => {
    assert.equal(parseNumber('412'), 412);
    assert.equal(parseNumber(' 4.25 '), 4.25);
    assert.equal(parseNumber('1,20,000'), 120_000);
    assert.equal(parseNumber('0'), 0);
  });

  test('turns away anything else', () => {
    for (const text of ['', 'abc', '-3', '4 GB', '1e3', '.5', '5.'])
      assert.equal(parseNumber(text), undefined, text);
  });
});

describe('istDayOf', () => {
  test('turns over at midnight IST, 18:30 UTC', () => {
    assert.equal(istDayOf(new Date('2026-12-20T18:29:59Z')), '2026-12-20');
    assert.equal(istDayOf(new Date('2026-12-20T18:30:00Z')), '2026-12-21');
  });
});

describe('weighRecord', () => {
  const at = (value: number): WeeklyRecord => ({
    day: '2026-12-20',
    numbers: { 'render-hours': value, 'render-build-minutes': 40 },
    looks: {},
  });
  const hours = (record: WeeklyRecord, before?: WeeklyRecord) =>
    weighRecord(record, before).lines.find((line) => line.item.id === 'render-hours');

  test('acts from 70% of the limit, not below', () => {
    assert.equal(hours(at(750 * ACT_AT))?.act, true);
    assert.equal(hours(at(750))?.act, true);
    assert.equal(hours(at(750 * ACT_AT - 1))?.act, false);
  });

  test('a number with no limit has no share and never acts', () => {
    const minutes = weighRecord(at(1)).lines.find(
      (line) => line.item.id === 'render-build-minutes',
    );
    assert.equal(minutes?.share, undefined);
    assert.equal(minutes?.act, false);
  });

  test('the change is against the record before, only when both have the number', () => {
    const before: WeeklyRecord = { day: '2026-12-13', numbers: { 'render-hours': 300 }, looks: {} };
    assert.equal(hours(at(412), before)?.change, 112);
    assert.equal(hours(at(412))?.change, undefined);
    const minutes = weighRecord(at(1), before).lines.find(
      (line) => line.item.id === 'render-build-minutes',
    );
    assert.equal(minutes?.change, undefined);
  });
});

describe('weeklyCheck', () => {
  const now = new Date('2026-12-20T05:00:00Z');

  test('asks again for a number it cannot read and for a look that is not a yes or a no', async () => {
    const path = recordsFile();
    const given = numbersThen({});
    // The first number: a word, then a number with its unit, then a number.
    given.splice(0, 1, 'many', '400 h', '400');
    // The first look: a blank and a "maybe" before its yes.
    given.splice(WEEKLY_NUMBERS.length + 2, 0, '', 'maybe');
    const ask = answers(...given);
    const result = await weeklyCheck({ ask, path, now });
    assert.equal(result.record.numbers['render-hours'], 400);
    assert.equal(result.record.looks['render-ips'], true);
    assert.equal(ask.asked.length, given.length);
  });

  test('keeps the day’s record, and the first record has nothing to change against', async () => {
    const path = recordsFile();
    const result = await weeklyCheck({
      ask: answers(...numbersThen({ 'render-bandwidth': '4', 'email-bounces': '2' }, ['backup'])),
      path,
      now,
    });
    assert.equal(result.before, undefined);
    assert.deepEqual(readRecords(path), [
      {
        day: '2026-12-20',
        numbers: { 'render-bandwidth': 4, 'email-bounces': 2 },
        looks: Object.fromEntries(WEEKLY_LOOKS.map((look) => [look.id, look.id !== 'backup'])),
      },
    ]);
    const text = weeklyText(result).join('\n');
    assert.match(text, /Weekly check of 2026-12-20, the first record\./);
    assert.match(text, /Render: outbound bandwidth this month +4 GB +5 GB +80% ! +None/);
    assert.match(text, /Emails: bounces this week +2 bounces +None +None +None/);
    assert.match(
      text,
      /Act on \(70% of the limit or more\):\n- Render: outbound bandwidth this month, 80%: Poll less/,
    );
    assert.match(text, /Answered no:\n- The last backup is 8 days old or less \(D-323\)\./);
    assert.match(text, /Not read this week: Render: free instance hours this month; /);
  });

  test('a later week changes against the last record before it; the same day again replaces it', async () => {
    const path = recordsFile();
    await weeklyCheck({ ask: answers(...numbersThen({ 'render-hours': '300' })), path, now });
    const later = new Date('2026-12-27T05:00:00Z');
    const week = await weeklyCheck({
      ask: answers(...numbersThen({ 'render-hours': '412' })),
      path,
      now: later,
    });
    assert.equal(week.before?.day, '2026-12-20');
    assert.equal(week.lines.find((line) => line.item.id === 'render-hours')?.change, 112);
    assert.match(weeklyText(week).join('\n'), /, against 2026-12-20\./);
    assert.match(weeklyText(week).join('\n'), /412 h +750 h +55% +\+112 h/);

    const again = await weeklyCheck({
      ask: answers(...numbersThen({ 'render-hours': '420' })),
      path,
      now: later,
    });
    assert.equal(again.before?.day, '2026-12-20');
    assert.deepEqual(
      readRecords(path).map((record) => [record.day, record.numbers['render-hours']]),
      [
        ['2026-12-20', 300],
        ['2026-12-27', 420],
      ],
    );
  });

  test('a broken records file stops the check before a question, and is left as it is', async () => {
    const path = recordsFile();
    await weeklyCheck({ ask: answers(...numbersThen({})), path, now });
    for (const broken of [
      '{"records": [{"day": "20-12-2026", "numbers": {}, "looks": {}}]}',
      '[]',
      '{"records": [{"day": "2026-12-20", "numbers": {"x": "4"}, "looks": {}}]}',
    ]) {
      writeFileSync(path, broken);
      const ask = answers();
      await assert.rejects(weeklyCheck({ ask, path, now }), /is not a weekly check's records file/);
      assert.equal(ask.asked.length, 0);
      assert.equal(readFileSync(path, 'utf8'), broken);
    }
  });
});
