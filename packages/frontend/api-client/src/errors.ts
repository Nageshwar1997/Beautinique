import { ApiError, type AnyRoute } from '@beautinique/shared-contracts';
import { array, object, string } from 'zod';

/** The codes of a call that got no answer: the status is 0, and the code is the client's own. */
export const CLIENT_ERRORS = {
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  ABORTED: 'ABORTED',
} as const;

export const networkError = (): ApiError =>
  new ApiError(
    0,
    CLIENT_ERRORS.NETWORK_ERROR,
    "The server can't be reached. Check your connection and try again.",
    undefined,
  );

export const timeoutError = (): ApiError =>
  new ApiError(
    0,
    CLIENT_ERRORS.TIMEOUT,
    'The server took too long to answer. Try again.',
    undefined,
  );

export const abortedError = (): ApiError =>
  new ApiError(0, CLIENT_ERRORS.ABORTED, 'The request was stopped.', undefined);

/** What the screen does with an error (docs/DESIGN.md DS-6.6). */
export type UiErrorKind =
  | 'validation'
  | 'auth'
  | 'forbidden'
  | 'step-up'
  | 'not-found'
  | 'conflict'
  | 'too-large'
  | 'unprocessable'
  | 'outdated'
  | 'rate-limited'
  | 'unavailable'
  | 'paused'
  | 'offline'
  | 'timeout'
  | 'unknown';

/** An error, read for the screen: one shape for every error of every call. */
export interface UiError {
  kind: UiErrorKind;
  /** The server's message (simple, for the user), or the client's own when there was no answer. */
  message: string;
  /** Shown as "Ref", so the user can copy it for support. */
  requestId: string | undefined;
  /** For a 400 or a 422: the message of each field, by its path in the body, as a form names it. */
  fieldErrors: Readonly<Record<string, string>>;
  /** For a 429 or a 503: the countdown before the button works again. */
  retryAfterSeconds: number | undefined;
  /** "Try again" is shown: only for a GET or a call with an idempotency key, and an error that can pass. */
  canRetry: boolean;
}

const KIND_OF_STATUS: Readonly<Record<number, UiErrorKind>> = {
  400: 'validation',
  401: 'auth',
  403: 'forbidden',
  404: 'not-found',
  409: 'conflict',
  413: 'too-large',
  422: 'unprocessable',
  426: 'outdated',
  429: 'rate-limited',
  503: 'unavailable',
};

const KIND_OF_CODE: Readonly<Record<string, UiErrorKind>> = {
  STEP_UP_REQUIRED: 'step-up',
  [CLIENT_ERRORS.NETWORK_ERROR]: 'offline',
  [CLIENT_ERRORS.TIMEOUT]: 'timeout',
};

// An error that may pass on its own: the network, a timeout, a busy server, a limit, a fault.
/** The kinds that can pass on their own, so a call that is safe to repeat may be tried again. */
export const PASSING_ERROR_KINDS: ReadonlySet<UiErrorKind> = new Set<UiErrorKind>([
  'offline',
  'timeout',
  'unavailable',
  'rate-limited',
  'unknown',
]);

/**
 * The kinds that do not say whether the server did the work: no answer, one that broke, or a 503,
 * which the gateway also gives for an answer that came too late. A screen reads again before it says
 * how a change went.
 */
export const NO_WORD_KINDS: ReadonlySet<UiErrorKind> = new Set<UiErrorKind>([
  'offline',
  'timeout',
  'unavailable',
  'unknown',
]);

/** How a change that failed went, as far as anybody can say. */
export type ChangeOutcome = 'done' | 'notDone' | 'unknown';

/**
 * How a change that failed went. A refusal of the server is an answer: not done. With no word of it
 * (`NO_WORD_KINDS`) the screen reads again, and what is there now says it: `readAgain` gives
 * `undefined` when it could not be read, and `isDone` when what was read does not tell.
 */
export async function outcomeOf<T>(
  { kind }: Pick<UiError, 'kind'>,
  readAgain: () => Promise<T | undefined>,
  isDone: (now: T) => boolean | undefined,
): Promise<ChangeOutcome> {
  if (!NO_WORD_KINDS.has(kind)) return 'notDone';
  const now = await readAgain();
  const done = now === undefined ? undefined : isDone(now);
  if (done === undefined) return 'unknown';
  return done ? 'done' : 'notDone';
}

const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.';

// The details of a 400 or a 422: { issues: [{ path, message }] } (docs/ARCHITECTURE.md §5 rule 8).
const issuesSchema = object({
  issues: array(object({ path: string(), message: string() })),
});

function fieldErrorsOf(details: unknown): Record<string, string> {
  const parsed = issuesSchema.safeParse(details);
  if (!parsed.success) return {};
  const fields: Record<string, string> = {};
  for (const { path, message } of parsed.data.issues) {
    // The contract's check names the part of the request first (`body.note`), a service only the
    // field; a form knows the field.
    fields[path.replace(/^body\./, '')] ??= message;
  }
  return fields;
}

/**
 * A flow the owner paused with its kill switch (SR-009, docs/DESIGN.md DS-6.7): a 503 whose code
 * ends in `_PAUSED`. It does not pass on its own, so it is never tried again.
 */
export function isPausedError(status: number, code: string): boolean {
  return status === 503 && code.endsWith('_PAUSED');
}

function kindOf(error: ApiError): UiErrorKind {
  if (isPausedError(error.status, error.code)) return 'paused';
  return KIND_OF_CODE[error.code] ?? KIND_OF_STATUS[error.status] ?? 'unknown';
}

/**
 * Reads any error of a call for the screen (docs/DESIGN.md DS-6.6, AC-FRONTEND-KIT-8). Give the
 * route of the call, so "Try again" is offered only where sending it again is safe.
 */
export function toUiError(error: unknown, route?: AnyRoute): UiError {
  const safeToRepeat =
    route !== undefined && (route.method === 'GET' || route.idempotency === 'required');
  if (!(error instanceof ApiError)) {
    return {
      kind: 'unknown',
      message: SOMETHING_WENT_WRONG,
      requestId: undefined,
      fieldErrors: {},
      retryAfterSeconds: undefined,
      canRetry: safeToRepeat,
    };
  }
  const kind = kindOf(error);
  return {
    kind,
    message: error.message === '' ? SOMETHING_WENT_WRONG : error.message,
    requestId: error.requestId,
    fieldErrors:
      kind === 'validation' || kind === 'unprocessable' ? fieldErrorsOf(error.details) : {},
    retryAfterSeconds: error.retryAfterSeconds,
    canRetry: safeToRepeat && PASSING_ERROR_KINDS.has(kind),
  };
}
