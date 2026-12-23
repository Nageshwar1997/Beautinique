// The audit entry of a change of the areas or the pincodes (D-486 rule 4): an event in logistics'
// outbox, in the transaction of the change, that audit keeps. The role is the grant's that let the
// change in; the browser is cut to its first 512 characters. A change the system makes by itself
// (an area that closes, D-541 rule 5) has no person: it names the timer that made it.
import type { Outbox } from '@beautinique/backend-events';
import type { Actor } from '@beautinique/backend-server-kit';
import { auditChanges, logisticsAuditActions, type AreaLevel } from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';

/** What a change's request knows of who asks, for its audit entry. */
export interface AreaAsk {
  actor: Actor;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/** An audited action of logistics: the contract has it, or the service does not start. */
export function auditAction(id: string) {
  const action = logisticsAuditActions.actions.get(id);
  if (action === undefined) throw new Error(`The audited action ${id} is missing.`);
  return action;
}

export type AuditActionOf = ReturnType<typeof auditAction>;

interface AuditEntryBase {
  target: { type: string; id: string };
  scope: { type: 'global' | AreaLevel; id?: string };
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  reason: string | null;
}

/** A person's change, or the system's own, with what made it: `timer-<id>`. */
export type AuditEntry = AuditEntryBase &
  ({ ask: AreaAsk; role: string } | { ask: null; cause: string });

const BROWSER_MAX = 512;

/** Logistics itself, as the actor of the events its timers write. */
export const SYSTEM_ACTOR = { type: 'system', id: 'logistics' } as const;

const browserOf = (ask: AreaAsk) =>
  ask.userAgent === null || ask.userAgent === '' ? null : ask.userAgent.slice(0, BROWSER_MAX);

/** Appends a change's audit entry to the outbox, in its transaction. */
export async function appendAudit(
  outbox: Outbox,
  db: Db,
  session: ClientSession,
  action: AuditActionOf,
  entry: AuditEntry,
): Promise<void> {
  const what = {
    action: action.id,
    target: entry.target,
    scope: entry.scope,
    changes: auditChanges(action, entry.before, entry.after),
    reason: entry.reason,
    result: 'succeeded' as const,
  };
  const aggregate = { type: entry.target.type, id: entry.target.id, version: 0 };
  if (entry.ask === null) {
    await outbox.append(db, session, logisticsAuditActions.event, {
      aggregate,
      actor: SYSTEM_ACTOR,
      correlationId: entry.cause,
      causationId: entry.cause,
      data: { ...what, actor: null, ip: null, browser: null, requestId: null },
    });
    return;
  }
  const { ask } = entry;
  await outbox.append(db, session, logisticsAuditActions.event, {
    aggregate,
    actor: { type: 'account', id: ask.actor.accountId },
    correlationId: ask.requestId,
    causationId: ask.requestId,
    data: {
      ...what,
      actor: {
        accountId: ask.actor.accountId,
        personId: ask.actor.personId,
        role: entry.role,
        app: ask.actor.app,
        sessionId: ask.actor.sessionId,
      },
      ip: ask.ip,
      browser: browserOf(ask),
      requestId: ask.requestId,
    },
  });
}
