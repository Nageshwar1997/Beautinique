import {
  AppError,
  browserOf,
  networkOf,
  validationFailed,
  type FacadeClient,
} from '@beautinique/backend-server-kit';
import type { BlindIndex } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import type { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import { identityErrors, type PasswordApp } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';

import { familyOf, type Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, contextOf } from './audit-trail.ts';
import type { Authenticators, Proof } from './authenticators.ts';
import { CODES, CODE_VALID_MINUTES, type CodeLimiter, type Codes } from './codes.ts';
import type { Credentials } from './credentials.ts';
import { EMAIL_PROBLEM_MESSAGES, normalizeEmail } from './email.ts';
import { challengeExpired, codeWrong, PROOF_NEEDED_MESSAGE } from './errors.ts';
import type { KnownBrowsers } from './known-browsers.ts';
import type { Lockout } from './lockout.ts';
import type { IdentityLogger } from './logger.ts';
import { paced, sendAfterAnswer, type Sleep } from './pace.ts';
import { endSessionsOf, type Sessions } from './sessions.ts';
import type { StoreStaff } from './store-staff.ts';

/** What the apps show for an email that is not on the allowlist (D-133). */
export const DEMO_STORE_MESSAGE = 'This is a demo store: only invited emails can have an account.';

/** The answer to an email outside the allowlist (D-133). */
export const notAllowlisted = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_NOT_ALLOWLISTED,
    code: 'IDENTITY_NOT_ALLOWLISTED',
    message: DEMO_STORE_MESSAGE,
  });

/** An email as the apps sent it, in its one form (SR-092), or a 400 that says what is wrong. */
export function emailOrRefuse(email: string): { emailNorm: string; mailboxKey: string } {
  const normalized = normalizeEmail(email);
  if (!normalized.ok) {
    throw validationFailed([
      { path: 'email', message: EMAIL_PROBLEM_MESSAGES[normalized.problem] },
    ]);
  }
  return normalized;
}

