import type * as Mongo from 'mongodb';
import { BSON, Long, ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { canonicalJson } from '../src/utils/canonical.ts';

// BSON.EJSON is frozen, so the spy comes in through the module: the same Extended JSON, counted.
vi.mock('mongodb', async (importOriginal) => {
  const real = await importOriginal<typeof Mongo>();
  return {
    ...real,
    BSON: {
      ...real.BSON,
      EJSON: { ...real.BSON.EJSON, stringify: vi.fn(real.BSON.EJSON.stringify) },
    },
  };
});

const stringify = vi.mocked(BSON.EJSON.stringify);

beforeEach(() => {
  stringify.mockClear();
});

describe('canonicalJson: the cost (CR-40)', () => {
  it('AC-PLATFORM-11: a string, a boolean, null, a number and undefined are written without a call to Extended JSON', () => {
    const plain = { a: 'x', b: true, c: false, d: null, e: 1, f: 1.5, g: -0, h: [undefined, 'y'] };

    expect(canonicalJson(plain)).toBe(
      '{"a":"x","b":true,"c":false,"d":null,"e":{"$numberInt":"1"},"f":{"$numberDouble":"1.5"},"g":{"$numberDouble":"-0.0"},"h":[null,"y"]}',
    );
    for (const value of ['x', true, false, null, 7, undefined]) canonicalJson(value);

    expect(stringify).not.toHaveBeenCalled();
  });

  it('AC-PLATFORM-11: only a BSON value (an id, a long, a date) is written by Extended JSON', () => {
    const id = new ObjectId('6745a1b2c3d4e5f601234567');

    expect(canonicalJson({ id, n: Long.fromNumber(5), at: new Date(0), s: 'x' })).toBe(
      '{"at":{"$date":{"$numberLong":"0"}},"id":{"$oid":"6745a1b2c3d4e5f601234567"},"n":{"$numberLong":"5"},"s":"x"}',
    );
    expect(stringify).toHaveBeenCalledTimes(3);
  });
});
