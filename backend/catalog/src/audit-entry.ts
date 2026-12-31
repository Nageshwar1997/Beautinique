// The audit entry of a change of an application or a seller, and of a document opened (D-486 rule 4): an event in catalog's outbox, in the
// transaction of the change, that audit keeps. The role and the scope are the grant's that let the
// change in; the browser is cut to its first 512 characters.
import type { Outbox } from '@beautinique/backend-events';
import type { Actor, Grant } from '@beautinique/backend-server-kit';
import { auditChanges, catalogAuditActions } from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';

/** What a call knows of who asks. */
export interface Ask {
  actor: Actor;
  /** The grant that let it in. */
  grant: Grant;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/** An audited action of catalog: the contract has it, or the service does not start. */
export function auditAction(id: string) {
  const action = catalogAuditActions.actions.get(id);
  if (action === undefined) throw new Error(`The audited action ${id} is missing.`);
  return action;
}
export type AuditActionOf = ReturnType<typeof auditAction>;

const BROWSER_MAX = 512;

export interface AuditEntry {
  ask: Ask;
  /** What was changed or opened: an application, or an approved seller. */
  target: { type: 'seller_application' | 'seller'; id: string };
  before: Readonly<Record<string, unknown>>;
  after: Readonly<Record<string, unknown>>;
}

export const applicationTarget = (id: string) => ({ type: 'seller_application' as const, id });
export const sellerTarget = (id: string) => ({ type: 'seller' as const, id });

/** An entry of a change that nobody asked for: catalog made it by itself. */
export interface SystemAuditEntry extends Omit<AuditEntry, 'ask'> {
  /** The request, or the run, that it comes from. */
  requestId: string;
}

/** Appends the audit entry of such a change to the outbox, in its transaction. */
export async function appendSystemAudit(
  outbox: Outbox,
  db: Db,
  session: ClientSession,
  action: AuditActionOf,
  { requestId, target, before, after }: SystemAuditEntry,
): Promise<void> {
  await outbox.append(db, session, catalogAuditActions.event, {
    aggregate: { ...target, version: 0 },
    actor: { type: 'system', id: 'catalog' },
    correlationId: requestId,
    causationId: requestId,
    data: {
      action: action.id,
      target,
      scope: null,
      changes: auditChanges(action, before, after),
      reason: null,
      result: 'succeeded',
      actor: null,
      ip: null,
      browser: null,
      requestId,
    },
  });
}

/** Appends a change's audit entry to the outbox, in its transaction. */
export async function appendAudit(
  outbox: Outbox,
  db: Db,
  session: ClientSession,
  action: AuditActionOf,
  { ask, target, before, after }: AuditEntry,
): Promise<void> {
  const { actor, grant, requestId } = ask;
  await outbox.append(db, session, catalogAuditActions.event, {
    aggregate: { ...target, version: 0 },
    actor: { type: 'account', id: actor.accountId },
    correlationId: requestId,
    causationId: requestId,
    data: {
      action: action.id,
      target,
      scope: grant.scope,
      changes: auditChanges(action, before, after),
      reason: null,
      result: 'succeeded',
      actor: {
        accountId: actor.accountId,
        personId: actor.personId,
        role: grant.role,
        app: actor.app,
        sessionId: actor.sessionId,
      },
      ip: ask.ip,
      browser:
        ask.userAgent === null || ask.userAgent === '' ? null : ask.userAgent.slice(0, BROWSER_MAX),
      requestId,
    },
  });
}
