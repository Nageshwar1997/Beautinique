import { AppError, serviceUnavailable } from '@beautinique/backend-server-kit';
import { mediaErrors } from '@beautinique/shared-contracts';

// Media's own answers (D-495). The messages are for the person who uploads, through the owner
// service's route; they name no key, URL or file name (SR-061).

export const TYPE_NOT_ALLOWED_MESSAGE = 'This kind of file is not taken here.';
export const TOO_LARGE_MESSAGE = 'This file is too large.';
export const DAY_LIMIT_MESSAGE = "Today's uploads are used up. Try again tomorrow.";
export const NOT_READY_MESSAGE = 'The file is not ready yet.';
export const UPLOAD_EXPIRED_MESSAGE = 'The upload ran out of time. Upload the file again.';

/** What the 503 of an upload that memory cannot take now tells the caller to wait. */
export const MEMORY_RETRY_SECONDS = 30;

/** The process has no memory free for a file now (docs/ARCHITECTURE.md §9 rule 4): later, it has. */
export const memoryTight = (): AppError => serviceUnavailable(MEMORY_RETRY_SECONDS);

export const typeNotAllowed = (): AppError =>
  new AppError({
    status: mediaErrors.MEDIA_TYPE_NOT_ALLOWED,
    code: 'MEDIA_TYPE_NOT_ALLOWED',
    message: TYPE_NOT_ALLOWED_MESSAGE,
  });

export const tooLarge = (): AppError =>
  new AppError({
    status: mediaErrors.MEDIA_TOO_LARGE,
    code: 'MEDIA_TOO_LARGE',
    message: TOO_LARGE_MESSAGE,
  });

export const dayLimitReached = (retryAfterSeconds: number): AppError =>
  new AppError({
    status: mediaErrors.MEDIA_DAY_LIMIT,
    code: 'MEDIA_DAY_LIMIT',
    message: DAY_LIMIT_MESSAGE,
    retryAfterSeconds,
  });

export const notReady = (): AppError =>
  new AppError({
    status: mediaErrors.MEDIA_NOT_READY,
    code: 'MEDIA_NOT_READY',
    message: NOT_READY_MESSAGE,
  });

export const uploadExpired = (): AppError =>
  new AppError({
    status: mediaErrors.MEDIA_UPLOAD_EXPIRED,
    code: 'MEDIA_UPLOAD_EXPIRED',
    message: UPLOAD_EXPIRED_MESSAGE,
  });
