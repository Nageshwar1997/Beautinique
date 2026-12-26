import { ApiError } from '@beautinique/shared-contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  CLIENT_ERRORS,
  NO_WORD_KINDS,
  outcomeOf,
  toUiError,
  type UiErrorKind,
} from '../src/index.ts';
import { cancelOrder, getOrder, placeOrder } from './utils/routes.ts';

const error = (status: number, code: string, details: unknown = null, retryAfter?: number) =>
  new ApiError(status, code, `Message of ${code}.`, details, `req_${String(status)}`, retryAfter);

describe('toUiError: one shape for the screen (DS-6.6, AC-FRONTEND-KIT-8)', () => {
  it('every status of §5 rule 9 has its kind', () => {
    const cases: [number, string, UiErrorKind][] = [
      [400, 'VALIDATION_FAILED', 'validation'],
      [401, 'UNAUTHENTICATED', 'auth'],
      [403, 'FORBIDDEN', 'forbidden'],
      [403, 'STEP_UP_REQUIRED', 'step-up'],
      [404, 'NOT_FOUND', 'not-found'],
      [409, 'CONFLICT', 'conflict'],
      [413, 'PAYLOAD_TOO_LARGE', 'too-large'],
      [422, 'UNPROCESSABLE', 'unprocessable'],
      [426, 'APP_VERSION_TOO_OLD', 'outdated'],
      [429, 'RATE_LIMITED', 'rate-limited'],
      [503, 'SERVICE_UNAVAILABLE', 'unavailable'],
      [503, 'MEDIA_UPLOADS_PAUSED', 'paused'],
      [400, 'MEDIA_UPLOADS_PAUSED', 'validation'],
      [500, 'INTERNAL', 'unknown'],
      [502, 'INTERNAL', 'unknown'],
      [0, CLIENT_ERRORS.NETWORK_ERROR, 'offline'],
      [0, CLIENT_ERRORS.TIMEOUT, 'timeout'],
      [0, CLIENT_ERRORS.ABORTED, 'unknown'],
    ];
    for (const [status, code, kind] of cases) {
      expect(toUiError(error(status, code)).kind, `${String(status)} ${code}`).toBe(kind);
    }
  });

  it('says which kinds leave open whether the server did the work', () => {
    const open: [number, string][] = [
      [0, CLIENT_ERRORS.NETWORK_ERROR],
      [0, CLIENT_ERRORS.TIMEOUT],
      [500, 'INTERNAL'],
      [502, 'INTERNAL'],
      [503, 'SERVICE_UNAVAILABLE'],
    ];
    for (const [status, code] of open) {
      expect(NO_WORD_KINDS.has(toUiError(error(status, code)).kind), code).toBe(true);
    }
    // A refusal is an answer: nothing was done.
    const refused: [number, string][] = [
      [400, 'VALIDATION_FAILED'],
      [401, 'UNAUTHENTICATED'],
      [409, 'CONFLICT'],
      [429, 'RATE_LIMITED'],
      [503, 'MEDIA_UPLOADS_PAUSED'],
    ];
    for (const [status, code] of refused) {
      expect(NO_WORD_KINDS.has(toUiError(error(status, code)).kind), code).toBe(false);
    }
  });

  it('gives the server\'s message and the request id for "Ref"', () => {
    expect(toUiError(error(404, 'NOT_FOUND'))).toEqual({
      kind: 'not-found',
      message: 'Message of NOT_FOUND.',
      requestId: 'req_404',
      fieldErrors: {},
      retryAfterSeconds: undefined,
      canRetry: false,
    });
  });

  it('gives the countdown of a 429 and a 503', () => {
    expect(toUiError(error(429, 'RATE_LIMITED', null, 30)).retryAfterSeconds).toBe(30);
    expect(toUiError(error(503, 'SERVICE_UNAVAILABLE', null, 5)).retryAfterSeconds).toBe(5);
  });

  it('gives the message of each field of a 400 and a 422, the first one of a field', () => {
    const issues = {
      issues: [
        { path: 'body.addressId', message: 'addressId is required.' },
        { path: 'body.addressId', message: 'A second message.' },
        { path: 'body.items.0.quantity', message: 'quantity must be at least 1.' },
        // A service names only the field.
        { path: 'slot', message: 'Choose another slot.' },
        // What is not of the body, or is the whole of it, keeps its name.
        { path: 'params.orderId', message: 'orderId is not valid.' },
        { path: 'body', message: 'The body is required.' },
      ],
    };
    const expected = {
      addressId: 'addressId is required.',
      'items.0.quantity': 'quantity must be at least 1.',
      slot: 'Choose another slot.',
      'params.orderId': 'orderId is not valid.',
      body: 'The body is required.',
    };

    expect(toUiError(error(400, 'VALIDATION_FAILED', issues)).fieldErrors).toEqual(expected);
    expect(toUiError(error(422, 'COMMERCE_RULE', issues)).fieldErrors).toEqual(expected);
    expect(toUiError(error(409, 'CONFLICT', issues)).fieldErrors).toEqual({});
    expect(toUiError(error(400, 'VALIDATION_FAILED', { issues: 'no' })).fieldErrors).toEqual({});
  });

  it('"Try again" only for a GET or a call with a key, and an error that can pass', () => {
    const passing = [
      error(0, CLIENT_ERRORS.NETWORK_ERROR),
      error(0, CLIENT_ERRORS.TIMEOUT),
      error(503, 'SERVICE_UNAVAILABLE'),
      error(429, 'RATE_LIMITED'),
      error(500, 'INTERNAL'),
    ];
    for (const failure of passing) {
      expect(toUiError(failure, getOrder).canRetry).toBe(true);
      expect(toUiError(failure, placeOrder).canRetry).toBe(true);
      expect(toUiError(failure, cancelOrder).canRetry).toBe(false);
      expect(toUiError(failure).canRetry).toBe(false);
    }
    for (const failure of [
      error(400, 'VALIDATION_FAILED'),
      error(403, 'FORBIDDEN'),
      error(409, 'CONFLICT'),
    ]) {
      expect(toUiError(failure, getOrder).canRetry).toBe(false);
    }
  });

  it('an error that is not an ApiError says only that something went wrong', () => {
    const read = toUiError(new TypeError('x is undefined'), getOrder);

    expect(read).toEqual({
      kind: 'unknown',
      message: 'Something went wrong. Try again.',
      requestId: undefined,
      fieldErrors: {},
      retryAfterSeconds: undefined,
      canRetry: true,
    });
    expect(toUiError('text').canRetry).toBe(false);
  });

  it('an empty message is never shown as empty', () => {
    expect(toUiError(new ApiError(500, 'INTERNAL', '', undefined)).message).toBe(
      'Something went wrong. Try again.',
    );
  });
});

describe('outcomeOf: how a change that failed went', () => {
  const lost = toUiError(error(0, CLIENT_ERRORS.TIMEOUT));
  const refused = toUiError(error(409, 'CONFLICT'));
  const isOff = (now: { on: boolean }) => !now.on;

  it('a refusal says it: not done, with nothing read again', async () => {
    const readAgain = vi.fn(() => Promise.resolve({ on: false }));
    expect(await outcomeOf(refused, readAgain, isOff)).toBe('notDone');
    expect(readAgain).not.toHaveBeenCalled();
  });

  it('with no word, what is there now says it', async () => {
    expect(await outcomeOf(lost, () => Promise.resolve({ on: false }), isOff)).toBe('done');
    expect(await outcomeOf(lost, () => Promise.resolve({ on: true }), isOff)).toBe('notDone');
  });

  it('is not known when it cannot be read, or what was read does not tell', async () => {
    const isDone = vi.fn(isOff);
    expect(await outcomeOf(lost, () => Promise.resolve(undefined), isDone)).toBe('unknown');
    expect(isDone).not.toHaveBeenCalled();
    expect(
      await outcomeOf(
        lost,
        () => Promise.resolve({ on: false }),
        () => undefined,
      ),
    ).toBe('unknown');
  });
});
