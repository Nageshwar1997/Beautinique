import type { PermissionName } from '@beautinique/frontend-authz';
import type { BadgeTone } from '@beautinique/frontend-components';
import {
  AUDIT_FRESH_DAYS,
  AUDIT_READ_WINDOW_DAYS,
  LOGS_READ_WINDOW_HOURS,
  auditPermissions,
  logsPermissions,
} from '@beautinique/shared-contracts';

import type { MasterClient } from './client.ts';

// The Audit page's three lists (D-517): which tab reads what, its windows of time and its filters,
// all in the address but the reason, which only the page's memory keeps (SR-100, D-487).

export type AuditView = 'entries' | 'security' | 'requests';
export type FilterKey = 'account' | 'request' | 'action' | 'kind';

export type EntriesPage = Awaited<ReturnType<MasterClient['auditEntries']>>;
export type AuditEntry = EntriesPage['items'][number];
export type SecurityEventsPage = Awaited<ReturnType<MasterClient['securityEvents']>>;
export type SecurityEvent = SecurityEventsPage['items'][number];
export type RequestLogsPage = Awaited<ReturnType<MasterClient['requestLogs']>>;
export type RequestLogItem = RequestLogsPage['items'][number];
export type RequestLogLine = Exclude<RequestLogItem, { kind: 'summary' }>;
export type RequestLogSummary = Extract<RequestLogItem, { kind: 'summary' }>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** A window of time up to now. */
export interface WindowPreset {
  id: string;
  label: string;
  ms: number;
}

/** The window the person sets with the two ends. */
export const CUSTOM_WINDOW = 'custom';

/**
 * The audit's own entries of a read (D-487): their `changes` are the filters the read was given,
 * by name only, not fields that changed.
 */
const READ_ACTIONS: ReadonlySet<string> = new Set([
  'audit.entries.read',
  'audit.securityEvents.read',
  'audit.requestLogs.read',
]);

/** Whether an entry is a read of the audit or the logs, whose `changes` are its filters. */
export const isReadEntry = (entry: Pick<AuditEntry, 'service' | 'action'>): boolean =>
  entry.service === 'audit' && READ_ACTIONS.has(entry.action);

export interface FilterSpec {
  key: FilterKey;
  label: string;
  description: string;
  maxLength: number;
}

export interface ViewSpec {
  id: AuditView;
  label: string;
  /** What the list is called: the table's name and the step-up's action. */
  noun: string;
  permission: PermissionName;
  presets: readonly WindowPreset[];
  defaultPreset: string;
  /** The longest window the route takes. */
  maxMs: number;
  /** The same limit, as the window's error says it. */
  maxText: string;
  filters: readonly FilterSpec[];
}

const ACCOUNT: FilterSpec = {
  key: 'account',
  label: 'Account id',
  description: 'Only what this account did.',
  maxLength: 64,
};

const DAY_PRESETS: readonly WindowPreset[] = Object.freeze([
  { id: '24h', label: 'Last 24 hours', ms: DAY_MS },
  { id: '7d', label: 'Last 7 days', ms: 7 * DAY_MS },
  {
    id: '31d',
    label: `Last ${String(AUDIT_READ_WINDOW_DAYS)} days`,
    ms: AUDIT_READ_WINDOW_DAYS * DAY_MS,
  },
]);

/** In the order of the tabs; each shows only with its permission (D-517 rule 1). */
export const VIEWS: readonly ViewSpec[] = Object.freeze([
  {
    id: 'entries',
    label: 'Entries',
    noun: 'audit entries',
    permission: auditPermissions.entriesRead.name,
    presets: DAY_PRESETS,
    defaultPreset: '24h',
    maxMs: AUDIT_READ_WINDOW_DAYS * DAY_MS,
    maxText: `${String(AUDIT_READ_WINDOW_DAYS)} days`,
    filters: [
      ACCOUNT,
      {
        key: 'request',
        label: 'Request id',
        description: `Only this request, of the last ${String(AUDIT_FRESH_DAYS)} days or of a Custom window.`,
        maxLength: 64,
      },
      {
        key: 'action',
        label: 'Action',
        description: 'Such as identity.allowlist.added, as a row shows it.',
        maxLength: 128,
      },
    ],
  },
  {
    id: 'security',
    label: 'Security events',
    noun: 'security events',
    permission: auditPermissions.securityEventsRead.name,
    presets: DAY_PRESETS,
    defaultPreset: '24h',
    maxMs: AUDIT_READ_WINDOW_DAYS * DAY_MS,
    maxText: `${String(AUDIT_READ_WINDOW_DAYS)} days`,
    filters: [
      {
        key: 'kind',
        label: 'Kind',
        description: 'Such as identity.signIn.failed, as a row shows it.',
        maxLength: 128,
      },
      ACCOUNT,
    ],
  },
  {
    id: 'requests',
    label: 'Request logs',
    noun: 'request logs',
    permission: logsPermissions.requestsRead.name,
    presets: Object.freeze([
      { id: '15m', label: 'Last 15 minutes', ms: 15 * MINUTE_MS },
      { id: '1h', label: 'Last hour', ms: HOUR_MS },
      { id: '6h', label: 'Last 6 hours', ms: 6 * HOUR_MS },
      {
        id: '24h',
        label: `Last ${String(LOGS_READ_WINDOW_HOURS)} hours`,
        ms: LOGS_READ_WINDOW_HOURS * HOUR_MS,
      },
    ]),
    defaultPreset: '1h',
    maxMs: LOGS_READ_WINDOW_HOURS * HOUR_MS,
    maxText: `${String(LOGS_READ_WINDOW_HOURS)} hours`,
    filters: [
      {
        key: 'request',
        label: 'Request id',
        description: 'Only this request, in the window.',
        maxLength: 128,
      },
    ],
  },
]);

