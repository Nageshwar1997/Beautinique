import type { Outbox } from '@beautinique/backend-events';
import {
  auditChanges,
  identityAuditActions,
  type AuditActor,
  type ScopeType,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db } from 'mongodb';

/** Who made a change, and from where: what its audit entry keeps. */
export interface ChangeContext {
  /** `null` for the laptop's command. */
  actor: AuditActor | null;
  /** The scope of the grant that let the account in; the whole system when it is not told. */
  scope?: { type: ScopeType; id?: string | undefined };
  requestId: string;
  ip: string | null;
  browser: string | null;
}

/** The laptop's command: no account, no request, no browser (D-488). */
export const laptopContext = (requestId: string): ChangeContext => ({
  actor: null,
  requestId,
  ip: null,
  browser: null,
});

/** A browser as audit keeps it: at most this many characters. */
export const BROWSER_MAX = 512;

/** Where a request came from: what a security event and its email say. */
export interface RequestPlace {
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/**
 * A request's change context: an empty IP or browser is none, and a browser is cut to its most.
 * With no actor, the person themself with no session yet (a setup or a reset by its codes, D-491).
 */
export const contextOf = (place: RequestPlace, actor: AuditActor | null): ChangeContext => ({
  actor,
  requestId: place.requestId,
  ip: place.ip === '' ? null : place.ip,
  browser:
    place.userAgent === null || place.userAgent === ''
      ? null
      : place.userAgent.slice(0, BROWSER_MAX),
});

export interface AuditRecord {
  /** The action's name in identity's list, like `allowlist.added`. */
  name: string;
  target: { type: string; id: string };
  /** The aggregate's version: 0 for a record that has none. */
  version: number;
  before: Readonly<Record<string, unknown>> | null;
  after: Readonly<Record<string, unknown>> | null;
  /**
   * What the change is of, and left as it was: the entry shows it too, so an entry of a role's new
   * last day says of which role and place.
   */
  of?: Readonly<Record<string, string>>;
  context: ChangeContext;
  /**
   * Who the change is of when no account made it: an account's own setup or reset. The actor of
   * the event is then the account; with neither, the laptop.
   */
  accountId?: string;
  /** The part of the system that made it by itself, when neither an account nor the laptop did. */
  system?: string;
}

/**
 * An audited action's event, in the transaction of its change (docs/ARCHITECTURE.md §3 rule 1):
 * audit keeps only the fields the action shows; the rest (an email, a note) stays hidden (D-486).
 */
export async function appendAudit(
  outbox: Outbox,
  db: Db,
  session: ClientSession,
  record: AuditRecord,
): Promise<void> {
  const action = identityAuditActions.actions.get(`identity.${record.name}`);
  // Stryker disable next-line ConditionalExpression: every name given is on the contract's list
  if (action === undefined)
    throw new RangeError(`identity.${record.name} is not an audited action.`);
  const { actor, scope, requestId, ip, browser } = record.context;
  await outbox.append(db, session, identityAuditActions.event, {
    aggregate: { ...record.target, version: record.version },
    actor:
      actor !== null
        ? { type: 'account', id: actor.accountId }
        : record.accountId === undefined
          ? { type: 'system', id: record.system ?? 'laptop' }
          : { type: 'account', id: record.accountId },
    correlationId: requestId,
    causationId: requestId,
    data: {
      action: action.id,
      actor,
      target: record.target,
      scope: actor === null ? null : (scope ?? { type: 'global' }),
      changes: [
        ...Object.entries(record.of ?? {}).map(([field, value]) => ({
          field,
          shown: true as const,
          before: value,
          after: value,
        })),
        ...auditChanges(action, record.before, record.after),
      ],
      reason: null,
      result: 'succeeded',
      ip,
      browser,
      requestId,
    },
  });
}
