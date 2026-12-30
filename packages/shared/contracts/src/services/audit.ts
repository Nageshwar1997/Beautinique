// The audit service's side of the contracts (docs/tasks/05-audit/TASK.md, D-486, D-487): the services
// whose actions audit keeps, and the two routes that read audit. Each service gives its list with
// `defineAuditActions` in its own contract file and joins it here; audit takes in the
// `<service>.audit.recorded` event of each one.
import { array, boolean, enum as enumOf, int, iso, strictObject, string } from 'zod';

import { AUDIT_RESULTS, auditChangeSchema, type AuditActions } from '../audit.ts';
import { APPS } from '../constants/apps.ts';
import { SCOPE_TYPES } from '../constants/scope-types.ts';
import type { Service } from '../constants/services.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';
import { catalogAuditActions } from './catalog-access.ts';
import { identityAuditActions } from './identity.ts';
import { logisticsAuditActions } from './logistics.ts';
import {
  LOGS_CURSOR,
  LOGS_READ_WINDOW_HOURS,
  logsPermissions,
  requestLogsPageSchema,
} from './logs.ts';
import { mediaAuditActions } from './media.ts';
import { notifyAuditActions } from './notify.ts';

/**
 * The services that write `<service>.audit.recorded`, one list each: catalog (D-552), identity,
 * logistics (D-528), media (D-521) and notify (D-522).
 */
export const AUDIT_PRODUCERS: readonly AuditActions<Service>[] = Object.freeze([
  catalogAuditActions,
  identityAuditActions,
  logisticsAuditActions,
  mediaAuditActions,
  notifyAuditActions,
]);