export interface ResetCodeRequest {
  email: string;
  app: PasswordApp;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/** The proof of a step: the authenticator's code or a recovery code, exactly one (D-200). */
export function proofOf(input: {
  code?: string | undefined;
  recoveryCode?: string | undefined;
}): Proof {
  if (input.code !== undefined && input.recoveryCode === undefined) {
    return { kind: 'code', code: input.code };
  }
  if (input.recoveryCode !== undefined && input.code === undefined) {
    return { kind: 'recoveryCode', code: input.recoveryCode };
  }
  throw validationFailed([{ path: 'code', message: PROOF_MESSAGE }]);
}

/**
 * The proof of a reset in the Seller app, where an account may have no authenticator (D-554 rule 7):
 * none is a proof too, and the server says when it needs one. In every other app it is always asked.
 */
export function resetProofOf(input: {
  app: PasswordApp;
  code?: string | undefined;
  recoveryCode?: string | undefined;
}): Proof | undefined {
  const none = input.code === undefined && input.recoveryCode === undefined;
  return input.app === 'seller' && none ? undefined : proofOf(input);
}

export const PROOF_MESSAGE = 'Give the code of the authenticator app, or one recovery code.';

export interface ResetFinishRequest {
  challengeId: string;
  emailCode: string;
  password: string;
  app: PasswordApp;
  /** None from the Seller app, for an account that may have no authenticator. */
  proof: Proof | undefined;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export interface PasswordResetDeps {
  client: MongoClient;
  db: Db;
  allowlist: Allowlist;
  accounts: Accounts;
  codes: Codes;
  /** The `blind` index: an email with no account has its codes under a keyed hash, never the email. */
  blind: BlindIndex;
  limiter: Pick<CodeLimiter, 'hit'>;
  credentials: Credentials;
  authenticators: Authenticators;
  /** Whether an account of the sellers' family proves an authenticator (D-554 rule 7). */
  storeStaff: Pick<StoreStaff, 'stepOf'>;
  browsers: Pick<KnownBrowsers, 'forget'>;
  /**
   * A wrong authenticator code counts toward the sign-in lock; the lock never stops a reset, and a
   * finished one lifts it (D-182).
   */
  lockout: Lockout;
  sessions: Sessions;
  outbox: Outbox;
  notify: FacadeClient<(typeof notifyFacade)['methods']>;
  clock: Clock;
  sleep: Sleep;
  /** Where a code email that did not go is told (it goes after the answer, D-502). */
  logger: IdentityLogger;
}

/** The place of the stand-in for the account of an email that has none. */
const NO_ACCOUNT = { collection: CODES, field: 'accountId' };

/**
 * The code of a password reset (D-188, D-488), in its first step: an email on the allowlist within
 * the limits gets a challenge's id, and a code by email when it has an active account of the app.
 * Registered or not, both steps answer alike and take as long (SR-019). An email with no active
 * account has a code's record too, under a stand-in for the account, and it is sent to no one: its
 * tries and its end are an account's. The code's email goes after the answer, so neither the
 * provider's time nor its failure shows (D-502); a failure is logged, and the person asks again
 * within the limits. The last step (D-491) sets the password with the email's code and the
 * authenticator.
 */
export function createPasswordReset(deps: PasswordResetDeps) {
  const call = (requestId: string) => ({ actor: undefined, requestId });
  return Object.freeze({
    async requestCode(request: ResetCodeRequest): Promise<{ challengeId: string }> {
      const { emailNorm, mailboxKey } = emailOrRefuse(request.email);
      if (!(await deps.allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      await deps.limiter.hit({ emailNorm, mailboxKey, network: networkOf(request.ip ?? '') });
      let send: (() => Promise<unknown>) | undefined;
      const answer = await paced(deps, async () => {
        const found = await deps.accounts.byEmail(emailNorm, familyOf(request.app));
        const account = found?.status === 'active' ? found : undefined;
        const { challengeId, code } = await deps.codes.issue({
          purpose: 'passwordReset',
          // The same stand-in for the same email, and never the id of an account.
          accountId:
            account?._id.toHexString() ?? `none:${deps.blind.indexOf(emailNorm, NO_ACCOUNT)}`,
        });
        if (account === undefined) return { challengeId };
        send = () =>
          deps.notify.sendCode(
            {
              to: account.emailNorm,
              app: request.app,
              purpose: 'passwordReset',
              code,
              validMinutes: CODE_VALID_MINUTES,
              requestedAt: deps.clock.now().toISOString(),
              browser: browserOf(request.userAgent),
            },
            { actor: undefined, requestId: request.requestId },
          );
        return { challengeId };
      });
      if (send !== undefined) {
        const failed = 'The code email of a password reset did not go.';
        sendAfterAnswer(deps.logger, request.requestId, failed, send);
      }
      return answer;
    },

    /**
     * The reset's last step (D-491 small decision 5): the new password's own checks first; then
     * the email's code, kept but not spent; then the authenticator's code or a recovery code, of an
     * account that signs in with one; then the email's code is spent, by a conditional write, so of two at once only one goes on. The
     * password is written with its audit event, every session of the account ends, its sign-in
     * locks and counted failures go (D-182), and the account and the owner are told.
     */
    async finish(request: ResetFinishRequest): Promise<void> {
      const prepared = await deps.credentials.prepare(request.password);
      const checked = await deps.codes.check({
        purpose: 'passwordReset',
        challengeId: request.challengeId,
        code: request.emailCode,
        spend: false,
      });
      if (checked.result === 'wrong') throw codeWrong();
      if (checked.result !== 'ok') throw challengeExpired();
      const { accountId } = checked;
      const account = await deps.accounts.byId(accountId);
      if (account?.status !== 'active' || account.family !== familyOf(request.app)) {
        throw challengeExpired();
      }
      // The email's code was right, so whoever asks may know how the account signs in.
      const asked =
        account.family !== 'seller' ||
        (await deps.storeStaff.stepOf(accountId)) === 'authenticator';
      const proof = asked ? request.proof : undefined;
      if (asked && proof === undefined) {
        throw validationFailed([{ path: 'code', message: PROOF_NEEDED_MESSAGE }]);
      }
      if (proof !== undefined && !(await deps.authenticators.prove(accountId, proof)).ok) {
        await deps.lockout.recordFailure(accountId, request.ip ?? '');
        throw codeWrong();
      }
      const spent = await deps.codes.consume({
        purpose: 'passwordReset',
        challengeId: request.challengeId,
      });
      if (!spent) throw challengeExpired();
      const browser = browserOf(request.userAgent);
      await withTransaction(
        deps.client,
        async (session) => {
          // In the same transaction (SR-016): a new password never stands beside the old sessions.
          // First, for a sign-in's second step takes its ticket before its password too: of the two at
          // the same moment the later one waits at its first write, and holds nothing of the other's.
          await endSessionsOf(deps.db, deps.clock, [accountId], 'passwordReset', session);
          await deps.credentials.save(accountId, prepared, session);
          await deps.browsers.forget(accountId, session);
          await deps.lockout.lift(accountId, session);
          await appendAudit(deps.outbox, deps.db, session, {
            name: 'password.reset',
            target: { type: 'account', id: accountId },
            version: 0,
            before: null,
            after: { proof: proof?.kind ?? 'emailCode' },
            context: contextOf(request, null),
            accountId,
          });
        },
        { clock: deps.clock },
      );
      await deps.sessions.forgetAccounts([accountId]);
      const at = deps.clock.now().toISOString();
      await deps.notify.sendSecurity(
        { accountId, app: request.app, kind: 'passwordReset', at, browser },
        call(request.requestId),
      );
      await deps.notify.raiseAlert(
        {
          kind: 'identity.password.reset',
          service: 'identity',
          key: accountId,
          details: { app: request.app },
        },
        call(request.requestId),
      );
    },
  });
}

export type PasswordReset = ReturnType<typeof createPasswordReset>;
