import { COMMON_ERRORS, errorBodySchema } from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import {
  AppError,
  appVersionTooOld,
  conflict,
  errorBody,
  forbidden,
  idempotencyInProgress,
  idempotencyKeyReused,
  internalError,
  notFound,
  payloadTooLarge,
  rateLimited,
  serviceUnavailable,
  stepUpRequired,
  toAppError,
  unauthenticated,
  validationFailed,
} from '../src/errors.ts';

describe('the errors of the kit (docs/ARCHITECTURE.md §5 rules 8 and 9)', () => {
  // Built in each test that uses them, not while the file is collected: a change that makes the
  // building throw then fails that test (docs/LESSONS.md §6).
  const fixtures = () => {
    const made = [
      validationFailed([{ path: 'body.email', message: 'email is required.' }]),
      unauthenticated(),
      forbidden(),
      stepUpRequired(),
      notFound(),
      conflict(),
      payloadTooLarge(),
      idempotencyInProgress(),
      idempotencyKeyReused(),
      rateLimited(7),
      serviceUnavailable(5),
      internalError(),
      appVersionTooOld(),
    ];
    return { made };
  };

  it('CR-18: each one has the code and the status of the common codes of the contracts', () => {
    const { made } = fixtures();
    for (const error of made) {
      expect(error.status, error.code).toBe(
        COMMON_ERRORS[error.code as keyof typeof COMMON_ERRORS],
      );
    }
    expect(made.map((error) => error.code)).toEqual([
      'VALIDATION_FAILED',
      'UNAUTHENTICATED',
      'FORBIDDEN',
      'STEP_UP_REQUIRED',
      'NOT_FOUND',
      'CONFLICT',
      'PAYLOAD_TOO_LARGE',
      'IDEMPOTENCY_IN_PROGRESS',
      'IDEMPOTENCY_KEY_REUSED',
      'RATE_LIMITED',
      'SERVICE_UNAVAILABLE',
      'INTERNAL',
      'APP_VERSION_TOO_OLD',
    ]);
  });

  it('SR-008: a 429 and a 503 say when to come back', () => {
    expect(rateLimited(7).retryAfterSeconds).toBe(7);
    expect(serviceUnavailable(5).retryAfterSeconds).toBe(5);
    expect(notFound().retryAfterSeconds).toBeUndefined();
  });

  it('CR-18: the body is the one error shape of the contracts, with the request id', () => {
    const { made } = fixtures();
    for (const error of made) {
      const body = errorBody(error, 'req-1');

      expect(errorBodySchema.safeParse(body).success, error.code).toBe(true);
      // As it is on the wire: a key that is undefined is gone from the JSON, and the client needs it.
      expect(errorBodySchema.safeParse(JSON.parse(JSON.stringify(body))).success, error.code).toBe(
        true,
      );
      expect(body.error.requestId).toBe('req-1');
    }
    expect(errorBody(made[0] as AppError, 'req-1').error.details).toEqual({
      issues: [{ path: 'body.email', message: 'email is required.' }],
    });
  });

  it('SR-077: what is thrown that is not an AppError answers 500 and says nothing of itself', () => {
    const answer = toAppError(new Error('connect ECONNREFUSED 10.0.0.5:27017 password=hunter2'));

    expect(answer.status).toBe(500);
    expect(JSON.stringify(errorBody(answer, 'req-1'))).not.toContain('hunter2');
    expect(JSON.stringify(errorBody(answer, 'req-1'))).not.toContain('ECONNREFUSED');
    expect(toAppError('a string').code).toBe('INTERNAL');
    expect(toAppError(undefined).code).toBe('INTERNAL');
  });

  it('SR-077: a database that does not answer is a 503 that says when to come back, and nothing of itself', () => {
    const named = (name: string, code?: unknown) =>
      Object.assign(
        new Error('10.0.0.5:27017 closed'),
        { name },
        code === undefined ? {} : { code },
      );

    for (const name of [
      'MongoServerSelectionError',
      'MongoNetworkError',
      'MongoNetworkTimeoutError',
      'MongoPoolClearedError',
      'PoolClearedOnNetworkError',
      'MongoTopologyClosedError',
    ]) {
      const answer = toAppError(named(name));
      expect([answer.status, answer.code, answer.retryAfterSeconds], name).toEqual([
        503,
        'SERVICE_UNAVAILABLE',
        5,
      ]);
      expect(JSON.stringify(errorBody(answer, 'req-1')), name).not.toContain('27017');
    }
    // A query that ran out of its time on the server (code 50), and only from the driver.
    expect(toAppError(named('MongoServerError', 50)).status).toBe(503);
    for (const fault of [
      named('MongoServerError', 51),
      named('MongoServerError'),
      named('Error', 50),
      named('TypeError'),
      { name: 'MongoNetworkError' },
      null,
    ]) {
      expect(toAppError(fault).status).toBe(500);
    }
  });

  it('CR-18: an AppError of a service keeps its own code, status and details', () => {
    const own = new AppError({
      status: 409,
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'Not enough stock.',
      details: { variantId: 'v1' },
    });

    expect(toAppError(own)).toBe(own);
    expect(errorBody(own, 'req-2').error).toEqual({
      code: 'COMMERCE_STOCK_UNAVAILABLE',
      message: 'Not enough stock.',
      details: { variantId: 'v1' },
      requestId: 'req-2',
    });
  });
});

describe('the common errors: their words (RULES RT-22)', () => {
  it('CR-18: each one tells the person what happened, in its own words', () => {
    const words: [AppError, string][] = [
      [validationFailed([]), 'The request is not valid.'],
      [unauthenticated(), 'Sign in to continue.'],
      [forbidden(), 'You are not allowed to do this.'],
      [stepUpRequired(), 'Enter your authenticator code to continue.'],
      [notFound(), 'This was not found.'],
      [conflict(), 'This was changed by someone else. Load it again and retry.'],
      [payloadTooLarge(), 'The request is too large.'],
      [idempotencyInProgress(), 'The same request is still being handled.'],
      [idempotencyKeyReused(), 'This idempotency key was used for a different request.'],
      [rateLimited(5), 'Too many requests. Try again in a little while.'],
      [serviceUnavailable(5), 'The service is busy. Try again in a moment.'],
      [internalError(), 'Something went wrong.'],
      [appVersionTooOld(), 'This app is out of date. Reload it to get the new version.'],
    ];
    for (const [error, message] of words) {
      expect(error.message, error.code).toBe(message);
      expect(error.name).toBe('AppError');
    }
  });
});
