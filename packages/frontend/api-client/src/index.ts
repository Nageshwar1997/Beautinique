export { ApiError } from '@beautinique/shared-contracts';

export {
  clientWithRoutes,
  createApiClient,
  type ApiClient,
  type ApiClientConfig,
  type ApiMethod,
  type ApiMutationOptions,
  type ApiQueryOptions,
  type MutationVariables,
} from './client.ts';
export {
  CLIENT_ERRORS,
  isPausedError,
  NO_WORD_KINDS,
  outcomeOf,
  PASSING_ERROR_KINDS,
  toUiError,
  type ChangeOutcome,
  type UiError,
  type UiErrorKind,
} from './errors.ts';
export {
  BACKGROUND_META,
  createQueryClient,
  DEFAULT_STALE_TIME_MS,
  prefetch,
  resetApiState,
  serviceKey,
  type ApiQueryKey,
  type ApiRouteKey,
} from './query.ts';
export { MAX_RETRIES, MAX_RETRY_AFTER_SECONDS } from './retry.ts';
export {
  createServerClock,
  OFFSET_TOLERANCE_MS,
  serverClockOf,
  type ServerClock,
} from './server-clock.ts';
export type { Sleep } from './sleep.ts';
export { DEFAULT_TIMEOUT_MS } from './timeouts.ts';
export {
  sendFile,
  UPLOAD_FAILED,
  UPLOAD_TIMEOUT_MS,
  type SendFileOptions,
  type SignedUpload,
} from './upload.ts';
export { newIdempotencyKey } from './uuid.ts';
export { refreshPageFiles } from './page-files.ts';
export { wakeServer, type WakeAnswer, type WakeOptions } from './wake.ts';
