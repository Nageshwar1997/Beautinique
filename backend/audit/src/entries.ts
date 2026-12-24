import { createHash } from 'node:crypto';

import type {
  AuditActor,
  AuditChange,
  AuditResult,
  ScopeType,
  Service,
} from '@beautinique/shared-contracts';
import { BSON } from 'mongodb';

import type { ActionRecordInput, DeniedCallInput } from './facade.ts';

/** Who did it, as an entry keeps it: the role is `null` for a call that no grant allowed. */
export type EntryActor = Omit<AuditActor, 'role'> & { role: string | null };

/** One audit entry (docs/tasks/05-audit/TASK.md §3 rule 1, AC-AUDIT-6, D-486 rules 3 and 6). */
export interface AuditEntry {
  /** The event it came from; `null` for a denied call. */
  eventId: string | null;
  service: Service;
  /** The audited action (`<service>.<thing>.<pastTense>`), or the route of a denied call. */
  action: string;
  /** The permission a denied call needed; `null` otherwise. */
  permission: string | null;
  actor: EntryActor | null;
  target: { type: string; id: string } | null;
  scope: { type: ScopeType; id?: string } | null;
  changes: AuditChange[];
  reason: string | null;
  result: AuditResult;
  ip: string | null;
  browser: string | null;
  requestId: string | null;
  /** When it happened, by the service that did it. */
  occurredAt: Date;
  /** When audit wrote it, by audit's own clock: the day of the chain (D-486 rule 6). */
  recordedAt: Date;
}

export interface StoredEntry extends AuditEntry {
  /** SHA-256 of the entry's canonical JSON, in hex: what the day's chain is made of. */
  contentHash: string;
}

/**
 * One JSON text for a value: the keys of every object in order, a date as its UTC text, and a
 * field that is not there (undefined) left out, as the database keeps it.
 */
export function canonicalOf(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([left], [right]) => (left < right ? -1 : 1)))
      : inner,
  );
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The hash of an entry's content (SR-076): the same entry always gives the same hash. */
export function contentHashOf(entry: AuditEntry): string {
  return sha256(canonicalOf(entry));
}

/**
 * The entry with its hash, as it is written: both of what the database gives back. Its UTF-8 has no
 * half of a surrogate pair (an emoji cut in two) and keeps U+FFFD for one, so the hash of the text as
 * it came would never match what is stored.
 */
export function withHash(entry: AuditEntry): StoredEntry {
  const kept = BSON.deserialize(BSON.serialize(entry, { ignoreUndefined: true })) as AuditEntry;
  return { ...kept, contentHash: contentHashOf(kept) };
}

/** What the database keeps for half of a surrogate pair, and the first and the last of the halves. */
const MARK = '\ufffd';
const FIRST_HALF = 0xd800;
const LAST_HALF = 0xdfff;

/**
 * Whether an entry's content gives its hash. Older entries were hashed with the half that the
 * database keeps as U+FFFD, so for one that does not match, the half that gives the hash again is
 * looked for in the place of its marks. Only the text that was hashed can give a SHA-256: a changed
 * entry is still found, whatever its marks. All its marks are taken as one half, so an entry costs
 * 2,048 hashes at most, however many marks it has; past that (two different halves in one entry, or
 * a half beside a U+FFFD that came as one) it counts as an entry that does not match.
 */
export function givesHash(entry: AuditEntry, contentHash: string): boolean {
  const text = canonicalOf(entry);
  if (sha256(text) === contentHash) return true;
  if (!text.includes(MARK)) return false;
  for (let half = FIRST_HALF; half <= LAST_HALF; half += 1) {
    // As JSON writes a half: its escape, in small letters.
    if (sha256(text.replaceAll(MARK, `\\u${half.toString(16)}`)) === contentHash) return true;
  }
  return false;
}

/** The entry of a denied call: its route is the action, and nothing changed. */
export function entryOfDenied(call: DeniedCallInput, recordedAt: Date): AuditEntry {
  return {
    eventId: null,
    service: call.routeId.slice(0, call.routeId.indexOf('.')) as Service,
    action: call.routeId,
    permission: call.permission,
    actor: { ...call.actor, role: null },
    target: null,
    scope: null,
    changes: [],
    reason: null,
    result: 'denied',
    ip: call.ip,
    browser: call.browser,
    requestId: call.requestId,
    occurredAt: new Date(call.at),
    recordedAt,
  };
}

/** The entry of the gateway's own work on the ops page (D-508): it has no event, like a denied call. */
export function entryOfAction(record: ActionRecordInput, recordedAt: Date): AuditEntry {
  return {
    eventId: null,
    service: 'gateway',
    action: record.action,
    permission: null,
    actor: record.actor,
    target: record.target,
    scope:
      record.scope.id === undefined
        ? { type: record.scope.type }
        : { type: record.scope.type, id: record.scope.id },
    changes: record.changes,
    reason: null,
    result: 'succeeded',
    ip: record.ip,
    browser: record.browser,
    requestId: record.requestId,
    occurredAt: new Date(record.at),
    recordedAt,
  };
}

/** What audit reads of a `<service>.audit.recorded` event, once its contract has checked it. */
export interface RecordedEvent {
  eventId: string;
  producer: Service;
  occurredAt: string;
  actor: { type: 'account' | 'system'; id: string };
  data: {
    action: string;
    actor: AuditActor | null;
    target: { type: string; id: string };
    scope: { type: ScopeType; id?: string | undefined } | null;
    changes: AuditChange[];
    reason: string | null;
    result: AuditResult;
    ip: string | null;
    browser: string | null;
    requestId: string | null;
  };
}

/**
 * The entry of an audited action (D-486 rule 3). The event's own actor and the entry's must be one:
 * an account's event names that account, and a job of the system has no actor in its data. A
 * person's own step with no session yet (a setup, or a reset by its codes, D-491) names the account
 * in its envelope and no actor in its data, and only on that same account (D-510).
 */
export function entryOfEvent(event: RecordedEvent, recordedAt: Date): AuditEntry {
  const { data } = event;
  const same =
    event.actor.type === 'system'
      ? data.actor === null
      : data.actor === null
        ? data.target.type === 'account' && data.target.id === event.actor.id
        : data.actor.accountId === event.actor.id;
  if (!same) {
    throw new Error(
      `The event ${event.eventId} names one actor in its envelope and another in its audit data.`,
    );
  }
  const scope =
    data.scope === null
      ? null
      : data.scope.id === undefined
        ? { type: data.scope.type }
        : { type: data.scope.type, id: data.scope.id };
  return {
    eventId: event.eventId,
    service: event.producer,
    action: data.action,
    permission: null,
    actor: data.actor,
    target: data.target,
    scope,
    changes: data.changes,
    reason: data.reason,
    result: data.result,
    ip: data.ip,
    browser: data.browser,
    requestId: data.requestId,
    occurredAt: new Date(event.occurredAt),
    recordedAt,
  };
}
