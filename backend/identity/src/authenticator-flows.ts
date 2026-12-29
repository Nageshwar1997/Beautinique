import type { Outbox } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import { browserOf, forbidden, notFound, type FacadeClient } from '@beautinique/backend-server-kit';
import type { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import type { AccountFamily, Accounts } from './accounts.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import { removeAuthenticator, type Authenticators, type Proof } from './authenticators.ts';
import { codeWrong } from './errors.ts';
import { appOfGrants, type Grants } from './grants.ts';
import type { Lockout } from './lockout.ts';
import { endSessionsOf, type Sessions } from './sessions.ts';
import { issueSetupToken, type IssuedToken } from './setup.ts';

/** Whose authenticator Master may take away: the staff's and the sellers' (D-200, D-551 rule 5). */
const WITH_AUTHENTICATOR: ReadonlySet<AccountFamily> = new Set(['staff', 'seller']);

/** The account's own step with its authenticator: the session, the app and where it came from. */
export interface OwnStep {
  accountId: string;
  sessionId: string;
  app: App;
  /** The signed-in account as audit keeps it, with its request. */
  context: ChangeContext;
}

export interface StepUpDone {
  stepUpUntil: Date;
  recoveryCodesLeft: number;
}

/** What tells the account and the owner: notify's facade in the service, nothing on the laptop. */
export type NotifyClient = FacadeClient<(typeof notifyFacade)['methods']>;

export interface AuthenticatorFlowsDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  grants: Grants;
  authenticators: Authenticators;
  sessions: Sessions;
  lockout: Lockout;
  outbox: Outbox;
  notify?: NotifyClient;
}

export interface AuthenticatorFlows {
  /**
   * A fresh code for the session (D-185): a wrong one counts toward the sign-in lock, and while
   * that lock is on no code is taken (D-182).
   */
  stepUp(step: OwnStep, proof: Proof): Promise<StepUpDone>;
  /**
   * Ten new recovery codes with a code of the account's own (D-185); the old stop working, every
   * other session of the account ends, and the owner is told (SR-022). The code is taken as a
   * step-up's is.
   */
  renewRecoveryCodes(step: OwnStep, code: string): Promise<string[]>;
  /**
   * Takes a staff account's authenticator away (D-200, Q-418): every session ends, and the setup
   * token of a new one is given, once (Q-419). Master never resets its own account here (403): the
   * laptop's break-glass does that.
   */
  reset(accountId: string, context: ChangeContext): Promise<IssuedToken>;
}

/**
 * A reset's writes, in the caller's transaction (D-200, Q-419): the authenticator goes, every
 * session of the account ends, a setup token for a new one is made, and the audit event is written.
 * Master's route and the laptop's break-glass both reset this way.
 */
export async function takeAuthenticatorAway(
  deps: { db: Db; clock: Clock; outbox: Outbox },
  session: ClientSession,
  input: {
    accountId: string;
    context: ChangeContext;
    name: 'authenticator.reset' | 'master.reset';
  },
): Promise<IssuedToken> {
  const { db, clock } = deps;
  await removeAuthenticator(db, input.accountId, session);
  await endSessionsOf(db, clock, [input.accountId], 'authenticatorReset', session);
  const token = await issueSetupToken(db, clock, input.accountId, 'authenticatorReset', session);
  await appendAudit(deps.outbox, db, session, {
    name: input.name,
    target: { type: 'account', id: input.accountId },
    version: 0,
    before: null,
    after: null,
    context: input.context,
  });
  return token;
}

