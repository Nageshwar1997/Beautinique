import { createRequire } from 'node:module';

import { toAppError } from '@beautinique/backend-server-kit';
import { MongoError, MongoNetworkError } from 'mongodb';
import { describe, expect, it } from 'vitest';

import { isMongoUnavailable, MAX_TIME_EXPIRED, RETRY_AFTER_SECONDS } from '../src/errors.ts';

type ErrorClass = abstract new (...args: never[]) => Error;

// Every error class of the driver, the ones it does not export too: a new one in an update is in
// the comparison by itself.
const require = createRequire(import.meta.url);
const classes = ['mongodb/lib/error', 'mongodb/lib/cmap/errors', 'mongodb/lib/bulk/common']
  .flatMap((file) => Object.values(require(file) as Record<string, unknown>))
  .filter(
    (value): value is ErrorClass =>
      typeof value === 'function' &&
      (value === MongoError || value.prototype instanceof MongoError),
  );

/** An error of the class, without its constructor's own arguments. */
const errorOf = (made: ErrorClass, code?: number): Error =>
  Object.create(
    made.prototype as object,
    code === undefined ? {} : { code: { value: code } },
  ) as Error;

const isBusy = (thrown: unknown): boolean => toAppError(thrown).status === 503;

describe('a database that does not answer, by its class here and by its name in the server kit', () => {
  it('each error of the driver is a 503 of the kit when it is unavailable here, and only then', () => {
    const away = classes.filter((made) => isMongoUnavailable(errorOf(made)));

    expect(classes.length).toBeGreaterThan(30);
    expect(away.map((made) => errorOf(made).name).sort()).toEqual([
      'MongoNetworkError',
      'MongoNetworkTimeoutError',
      'MongoPoolClearedError',
      'MongoServerSelectionError',
      'MongoTopologyClosedError',
      'PoolClearedOnNetworkError',
    ]);
    for (const made of classes) {
      for (const code of [undefined, MAX_TIME_EXPIRED, MAX_TIME_EXPIRED + 1]) {
        const error = errorOf(made, code);
        expect(isBusy(error), `${error.name} ${String(code)}`).toBe(isMongoUnavailable(error));
      }
    }
  });

  it('both say the same time to wait, and an error of another kind is a fault for both', () => {
    expect(toAppError(new MongoNetworkError('closed')).retryAfterSeconds).toBe(RETRY_AFTER_SECONDS);
    const other = Object.assign(new Error('other'), { code: MAX_TIME_EXPIRED });
    expect([isMongoUnavailable(other), isBusy(other)]).toEqual([false, false]);
  });
});
