// The one part of the logs service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import {
  BACKUP_NOTE_MAX,
  gatewayRoutes,
  LOGS_CURSOR,
  opsRecordsSchema,
  requestLogsPageSchema,
} from '@beautinique/shared-contracts';
import {
  array,
  enum as enumOf,
  int,
  iso,
  null as nullOf,
  string,
  strictObject,
  type output,
} from 'zod';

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

/** The most error records of one call: a window's tally (D-493). */
export const ERROR_RECORDS_MAX = 250;

const utc = (name: string) => iso.datetime(`${name} must be a UTC time.`);
const shortText = (name: string, max: number) =>
  string(`${name} must be text.`).max(max, `${name} must be at most ${String(max)} characters.`);

/**
 * One fingerprint's errors of a window (§3.2, D-493): the count, the first and last time, and one
 * sample, already cleaned (SR-098). `where` is the service or the app.
 */
export const errorRecordSchema = strictObject(
  {
    fingerprint: string('fingerprint is required.').regex(
      /^([0-9a-f]{16}|overflow)$/,
      'fingerprint must be 16 hex characters, or overflow.',
    ),
    source: enumOf(['server', 'app'], 'source must be server or app.'),
    where: string('where is required.').regex(/^[a-z][a-z-]{1,31}$/, 'where must be a name.'),
    type: shortText('type', 64),
    code: shortText('code', 64).optional(),
    message: shortText('message', 300),
    stack: shortText('stack', 2_000).optional(),
    route: shortText('route', 200).optional(),
    appVersion: shortText('appVersion', 16).optional(),
    count: int('count must be a whole number.').min(1, 'count must be at least 1.'),
    firstAt: utc('firstAt'),
    lastAt: utc('lastAt'),
  },
  'An error record has only the fields of D-493.',
);

export type ErrorRecord = output<typeof errorRecordSchema>;

/** A window of the request logs, of one request or all, and where the page goes on from. */
export const requestLinesQuerySchema = strictObject(
  {
    from: utc('from'),
    to: utc('to'),
    requestId: shortText('requestId', 128).optional(),
    cursor: string('cursor must be text.')
      .regex(LOGS_CURSOR, 'cursor must be a page’s next.')
      .optional(),
  },
  'A query is { from, to, requestId, cursor }.',
);

export type RequestLinesQuery = output<typeof requestLinesQuerySchema>;

/** A wake's record (D-508): its process's start, or the end of its first pass. */
export const wakeRecordSchema = strictObject(
  {
    wakeId: string('wakeId is required.').regex(
      /^[0-9a-f]{24}$/,
      'wakeId must be 24 hex characters.',
    ),
    kind: enumOf(['booted', 'swept'], 'kind must be booted or swept.'),
    at: utc('at'),
    version: shortText('version', 40),
  },
  'A wake is { wakeId, kind, at, version }.',
);

export type WakeRecord = output<typeof wakeRecordSchema>;

/** A backup's day as the owner wrote it (D-508): the route's own body. */
export const backupRecordSchema = strictObject(
  {
    day: gatewayRoutes.recordBackup.body.shape.day,
    note: shortText('note', BACKUP_NOTE_MAX),
  },
  'A backup is { day, note }.',
);

/**
 * The gateway gives every request's line here (docs/ARCHITECTURE.md §2.2: logs has no events), and
 * every process its errors by fingerprint (D-493). Audit gives the close of each day of its chain,
 * reads them back for its daily check (SR-100 rule 1), and reads the request logs for the owner,
 * after its own entry of the read (D-402, D-493). The gateway keeps the server's wakes and the
 * backup's day here, and reads them for the ops page (D-508).
 */
export const logsFacade = defineFacade('logs', {
  append: { input: requestLineSchema, output: nullOf() },
  recordErrors: {
    input: strictObject(
      {
        errors: array(errorRecordSchema, 'errors is a list.').max(
          ERROR_RECORDS_MAX,
          'At most 250 error records.',
        ),
      },
      'A call is { errors }.',
    ),
    output: nullOf(),
  },
  requestLines: { input: requestLinesQuerySchema, output: requestLogsPageSchema },
  anchorAuditDay: { input: auditAnchorSchema, output: nullOf() },
  recordWake: { input: wakeRecordSchema, output: nullOf() },
  recordBackup: { input: backupRecordSchema, output: nullOf() },
  opsRecords: { input: strictObject({}, 'opsRecords takes nothing.'), output: opsRecordsSchema },
  auditAnchors: {
    input: auditAnchorRangeSchema,
    output: array(auditAnchorSchema, 'The anchors are a list.').max(
      ANCHORS_MAX,
      'At most 1,000 anchors.',
    ),
  },
});
