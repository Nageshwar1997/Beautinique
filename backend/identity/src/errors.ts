import { AppError } from '@beautinique/backend-server-kit';
import { identityErrors } from '@beautinique/shared-contracts';

// The answers of the authenticator's steps (D-491). A 400, never a 401: a signed-in step-up with a
// wrong code keeps its session, and the app's client refreshes on a 401.

export const CODE_WRONG_MESSAGE = 'The code is not right.';
export const CHALLENGE_EXPIRED_MESSAGE = 'This step has run out of time or tries. Start again.';
export const SETUP_INVALID_MESSAGE = 'This setup code no longer works. Ask for a new one.';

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

export const setupInvalid = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SETUP_INVALID,
    code: 'IDENTITY_SETUP_INVALID',
    message: SETUP_INVALID_MESSAGE,
  });
