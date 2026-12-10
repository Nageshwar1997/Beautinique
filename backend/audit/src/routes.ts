// The routes of audit (D-486 rule 9, D-487): the owner reads the entries and the security events in
// the Master app, with why, in a window of time; every read is an entry of its own in the chain.
import {
  validationFailed,
  type Actor,
  type FieldIssue,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { RequestLinesQuery } from '@beautinique/service-logs/facade';
import {
  AUDIT_READ_WINDOW_DAYS,
  auditRoutes,
  LOGS_READ_WINDOW_HOURS,
  type requestLogsPageSchema,
} from '@beautinique/shared-contracts';
import type { input } from 'zod';

import { DAY_MS } from './days.ts';
import type { AuditEntry } from './entries.ts';
import { cursorOf, type Reader, type Window } from './read.ts';

/** A browser as audit keeps it: at most this many characters (its facade's limit). */
const BROWSER_MAX = 512;

/** The read's own action: what it read, and the filters it gave by name. */
export type ReadAction =
  'audit.entries.read' | 'audit.securityEvents.read' | 'audit.requestLogs.read';

/** A page of the request logs, as logs gives it. */
export type RequestLogsPage = input<typeof requestLogsPageSchema>;

const HOUR_MS = 3_600_000;

export interface AuditRoutesOptions {
  kit: ServerKit;
  reader: Reader;
  clock: Clock;
  /** Writes the read's entry; a failure is a 503, and then nothing is read (SR-100 rule 4). */
  writeEntry: (entry: AuditEntry) => Promise<void>;
  /** Reads the request logs: logs' `requestLines`, after the read's own entry (D-402, D-493). */
  requestLines: (query: RequestLinesQuery, requestId: string) => Promise<RequestLogsPage>;
}

interface ReadQuery {
  reason: string;
  from?: string | undefined;
  to?: string | undefined;
  cursor?: string | undefined;
}

// The window of the query: from and to together, before each other, 31 days at most. With
// `orRequest` it may be left out for a request id.
function windowOf(query: ReadQuery, orRequest: boolean): Window | undefined {
  const issue = (path: string, message: string): never => {
    throw validationFailed([{ path: `query.${path}`, message } satisfies FieldIssue]);
  };
  if (query.from === undefined && query.to === undefined) {
    if (orRequest) return undefined;
    return issue('from', 'from and to are required.');
  }
  if (query.from === undefined) return issue('from', 'from and to go together.');
  if (query.to === undefined) return issue('to', 'from and to go together.');
  const from = new Date(query.from);
  const to = new Date(query.to);
  if (to <= from) return issue('to', 'to is after from.');
  if (to.getTime() - from.getTime() > AUDIT_READ_WINDOW_DAYS * DAY_MS) {
    return issue('to', `The window is ${String(AUDIT_READ_WINDOW_DAYS)} days or less.`);
  }
  return { from, to };
}

/** The filters that were given, by name only: their values are not kept (D-487). */
const givenFilters = (query: Readonly<Record<string, unknown>>): string[] =>
  Object.keys(query)
    .filter((name) => name !== 'reason' && query[name] !== undefined)
    .sort();

export function auditRegistrations({
  kit,
  reader,
  clock,
  writeEntry,
  requestLines,
}: AuditRoutesOptions): Registration[] {
  const readEntry = async (
    action: ReadAction,
    context: {
      actor: Actor | undefined;
      grants: readonly { role: string }[];
      requestId: string;
      ip: string | null;
      userAgent: string | null;
      query: ReadQuery & Readonly<Record<string, unknown>>;
    },
  ): Promise<void> => {
    // A route that is not public always has an actor: the kit turns away a call without one.
    const actor = context.actor as Actor;
    const now = clock.now();
    await writeEntry({
      eventId: null,
      service: 'audit',
      action,
      permission: null,
      actor: {
        accountId: actor.accountId,
        personId: actor.personId,
        role: context.grants[0]?.role ?? null,
        app: actor.app,
        sessionId: actor.sessionId,
      },
      target: null,
      scope: { type: 'global' },
      changes: givenFilters(context.query).map((field) => ({ field, shown: false })),
      reason: context.query.reason,
      result: 'succeeded',
      ip: context.ip === '' ? null : context.ip,
      browser:
        context.userAgent === null || context.userAgent === ''
          ? null
          : context.userAgent.slice(0, BROWSER_MAX),
      requestId: context.requestId,
      occurredAt: now,
      recordedAt: now,
    });
  };

  return [
    kit.route(auditRoutes.entries, async (context) => {
      const { query } = context;
      const window = windowOf(query, query.requestId !== undefined);
      await readEntry('audit.entries.read', context);
      return reader.entries(
        {
          requestId: query.requestId,
          accountId: query.accountId,
          action: query.action,
          targetType: query.targetType,
          targetId: query.targetId,
        },
        window,
        query.cursor === undefined ? undefined : cursorOf(query.cursor),
      );
    }),
    kit.route(auditRoutes.securityEvents, async (context) => {
      const { query } = context;
      const window = windowOf(query, false) as Window;
      await readEntry('audit.securityEvents.read', context);
      return reader.securityEvents(
        { kind: query.kind, accountId: query.accountId },
        window,
        query.cursor === undefined ? undefined : cursorOf(query.cursor),
      );
    }),
    kit.route(auditRoutes.requestLogs, async (context) => {
      const { query } = context;
      const from = new Date(query.from);
      const to = new Date(query.to);
      const issue = (message: string): never => {
        throw validationFailed([{ path: 'query.to', message } satisfies FieldIssue]);
      };
      if (to <= from) issue('to is after from.');
      if (to.getTime() - from.getTime() > LOGS_READ_WINDOW_HOURS * HOUR_MS) {
        issue(`The window is ${String(LOGS_READ_WINDOW_HOURS)} hours or less.`);
      }
      await readEntry('audit.requestLogs.read', context);
      return requestLines(
        {
          from: query.from,
          to: query.to,
          ...(query.requestId === undefined ? {} : { requestId: query.requestId }),
          ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        },
        context.requestId,
      );
    }),
  ];
}