export function createAuthenticatorFlows(deps: AuthenticatorFlowsDeps): AuthenticatorFlows {
  const { clock, authenticators, sessions, notify } = deps;

  // The account's security email (D-489 rule 6): sent after the change, never before it.
  async function tell(
    accountId: string,
    app: App,
    kind: 'authenticatorReset' | 'recoveryCodesRenewed' | 'recoveryCodeUsed',
    context: ChangeContext,
  ): Promise<void> {
    await notify?.sendSecurity(
      { accountId, app, kind, at: clock.now().toISOString(), browser: browserOf(context.browser) },
      { actor: undefined, requestId: context.requestId },
    );
  }

  async function prove(step: OwnStep, proof: Proof) {
    const ip = step.context.ip ?? '';
    // While the sign-in lock is on (D-182) no code is checked: a stolen session guesses no further
    // than a sign-in from the same place would.
    if ((await deps.lockout.lockOf(step.accountId, ip)) !== undefined) throw codeWrong();
    const proved = await authenticators.prove(step.accountId, proof);
    if (!proved.ok) {
      await deps.lockout.recordFailure(step.accountId, ip);
      throw codeWrong();
    }
    if (proof.kind === 'recoveryCode') {
      await tell(step.accountId, step.app, 'recoveryCodeUsed', step.context);
    }
    // Again after the proof: of many sent at once, those before this one may have placed the lock.
    if ((await deps.lockout.lockOf(step.accountId, ip)) !== undefined) throw codeWrong();
    return proved;
  }

  return Object.freeze({
    async stepUp(step: OwnStep, proof: Proof) {
      const proved = await prove(step, proof);
      const until = await sessions.stepUp(step.sessionId);
      // The session ended between its check and now: the step has no session to go on.
      if (until === undefined) throw codeWrong();
      return { stepUpUntil: until, recoveryCodesLeft: proved.recoveryCodesLeft };
    },

    async renewRecoveryCodes(step: OwnStep, code: string) {
      await prove(step, { kind: 'code', code });
      const codes = await withTransaction(
        deps.client,
        async (session) => {
          const renewed = await authenticators.renewRecoveryCodes(step.accountId, session);
          // No authenticator any more: nothing changed, so no session ends and audit has no event.
          if (renewed === undefined) return undefined;
          await endSessionsOf(
            deps.db,
            clock,
            [step.accountId],
            'recoveryCodes',
            session,
            step.sessionId,
          );
          await appendAudit(deps.outbox, deps.db, session, {
            name: 'recoveryCodes.renewed',
            target: { type: 'account', id: step.accountId },
            version: 0,
            before: null,
            after: null,
            context: step.context,
          });
          return renewed;
        },
        { clock },
      );
      if (codes === undefined) throw codeWrong();
      // The cache hears of the ended sessions once they have ended (D-492).
      await sessions.forgetAccounts([step.accountId]);
      await tell(step.accountId, step.app, 'recoveryCodesRenewed', step.context);
      await notify?.raiseAlert(
        {
          kind: 'identity.recoveryCodes.renewed',
          service: 'identity',
          key: step.accountId,
          details: { app: step.app },
        },
        { actor: undefined, requestId: step.context.requestId },
      );
      return codes;
    },

    async reset(accountId: string, context: ChangeContext) {
      if (context.actor?.accountId === accountId) throw forbidden();
      const account = await deps.accounts.byId(accountId);
      if (account?.status !== 'active' || !WITH_AUTHENTICATOR.has(account.family)) throw notFound();
      // Before the change: once it is made, nothing may stand between it and its answer, the only
      // place of the setup token.
      const app =
        account.family === 'seller'
          ? 'seller'
          : appOfGrants(await deps.grants.ofAccounts([accountId]));
      const issued = await withTransaction(
        deps.client,
        (session) =>
          takeAuthenticatorAway(deps, session, { accountId, context, name: 'authenticator.reset' }),
        { clock },
      );
      // The sessions ended in the transaction; the cache hears of it once it has committed (D-492).
      await sessions.forgetAccounts([accountId]);
      await tell(accountId, app, 'authenticatorReset', context);
      await notify?.raiseAlert(
        {
          kind: 'identity.authenticator.reset',
          service: 'identity',
          key: accountId,
          // Whose it is: the title is the same for the staff and for a seller.
          details: { app },
        },
        { actor: undefined, requestId: context.requestId },
      );
      return issued;
    },
  });
}
