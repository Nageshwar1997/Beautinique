import {
  AppError,
  networkOf,
  validationFailed,
  type FacadeClient,
} from '@beautinique/backend-server-kit';
import type { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import { identityErrors, type STAFF_APPS } from '@beautinique/shared-contracts';

import type { Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { browserOf } from './browser.ts';
import { CODE_VALID_MINUTES, unknownChallenge, type CodeLimiter, type Codes } from './codes.ts';
import { EMAIL_PROBLEM_MESSAGES, normalizeEmail } from './email.ts';
import { paced, type Sleep } from './pace.ts';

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
  app: (typeof STAFF_APPS)[number];
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export interface PasswordResetDeps {
  allowlist: Allowlist;
  accounts: Accounts;
  codes: Codes;
  limiter: CodeLimiter;
  notify: FacadeClient<(typeof notifyFacade)['methods']>;
  clock: Clock;
  sleep: Sleep;
}

/**
 * The code of a staff password reset (D-188, D-488), in its first step: an email on the allowlist
 * within the limits gets a challenge's id, and a code by email when it has an active staff account.
 * Registered or not, the answer is alike and takes as long (SR-019); the reset itself, with the
 * code and the authenticator, comes with ST-4.
 */
export function createPasswordReset(deps: PasswordResetDeps) {
  return Object.freeze({
    async requestCode(request: ResetCodeRequest): Promise<{ challengeId: string }> {
      const { emailNorm, mailboxKey } = emailOrRefuse(request.email);
      if (!(await deps.allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      await deps.limiter.hit({ emailNorm, mailboxKey, network: networkOf(request.ip ?? '') });
      return paced(deps, async () => {
        const account = await deps.accounts.byEmail(emailNorm, 'staff');
        if (account?.status !== 'active') return { challengeId: unknownChallenge() };
        const { challengeId, code } = await deps.codes.issue({
          purpose: 'passwordReset',
          accountId: account._id.toHexString(),
        });
        await deps.notify.sendCode(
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
    },
  });
}

export type PasswordReset = ReturnType<typeof createPasswordReset>;
