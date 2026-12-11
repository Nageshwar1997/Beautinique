import { describe, expect, it } from 'vitest';
import { array, number, object, string } from 'zod';

import { issuesToErrors, zodResolver } from '../src/resolver.ts';

const OPTIONS = { fields: {}, shouldUseNativeValidation: false };

describe('zodResolver', () => {
  const schema = object({
    name: string().trim().min(2, 'Enter at least 2 letters'),
    address: object({ city: string().min(1, 'Enter the city') }),
    items: array(object({ qty: number().int().min(1, 'At least 1') })),
  });

  it("gives the schema's output when the values are right", async () => {
    const result = await zodResolver(schema)(
      { name: '  Asha ', address: { city: 'Pune' }, items: [{ qty: 2 }] },
      undefined,
      OPTIONS,
    );
    expect(result).toEqual({
      values: { name: 'Asha', address: { city: 'Pune' }, items: [{ qty: 2 }] },
      errors: {},
    });
  });

  it('puts each message under its field, nested along its path', async () => {
    const result = await zodResolver(schema)(
      { name: 'A', address: { city: '' }, items: [{ qty: 1 }, { qty: 0 }] },
      undefined,
      OPTIONS,
    );
    expect(result.values).toEqual({});
    expect(result.errors).toEqual({
      name: { type: 'too_small', message: 'Enter at least 2 letters' },
      address: { city: { type: 'too_small', message: 'Enter the city' } },
      items: { 1: { qty: { type: 'too_small', message: 'At least 1' } } },
    });
  });
});

describe('issuesToErrors', () => {
  it('keeps the first message of a field, and puts a pathless one on the form', () => {
    expect(
      issuesToErrors([
        { code: 'custom', message: 'First', path: ['name'] },
        { code: 'custom', message: 'Second', path: ['name'] },
        { code: 'custom', message: 'The dates do not fit', path: [] },
      ]),
    ).toEqual({
      name: { type: 'custom', message: 'First' },
      root: { type: 'custom', message: 'The dates do not fit' },
    });
  });

  it('keeps going below a field that already has its own error object', () => {
    expect(
      issuesToErrors([
        { code: 'a', message: 'Whole address', path: ['address'] },
        { code: 'b', message: 'City', path: ['address', 'city'] },
      ]),
    ).toEqual({
      address: { type: 'a', message: 'Whole address', city: { type: 'b', message: 'City' } },
    });
  });
});
