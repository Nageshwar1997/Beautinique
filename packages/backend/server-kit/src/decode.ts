import type { ZodType } from 'zod';

import type { FieldIssue } from './errors.ts';

export type Decoded = { ok: true; value: unknown } | { ok: false; issues: readonly FieldIssue[] };

type Part = 'path' | 'query' | 'body';

const NUMBER_TEXT = /^-?\d+(\.\d+)?$/;

// The value that a schema asked for (`expected`), read from the text it came as: a number, a
// boolean or a date. Anything else stays as it is, and the schema refuses it.
function readText(value: unknown, expected: string): unknown {
  if (typeof value !== 'string') return value;
  switch (expected) {
    // zod's int() asks for a 'number' too.
    case 'number':
      return NUMBER_TEXT.test(value) ? Number(value) : value;
    case 'boolean':
      if (value === 'true') return true;
      return value === 'false' ? false : value;
    case 'date': {
      // Only as the client writes a date (`toISOString`): `new Date` reads `1`, `2026` or
      // `March 7` too, each engine in its own way, and as a time of the server's zone.
      const date = new Date(value);
      return !Number.isNaN(date.getTime()) && date.toISOString() === value ? date : value;
    }
    default:
      return value;
  }
}

// An answer is as long as its first issues, not as long as the request that was refused (SR-007).
export const MAX_ISSUES = 20;

function issuesOf(part: Part, error: { issues: readonly IssueLike[] }): FieldIssue[] {
  return error.issues.slice(0, MAX_ISSUES).map((issue) => ({
    path: [part, ...issue.path.map(String)].join('.'),
    message: issue.message,
  }));
}

interface IssueLike {
  code: string;
  path: readonly PropertyKey[];
  message: string;
  expected?: unknown;
}

/** The input of a JSON body, checked with the schema of the route. */
export function decodeJson(schema: ZodType, body: unknown): Decoded {
  const result = schema.safeParse(body);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, issues: issuesOf('body', result.error) };
}

// What a schema refused, read once more from the text it came as: a value that is text and was
// asked for as a number, a boolean, a date or a list (`ids=7` is a list of one). A list is
// copied once, however many of its items are read, so a long list costs one pass (CR-40). Only
// text is ever read (`readText`), and an issue that asks for nothing that text can become (a
// missing field, a value too small, a field of a nested object) reads as what it was.
function readIssues(
  candidate: Record<string, unknown>,
  issues: readonly IssueLike[],
): Record<string, unknown> {
  // The query is a flat object: a field, or an item of a list in a field.
  const fixed: Record<string, unknown> = { ...candidate };
  const copies = new Map<string, unknown[]>();
  for (const issue of issues) {
    const [key, index] = issue.path as [string, number];
    const expected = String(issue.expected);
    const current = fixed[key];
    if (issue.path.length === 1) {
      fixed[key] =
        expected === 'array' && typeof current === 'string'
          ? [current]
          : readText(current, expected);
    } else if (Array.isArray(current)) {
      let items = copies.get(key);
      if (items === undefined) {
        // From the list as it came: the copy keeps every item read into it, so it is made once.
        items = [...(candidate[key] as unknown[])];
        copies.set(key, items);
        fixed[key] = items;
      }
      items[index] = readText(items[index], expected);
    }
  }
  return fixed;
}

/**
 * The input of the path or the query, checked with the schema of the route. These come as text
 * (`?limit=20`, `/orders/66f0`), and the client writes a number, a boolean, a date or a list the
 * same way (`buildRequest` of the contracts). So a field that the schema refuses because it wants
 * one of those, and that came as text, is read from its text and checked once more. A field that
 * does not read (`limit=abc`) stays refused, with the schema's own message.
 */
export function decodeText(schema: ZodType, part: 'path' | 'query', raw: unknown): Decoded {
  let candidate = raw as Record<string, unknown>;
  let result = schema.safeParse(candidate);
  // A field that is read from its text can make a list of one, whose item is then read from its
  // text: so one more read for the field, and then one for the items, and no other.
  if (!result.success) {
    candidate = readIssues(candidate, result.error.issues);
    result = schema.safeParse(candidate);
  }
  if (!result.success) {
    candidate = readIssues(candidate, result.error.issues);
    result = schema.safeParse(candidate);
  }
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, issues: issuesOf(part, result.error) };
}
