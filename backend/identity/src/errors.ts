import { AppError } from '@beautinique/backend-server-kit';
import { identityErrors } from '@beautinique/shared-contracts';

// The answers of the authenticator's steps (D-491). A 400, never a 401: a signed-in step-up with a
// wrong code keeps its session, and the app's client refreshes on a 401.

export const CODE_WRONG_MESSAGE = 'The code is not right.';
export const CHALLENGE_EXPIRED_MESSAGE = 'This step has run out of time or tries. Start again.';
export const SETUP_INVALID_MESSAGE = 'This setup code no longer works. Ask for a new one.';
export const ALLOWLIST_SELF_MESSAGE = 'This entry lets you in. Removing it would lock you out.';
export const ALREADY_ALLOWLISTED_MESSAGE = 'This email is on the allowlist already.';
export const SIGNED_OUT_ELSEWHERE_MESSAGE =
  'You were signed out from another device. If that was not you, reset your password.';

export const codeWrong = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_CODE_WRONG,
    code: 'IDENTITY_CODE_WRONG',
    message: CODE_WRONG_MESSAGE,
  });

export const challengeExpired = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_CHALLENGE_EXPIRED,
    code: 'IDENTITY_CHALLENGE_EXPIRED',
    message: CHALLENGE_EXPIRED_MESSAGE,
  });

/** The only entry that lets the signed-in account in (D-521): removing it would lock it out. */
export const allowlistSelf = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_ALLOWLIST_SELF,
    code: 'IDENTITY_ALLOWLIST_SELF',
    message: ALLOWLIST_SELF_MESSAGE,
  });

/** An email the allowlist has already (D-521): adding it again changes nothing. */
export const alreadyAllowlisted = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_ALREADY_ALLOWLISTED,
    code: 'IDENTITY_ALREADY_ALLOWLISTED',
    message: ALREADY_ALLOWLISTED_MESSAGE,
  });

/** A refresh of a session that another device's "My devices" signed out (D-535 rule 3). */
export const signedOutElsewhere = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SIGNED_OUT_ELSEWHERE,
    code: 'IDENTITY_SIGNED_OUT_ELSEWHERE',
    message: SIGNED_OUT_ELSEWHERE_MESSAGE,
  });

export const setupInvalid = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SETUP_INVALID,
    code: 'IDENTITY_SETUP_INVALID',
    message: SETUP_INVALID_MESSAGE,
  });
