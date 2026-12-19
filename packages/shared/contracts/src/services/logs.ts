// The routes and permission of the logs service (docs/tasks/04-logs/TASK.md, D-493): the apps' own
// errors and CSP reports (SR-099), and the owner's read of the request logs (SR-100, D-402), which
// audit serves, so that the read's entry is written before anything is read.
import {
  array,
  boolean,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  undefined as nothing,
  union,
} from 'zod';

import { APPS } from '../constants/apps.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';

/** Reading the request logs (D-402): the owner's, with the authenticator and a fresh step-up. */
const requestsRead = definePermission({
  name: 'logs.requests.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const logsPermissions = Object.freeze({ requestsRead });

/** The largest body of an app's error (SR-099): a bigger one is a 413. */
export const CLIENT_ERROR_MAX_BYTES = 4 * 1024;
/** The most errors one page load sends (SR-099); the rest are dropped. */
export const CLIENT_ERRORS_PER_PAGE_LOAD = 10;
/** What an app's error is: one the app caught, or a CSP violation report. */
export const CLIENT_ERROR_KINDS = ['error', 'csp'] as const;

/** The template of a route: a path with no query and no fragment, ids as `:name` (SR-099). */
const ROUTE_TEMPLATE = /^\/[^?#\s]{0,199}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/**
 * An error of an app, or a CSP report, as the app sends it (SR-099): already cleaned by the app (the
 * route's template only, a short message, emails, phones and codes masked), and cleaned again by
 * logs. Nothing else is taken.
 */
export const clientErrorBody = {
  kind: enumOf(CLIENT_ERROR_KINDS, 'kind is error or csp.'),
  pageLoadId: string('pageLoadId is required.').regex(
    /^[A-Za-z0-9_-]{8,64}$/,
    'pageLoadId is 8 to 64 letters, digits, _ and -.',
  ),
  route: string('route is required.').regex(
    ROUTE_TEMPLATE,
    'route is the template of the path, with no query.',
  ),
  type: string('type is required.')
    .min(1, 'type must not be empty.')
    .max(64, 'type is 64 characters or less.'),
  message: string('message is required.').max(300, 'message is 300 characters or less.'),
  stack: string('stack is text.').max(2000, 'stack is 2000 characters or less.').optional(),
  appVersion: string('appVersion is required.').regex(VERSION, 'appVersion is MAJOR.MINOR.PATCH.'),
  deviceAt: iso.datetime('deviceAt is an ISO date and time in UTC.'),
};

/** The most lines of one page of the request logs (D-493). */
export const LOGS_PAGE_SIZE = 100;
/** The longest window of time one read of the request logs may ask for (D-493). */
export const LOGS_READ_WINDOW_HOURS = 24;
/** A page's cursor: the chunk's start (UTC milliseconds), its id, and the line it goes on before. */
export const LOGS_CURSOR = /^\d{1,15}\.[a-f0-9]{24}\.\d{1,5}$/;

/** One request's line (SR-077), as it is read. */
export const requestLogLineSchema = strictObject({
  kind: enumOf(['request', 'rejected', 'wake', 'ping']),
  at: iso.datetime(),
  requestId: string(),
  method: string(),
  route: string(),
  status: int(),
  durationMs: int(),
  ip: string(),
  app: enumOf(APPS).optional(),
  accountId: string().max(64).optional(),
  agent: string().max(80).optional(),
  errorCode: string().max(64).optional(),
  background: boolean().optional(),
});

/** In place of the lines of one network over SR-105's limit in a minute: how many, and when. */
export const requestLogSummarySchema = strictObject({
  kind: literal('summary'),
  of: enumOf(['rejected', 'wake', 'ping']),
  network: string(),
  route: string(),
  count: int().min(1),
  firstAt: iso.datetime(),
  lastAt: iso.datetime(),
});

/** A page of the request logs, the newest first; `next` is the cursor of the page after it. */
export const requestLogsPageSchema = strictObject({
  items: array(union([requestLogLineSchema, requestLogSummarySchema])).max(LOGS_PAGE_SIZE),
  next: string().nullable(),
});

/** Every route the logs service serves: the apps' errors (SR-099). */
export const logsRoutes = Object.freeze({
  clientErrors: defineRoute({
    id: 'logs.client_errors.create',
    method: 'POST',
    path: '/api/v1/logs/client-errors',
    summary:
      'An error of the app, or a CSP report: cleaned, 4 KB at most, 10 from one page load at most.',
    apps: [...APPS] as [(typeof APPS)[number], ...(typeof APPS)[number][]],
    permission: 'public',
    rateLimit: 'client-error',
    body: clientErrorBody,
    bodyLimitBytes: CLIENT_ERROR_MAX_BYTES,
    response: nothing(),
    status: 204,
  }),
});

/** The routes of logs as one list, for the route manifest and the OpenAPI document. */
export const LOGS_ROUTES = Object.freeze(Object.values(logsRoutes));
