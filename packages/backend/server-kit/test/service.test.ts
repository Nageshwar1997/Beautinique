import { null as nullOf, strictObject, string } from 'zod';
import { describe, expect, test } from 'vitest';

import { bindFacade, defineFacade } from '../src/index.ts';

// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const pingFacade = defineFacade('logs', {
    ping: { input: strictObject({ text: string('text is required.') }), output: nullOf() },
  });
  return { pingFacade };
};

describe('bindFacade', () => {
  test('keeps the facade and its implementation together, frozen', () => {
    const { pingFacade } = fixtures();
    const implementation = { ping: () => Promise.resolve(null) };
    const binding = bindFacade(pingFacade, implementation);

    expect(binding.facade).toBe(pingFacade);
    expect(binding.implementation).toBe(implementation);
    expect(Object.isFrozen(binding)).toBe(true);
  });
});
