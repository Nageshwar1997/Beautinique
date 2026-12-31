import { ApiError, toUiError, type UiErrorKind } from '@beautinique/frontend-api-client';
import type { ServerFormError } from '@beautinique/frontend-forms';
import type { AnyRoute } from '@beautinique/shared-contracts';

/** A failed call, read for a form: its message and fields, its code, and a `Retry-After`. */
export interface Failure extends ServerFormError {
  kind: UiErrorKind;
  /** The API's error code, such as `IDENTITY_CODE_WRONG`; `undefined` with no answer. */
  code: string | undefined;
  retryAfterSeconds: number | undefined;
}

/** Any error of a call to `route`, in the form's shape (docs/DESIGN.md DS-6.6). */
export function failureOf(error: unknown, route: AnyRoute): Failure {
  const ui = toUiError(error, route);
  return {
    kind: ui.kind,
    code: error instanceof ApiError ? error.code : undefined,
    message: ui.message,
    requestId: ui.requestId ?? null,
    fieldErrors: ui.fieldErrors,
    retryAfterSeconds: ui.retryAfterSeconds,
  };
}

/** Whether the API answered with one of these codes. */
export const hasCode = (failure: Failure, codes: ReadonlySet<string>): boolean =>
  failure.code !== undefined && codes.has(failure.code);

/** The same failure with a hint under one field, such as the code's. */
export function withFieldHint(failure: Failure, field: string, hint: string): Failure {
  return { ...failure, fieldErrors: { ...failure.fieldErrors, [field]: hint } };
}