/** Reading the audit entries (D-486 rule 9): the owner's, with the authenticator and a fresh step-up. */
const entriesRead = definePermission({
  name: 'audit.entries.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Reading the security events (SR-100 rule 2), as the entries. */
const securityEventsRead = definePermission({
  name: 'audit.security_events.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const auditPermissions = Object.freeze({ entriesRead, securityEventsRead });

/** The most items of one page (D-487). */
export const AUDIT_PAGE_SIZE = 50;
/** The longest window of time one read may ask for (D-487). */
export const AUDIT_READ_WINDOW_DAYS = 31;
/**
 * How many days an entry is kept as it is; after them only its day's chunk has it (D-487). A read
 * by a request id with no window searches these days alone: an older one needs its window.
 */
export const AUDIT_FRESH_DAYS = 45;
/** Why it is read: 10 to 500 characters, kept in the read's own entry (D-487). */
export const AUDIT_REASON_MIN = 10;
export const AUDIT_REASON_MAX = 500;

/** A page's cursor: the last item's `recordedAt` (UTC milliseconds) and its id. */
export const AUDIT_CURSOR = /^\d{1,15}\.[a-f0-9]{24}$/;

const isoTime = (key: string) => iso.datetime(`${key} is an ISO date and time in UTC.`);
const text = (key: string, max: number) =>
  string(`${key} is text.`)
    .min(1, `${key} must not be empty.`)
    .max(max, `${key} is ${String(max)} characters or less.`);

/** What every read gives: why, and the window of time (or, for the entries, a request id). */
const readQuery = {
  reason: string('reason is required.')
    .trim()
    .min(AUDIT_REASON_MIN, `reason is ${String(AUDIT_REASON_MIN)} characters or more.`)
    .max(AUDIT_REASON_MAX, `reason is ${String(AUDIT_REASON_MAX)} characters or less.`),
  from: isoTime('from').optional(),
  to: isoTime('to').optional(),
  accountId: text('accountId', 64).optional(),
  cursor: string('cursor is text.')
    .regex(AUDIT_CURSOR, 'cursor is the next of the page before.')
    .optional(),
};

/** One audit entry, as it is read: its id, its content and its hash (AC-AUDIT-6). */
export const auditEntryItemSchema = strictObject({
  id: string(),
  service: string(),
  action: string(),
  permission: string().nullable(),
  actor: strictObject({
    accountId: string(),
    personId: string(),
    role: string().nullable(),
    app: enumOf(APPS),
    sessionId: string(),
  }).nullable(),
  target: strictObject({ type: string(), id: string() }).nullable(),
  scope: strictObject({ type: enumOf(SCOPE_TYPES), id: string().optional() }).nullable(),
  changes: array(auditChangeSchema),
  reason: string().nullable(),
  result: enumOf(AUDIT_RESULTS),
  ip: string().nullable(),
  browser: string().nullable(),
  requestId: string().nullable(),
  occurredAt: isoTime('occurredAt'),
  recordedAt: isoTime('recordedAt'),
  contentHash: string(),
});

/** One security event, or one minute's count of a kind from one network and account. */
export const securityEventItemSchema = strictObject({
  id: string(),
  kind: string(),
  counted: boolean(),
  count: int().min(1),
  accountId: string().nullable(),
  personId: string().nullable(),
  app: enumOf(APPS).nullable(),
  sessionId: string().nullable(),
  ip: string().nullable(),
  browser: string().nullable(),
  requestId: string().nullable(),
  firstAt: isoTime('firstAt'),
  lastAt: isoTime('lastAt'),
  recordedAt: isoTime('recordedAt'),
});

/**
 * A page, the newest first; `next` is the cursor of the page after it. `lostDays` are the window's
 * days, the newest first, of which the pages do not show all: the TTL took their entries before their
 * chunk was made (`audit.chunk.behind` said so 8 days before), which every page says, or their chunk
 * is broken (`audit.chain.broken`), which only a page that reaches the day says. So a list's lost
 * days are those of all its pages.
 */
export const auditEntriesPageSchema = strictObject({
  items: array(auditEntryItemSchema).max(AUDIT_PAGE_SIZE),
  next: string().nullable(),
  lostDays: array(iso.date('A lost day is a date like 2026-12-01.')).max(
    AUDIT_READ_WINDOW_DAYS + 1,
  ),
});
export const securityEventsPageSchema = strictObject({
  items: array(securityEventItemSchema).max(AUDIT_PAGE_SIZE),
  next: string().nullable(),
});

/** Every route of audit (D-486 rule 9, D-487): the Master app only. */
export const auditRoutes = Object.freeze({
  entries: defineRoute({
    id: 'audit.entries.list',
    method: 'GET',
    path: '/api/v1/audit/entries',
    summary:
      'A page of audit entries, the newest first: in a window of time (31 days at most) or of one request, with why they are read.',
    apps: ['master'],
    permission: entriesRead,
    rateLimit: 'read',
    query: {
      ...readQuery,
      requestId: text('requestId', 64).optional(),
      action: text('action', 128).optional(),
      targetType: text('targetType', 64).optional(),
      targetId: text('targetId', 64).optional(),
    },
    response: auditEntriesPageSchema,
  }),
  securityEvents: defineRoute({
    id: 'audit.security_events.list',
    method: 'GET',
    path: '/api/v1/audit/security-events',
    summary:
      'A page of security events, the newest first: in a window of time (31 days at most), with why they are read.',
    apps: ['master'],
    permission: securityEventsRead,
    rateLimit: 'read',
    query: { ...readQuery, kind: text('kind', 128).optional() },
    response: securityEventsPageSchema,
  }),
  /**
   * The request logs (D-402, D-493): audit serves them, so that the read's own entry is written
   * first and the sync calls stay one way (audit calls logs, docs/ARCHITECTURE.md §2.4 rule 9).
   */
  requestLogs: defineRoute({
    id: 'audit.request_logs.list',
    method: 'GET',
    path: '/api/v1/audit/request-logs',
    summary: `A page of the request logs, the newest first: in a window of time (${String(LOGS_READ_WINDOW_HOURS)} hours at most), of one request or all, with why they are read.`,
    apps: ['master'],
    permission: logsPermissions.requestsRead,
    rateLimit: 'read',
    query: {
      reason: readQuery.reason,
      from: isoTime('from'),
      to: isoTime('to'),
      requestId: text('requestId', 128).optional(),
      cursor: string('cursor is text.')
        .regex(LOGS_CURSOR, 'cursor is the next of the page before.')
        .optional(),
    },
    response: requestLogsPageSchema,
  }),
});

/** The routes of audit as one list, for the route manifest and the OpenAPI document. */
export const AUDIT_ROUTES = Object.freeze(Object.values(auditRoutes));