/** The page and its nav item: whoever reads audit reads its entries (the owner, the Internal Auditor). */
export const AUDIT_PERMISSION = auditPermissions.entriesRead.name;

/** Every key of the address the page uses. */
export const AUDIT_KEYS = [
  'view',
  'window',
  'from',
  'to',
  'account',
  'request',
  'action',
  'kind',
] as const;
export type AuditKey = (typeof AUDIT_KEYS)[number];

/** The window, as both ends. */
export interface TimeWindow {
  from: string;
  to: string;
}

/** How far past the moment of the read a preset's window ends. */
export const PRESET_AHEAD_MS = 60_000;

/**
 * The window of a preset, read at `now`: it ends a minute past it, so the read's own entry (written
 * on the server a moment later) and its line of the request logs are in it; its length is the
 * preset's, which the routes' limits allow.
 */
export function presetWindow(preset: WindowPreset, now: Date): TimeWindow {
  const to = now.getTime() + PRESET_AHEAD_MS;
  return {
    from: new Date(to - preset.ms).toISOString(),
    to: new Date(to).toISOString(),
  };
}

/** What is wrong with a window the person set, in the words of the field; `null` when it is fine. */
export function windowProblem(
  view: ViewSpec,
  window: { from?: string | undefined; to?: string | undefined },
): string | null {
  if (window.from === undefined || window.to === undefined) return 'Choose both ends.';
  const from = Date.parse(window.from);
  const to = Date.parse(window.to);
  if (Number.isNaN(from) || Number.isNaN(to)) return 'Choose both ends.';
  if (to <= from) return 'The end is after the start.';
  if (to - from > view.maxMs) return `The window is ${view.maxText} or less.`;
  return null;
}

/** The window around an instant, to see what else happened then (D-517 rule 1). */
export function nearby(iso: string, minutes = 30): TimeWindow {
  const at = Date.parse(iso);
  return {
    from: new Date(at - minutes * MINUTE_MS).toISOString(),
    to: new Date(at + minutes * MINUTE_MS).toISOString(),
  };
}

/** The address of one list at a custom window and some filters. */
export function auditSearch(
  view: AuditView,
  window: TimeWindow | null,
  filters: Partial<Record<FilterKey, string>> = {},
): URLSearchParams {
  const search = new URLSearchParams({ view });
  if (window !== null) {
    search.set('window', CUSTOM_WINDOW);
    search.set('from', window.from);
    search.set('to', window.to);
  }
  for (const [key, value] of Object.entries(filters)) {
    if (value !== '') search.set(key, value);
  }
  return search;
}

/** The query of a route without the reason, which the read adds. */
export type ReadQuery = Readonly<Record<string, string>>;

/** The route's query from the window and the filters, read at `now`. */
export function readQuery(
  view: ViewSpec,
  window: TimeWindow | WindowPreset,
  filters: Partial<Record<FilterKey, string>>,
  now: Date,
): ReadQuery {
  const query: Record<string, string> = {};
  const isPreset = 'ms' in window;
  // The entries of a request are looked for in every day still kept as it is, whatever the preset;
  // the days before them, which are in chunks, need a window of their own (D-487).
  if (!isPreset || view.id !== 'entries' || (filters.request ?? '') === '') {
    const { from, to } = isPreset ? presetWindow(window, now) : window;
    query.from = from;
    query.to = to;
  }
  const names: Record<FilterKey, string> = {
    account: 'accountId',
    request: 'requestId',
    action: 'action',
    kind: 'kind',
  };
  for (const filter of view.filters) {
    const value = filters[filter.key]?.trim() ?? '';
    if (value !== '') query[names[filter.key]] = value;
  }
  return query;
}

/** The end of a long id, enough to tell two apart in a list: "…c9d0e1". */
export function shortId(id: string): string {
  return id.length <= 8 ? id : `…${id.slice(-6)}`;
}

/**
 * Who, as a list says it (D-517 rule 5): "You" for the signed-in account, the end of its id
 * otherwise, and `none` without an account.
 */
export function who(accountId: string | null | undefined, self: string, none: string): string {
  if (accountId === null || accountId === undefined) return none;
  return accountId === self ? 'You' : shortId(accountId);
}

/** A request's status in its colour, with the number always in the words (DS-7.3). */
export function statusTone(status: number): BadgeTone {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warning';
  if (status >= 300) return 'info';
  return 'success';
}
