// The audit entry of a change of the areas or the pincodes (D-486 rule 4): an event in logistics'
// outbox, in the transaction of the change, that audit keeps. The role is the grant's that let the
// change in; the browser is cut to its first 512 characters.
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

export interface AuditEntry {
  ask: AreaAsk;
  role: string;
  target: { type: string; id: string };
  scope: { type: 'global' | AreaLevel; id?: string };
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  reason: string | null;
}

const BROWSER_MAX = 512;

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
  const { ask } = entry;
  await outbox.append(db, session, logisticsAuditActions.event, {
    aggregate: { type: entry.target.type, id: entry.target.id, version: 0 },
    actor: { type: 'account', id: ask.actor.accountId },
    correlationId: ask.requestId,
    causationId: ask.requestId,
    data: {
      action: action.id,
      actor: {
        accountId: ask.actor.accountId,
        personId: ask.actor.personId,
        role: entry.role,
        app: ask.actor.app,
        sessionId: ask.actor.sessionId,
      },
      target: entry.target,
      scope: entry.scope,
      changes: auditChanges(action, entry.before, entry.after),
      reason: entry.reason,
      result: 'succeeded',
      ip: ask.ip,
      browser: browserOf(ask),
      requestId: ask.requestId,
    },
  });
}
