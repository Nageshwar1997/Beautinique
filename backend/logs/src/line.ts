import { APPS } from '@beautinique/shared-contracts';
import {
  boolean,
  enum as enumOf,
  ipv4,
  ipv6,
  iso,
  number,
  strictObject,
  string,
  union,
  type output,
} from 'zod';

/**
 * A request the gateway answered; one it turned away (SR-105); an app's `/wake`; an outside
 * pinger's `/ping` (D-523 rule 5).
 */
export const LINE_KINDS = ['request', 'rejected', 'wake', 'ping'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

const IP_MESSAGE = 'ip must be an IP address.';

/**
 * One line of the request logs: only the fields of SR-077. Never a raw URL, a query, a body, a
 * header, an email or a token (docs/ARCHITECTURE.md §8 rules 1 and 3). The time is the server's,
 * in UTC (§8 rule 10).
 */
export const requestLineSchema = strictObject(
  {
    kind: enumOf(LINE_KINDS, 'kind must be request, rejected, wake or ping.'),
    at: iso.datetime('at must be a UTC time like 2026-12-01T10:00:00.000Z.'),
    requestId: string('requestId is required.')
      .min(1, 'requestId must not be empty.')
      .max(64, 'requestId must be at most 64 characters.'),
    method: string('method is required.').regex(
      /^[A-Z]{3,7}$/,
      'method must be an HTTP method in capitals.',
    ),
    route: string('route is required.').regex(
      /^\/[^?#\s]{0,199}$/,
      'route must be the template of a path, with no query.',
    ),
    status: number('status must be a number.')
      .int('status must be a whole number.')
      .min(100, 'status must be at least 100.')
      .max(599, 'status must be at most 599.'),
    durationMs: number('durationMs must be a number.')
      .int('durationMs must be a whole number.')
      .min(0, 'durationMs must not be below 0.'),
    ip: union([ipv4(IP_MESSAGE), ipv6(IP_MESSAGE)], IP_MESSAGE),
    app: enumOf(APPS, 'app must be one of the apps.').optional(),
    accountId: string('accountId must be text.')
      .min(1, 'accountId must not be empty.')
      .max(64, 'accountId must be at most 64 characters.')
      .optional(),
    agent: string('agent must be text.').max(80, 'agent must be at most 80 characters.').optional(),
    errorCode: string('errorCode must be text.')
      .regex(/^[A-Z][A-Z0-9_]{0,63}$/, 'errorCode must be an error code.')
      .optional(),
    background: boolean('background must be true or false.').optional(),
  },
  'A request line has only the fields of SR-077.',
);

export type RequestLine = output<typeof requestLineSchema>;
