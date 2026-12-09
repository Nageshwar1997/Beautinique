import { array, boolean, date, int, number, strictObject, string } from 'zod';
import { describe, expect, it } from 'vitest';

import { decodeJson, decodeText, MAX_ISSUES } from '../src/decode.ts';
import { BIG_INPUT_MS, cpuBudget } from './utils/budget.ts';

const query = strictObject(
  {
    limit: number('limit must be a number.').int('limit must be a whole number.').optional(),
    cursor: string('cursor must be text.').optional(),
    open: boolean('open must be true or false.').optional(),
    since: date('since must be a date.').optional(),
    ids: array(number('ids must be numbers.'), 'ids must be a list.').optional(),
  },
  'The query takes only limit, cursor, open, since, ids.',
);

describe('decodeText: the path and the query come as text (SR-036)', () => {
  it('SR-036: a number, a boolean and a date are read from their text, as the client writes them', () => {
    const decoded = decodeText(query, 'query', {
      limit: '20',
      open: 'true',
      since: '2026-11-26T10:00:00.000Z',
      cursor: '42',
    });

    expect(decoded).toEqual({
      ok: true,
      value: { limit: 20, open: true, since: new Date('2026-11-26T10:00:00.000Z'), cursor: '42' },
    });
  });

  it('SR-036: a field that wants text stays text, even when it looks like a number', () => {
    expect(decodeText(query, 'query', { cursor: '007' })).toEqual({
      ok: true,
      value: { cursor: '007' },
    });
  });

  it('SR-036: a list of one comes as one value, and is read as a list, and its item as a number', () => {
    expect(decodeText(query, 'query', { ids: '7' })).toEqual({ ok: true, value: { ids: [7] } });
    expect(decodeText(query, 'query', { ids: 'x' }).ok).toBe(false);
  });

  it('SR-036: the items of a list are read one by one', () => {
    expect(decodeText(query, 'query', { ids: ['1', '2.5', '-3'] })).toEqual({
      ok: true,
      value: { ids: [1, 2.5, -3] },
    });
  });

  it('SR-036: a value that does not read stays refused, with the message of the schema and the place of the field', () => {
    const decoded = decodeText(query, 'query', {
      limit: 'abc',
      open: 'yes',
      since: 'tomorrow',
      ids: ['1', 'x'],
    });

    expect(decoded).toEqual({
      ok: false,
      issues: [
        { path: 'query.limit', message: 'limit must be a number.' },
        { path: 'query.open', message: 'open must be true or false.' },
        { path: 'query.since', message: 'since must be a date.' },
        { path: 'query.ids.1', message: 'ids must be numbers.' },
      ],
    });
  });

  it('SR-036: a number that reads is still checked by the rest of the schema', () => {
    const decoded = decodeText(query, 'query', { limit: '2.5' });

    expect(decoded).toEqual({
      ok: false,
      issues: [{ path: 'query.limit', message: 'limit must be a whole number.' }],
    });
  });

  it('SR-036: a field that the schema does not name is refused, by the message of the schema', () => {
    expect(decodeText(query, 'query', { limit: '1', sort: 'asc' })).toEqual({
      ok: false,
      issues: [{ path: 'query', message: 'The query takes only limit, cursor, open, since, ids.' }],
    });
    expect(decodeText(query, 'query', { sort: 'asc' }).ok).toBe(false);
  });

  it('SR-036: a date is only as the client writes it (ISO, to the millisecond, in UTC)', () => {
    for (const text of [
      '1',
      '2026',
      '2026-11-26',
      '2026-11-26T10:00:00Z',
      '2026-11-26T10:00:00.000',
      '2026-11-26T15:30:00.000+05:30',
      'March 7, 2026',
      '2026-02-30T00:00:00.000Z',
    ]) {
      expect(decodeText(query, 'query', { since: text }), text).toEqual({
        ok: false,
        issues: [{ path: 'query.since', message: 'since must be a date.' }],
      });
    }
    expect(decodeText(query, 'query', { since: '2026-02-28T23:59:59.999Z' })).toEqual({
      ok: true,
      value: { since: new Date('2026-02-28T23:59:59.999Z') },
    });
  });

  it('SR-036: a number is only digits (not 1e3, not spaces, not hex)', () => {
    for (const text of ['1e3', ' 5', '5 ', '0x10', '', '+5', '1,5', 'Infinity', 'NaN']) {
      expect(decodeText(query, 'query', { limit: text }).ok, text).toBe(false);
    }
  });

  it('CR-22: the value that was refused is never in the answer', () => {
    const decoded = decodeText(query, 'query', { limit: 'secret-value-123' });

    expect(JSON.stringify(decoded)).not.toContain('secret-value-123');
  });
});

describe('decodeJson: the body', () => {
  const body = strictObject(
    { addressId: string('addressId is required.'), quantity: number('quantity must be a number.') },
    'The body takes only addressId, quantity.',
  );

  it('SR-036: a body that fits the schema is its value', () => {
    expect(decodeJson(body, { addressId: 'a1', quantity: 2 })).toEqual({
      ok: true,
      value: { addressId: 'a1', quantity: 2 },
    });
  });

  it('SR-036: an unknown field, a missing field and no body are refused, with the place of the field', () => {
    expect(decodeJson(body, { addressId: 'a1', quantity: 2, role: 'admin' })).toEqual({
      ok: false,
      issues: [{ path: 'body', message: 'The body takes only addressId, quantity.' }],
    });
    expect(decodeJson(body, { addressId: 'a1' })).toEqual({
      ok: false,
      issues: [{ path: 'body.quantity', message: 'quantity must be a number.' }],
    });
    expect(decodeJson(body, undefined)).toEqual({
      ok: false,
      issues: [{ path: 'body', message: 'The body takes only addressId, quantity.' }],
    });
    // A number does not come from a text in a body: JSON has numbers.
    expect(decodeJson(body, { addressId: 'a1', quantity: '2' }).ok).toBe(false);
  });
});

