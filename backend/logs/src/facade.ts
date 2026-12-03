// The one part of the logs service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { array, int, null as nullOf, string, strictObject, type output } from 'zod';

import { requestLineSchema } from './line.ts';

export { LINE_KINDS, requestLineSchema, type LineKind, type RequestLine } from './line.ts';

const daySchema = (name: string) =>
  string(`${name} must be an IST day.`).regex(
    /^\d{4}-\d{2}-\d{2}$/,
    `${name} must be an IST day, YYYY-MM-DD.`,
  );

/** The close of one day of the audit chain (D-486 rule 8): the day, its last hash and its count. */
export const auditAnchorSchema = strictObject(
  {
    day: daySchema('day'),
    hash: string('hash must be text.').regex(/^[0-9a-f]{64}$/, 'hash must be a SHA-256 in hex.'),
    count: int('count must be a whole number.').min(0, 'count must not be below 0.'),
  },
  'An anchor is { day, hash, count }.',
);

export type AuditAnchor = output<typeof auditAnchorSchema>;

/** The days of anchors asked for, from and to (IST). */
export const auditAnchorRangeSchema = strictObject(
  { from: daySchema('from'), to: daySchema('to') },
  'A range is { from, to }.',
);

export type AuditAnchorRange = output<typeof auditAnchorRangeSchema>;

/** The most anchors one call gives: more than 2 years of days (D-194). */
export const ANCHORS_MAX = 1_000;

/**
 * The gateway gives every request's line here (docs/ARCHITECTURE.md §2.2: logs has no events), and
 * audit the close of each day of its chain, and reads them back for its daily check (SR-100 rule 1).
 */
export const logsFacade = defineFacade('logs', {
  append: { input: requestLineSchema, output: nullOf() },
  anchorAuditDay: { input: auditAnchorSchema, output: nullOf() },
  auditAnchors: {
    input: auditAnchorRangeSchema,
    output: array(auditAnchorSchema, 'The anchors are a list.').max(
      ANCHORS_MAX,
      'At most 1,000 anchors.',
    ),
  },
});