describe('decodeText: the edges (RULES RT-22)', () => {
  const more = strictObject(
    {
      price: number('price must be a number.').optional(),
      page: int('page must be a whole number.').optional(),
      limit: number('limit must be a number.').optional(),
      tags: array(string('A tag must be text.'), 'tags must be a list.').optional(),
      range: strictObject(
        { min: number('range.min must be a number.') },
        'range must be { min }.',
      ).optional(),
    },
    'The query takes only price, page, limit, tags, range.',
  );
  const decoded = (raw: Record<string, unknown>) => decodeText(more, 'query', raw);

  it('SR-036: a number with more than one decimal, and a whole number of z.int(), are read', () => {
    expect(decoded({ price: '12.75', page: '3' })).toEqual({
      ok: true,
      value: { price: 12.75, page: 3 },
    });
  });

  it('SR-036: a repeated key is a list, and a list is never read as one number', () => {
    expect(decoded({ limit: ['5'] })).toEqual({
      ok: false,
      issues: [{ path: 'query.limit', message: 'limit must be a number.' }],
    });
  });

  it('SR-036: only text is made a list of one; an object stays refused as what it is', () => {
    expect(decoded({ tags: { a: 'x' } })).toEqual({
      ok: false,
      issues: [{ path: 'query.tags', message: 'tags must be a list.' }],
    });
  });

  it('SR-036: a field of a nested object is not read from text, and it is refused, not a crash', () => {
    expect(decoded({ range: { min: '5' } })).toEqual({
      ok: false,
      issues: [{ path: 'query.range.min', message: 'range.min must be a number.' }],
    });
  });
});

describe('decodeText: an item that text cannot become (RULES RT-22)', () => {
  it('SR-036: a text refused by a rule of its own (too short) stays as it came, and is refused by that rule', () => {
    const search = strictObject(
      { q: string('q must be text.').min(3, 'q must be 3 letters or more.').optional() },
      'The query takes only q.',
    );

    expect(decodeText(search, 'query', { q: 'ab' })).toEqual({
      ok: false,
      issues: [{ path: 'query.q', message: 'q must be 3 letters or more.' }],
    });
  });

  it('SR-036: an item of a list that asks for an object stays the text it came as, and is refused', () => {
    const lines = strictObject(
      {
        lines: array(
          strictObject({ id: string('id is required.') }, 'A line is { id }.'),
          'lines must be a list.',
        ),
      },
      'The query takes only lines.',
    );
    expect(decodeText(lines, 'query', { lines: 'x' })).toEqual({
      ok: false,
      issues: [{ path: 'query.lines.0', message: 'A line is { id }.' }],
    });
  });
});

// The lists of the big input, each twice the one before, up to 100,000 items. A call is one
// synchronous step that no timeout can stop, so a change that makes it quadratic must fail at a
// size it still ends at: such a change spends 1.3 s at 16,000 items and 15 s at 32,000, where the
// code spends 0.2 s (2026-12-08). The first list is short and each one's answer is checked whole: a
// change that loses the items read before (a copy of the list made again for each item) fails at
// 100 items, before Stryker's count of the steps of a mutant (its hit limit) ends the run as a
// timeout.
const SIZES = [100, 1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 64_000, 100_000];
// Of '1', 'x', '1', 'x' ..., each '1' is read as the number 1: only the items at odd places are left
// wrong, and the answer names the first MAX_ISSUES of them. Made in the test, not while the file is
// loaded (RULES RT-22).
const oddPlaces = () =>
  Array.from({ length: MAX_ISSUES }, (_, place) => `query.ids.${String(2 * place + 1)}`);
// 30 µs of CPU time an item, about 3 times what the code takes, and 300 ms for a call itself.
const budgetFor = (size: number) => cpuBudget(300 + size * 0.03);

// Last, so a change that makes it slow fails a small test first (RULES CR-40).
describe('decodeText: a big input (RULES CR-40)', () => {
  it(
    'SR-007: a long list of bad items is read in one pass, and the answer is short',
    () => {
      const wrong = oddPlaces();
      for (const size of SIZES) {
        const items = Array.from({ length: size }, (_, index) => (index % 2 === 0 ? '1' : 'x'));
        const budget = budgetFor(size);
        const decoded = decodeText(query, 'query', { ids: items });
        budget.check();

        expect(decoded.ok).toBe(false);
        if (!decoded.ok) expect(decoded.issues.map(({ path }) => path)).toEqual(wrong);
      }
    },
    BIG_INPUT_MS,
  );

  it(
    'SR-007: a long list of good items is read in one pass',
    () => {
      for (const size of SIZES) {
        const items = Array.from({ length: size }, () => '7');
        const budget = budgetFor(size);
        const decoded = decodeText(query, 'query', { ids: items });
        budget.check();

        expect(decoded.ok).toBe(true);
      }
    },
    BIG_INPUT_MS,
  );
});
