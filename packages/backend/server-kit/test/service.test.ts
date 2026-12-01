import { null as nullOf, strictObject, string } from 'zod';
import { describe, expect, test } from 'vitest';

import { bindFacade, defineFacade } from '../src/index.ts';

const pingFacade = defineFacade('logs', {
  ping: { input: strictObject({ text: string('text is required.') }), output: nullOf() },
});

describe('bindFacade', () => {
  test('keeps the facade and its implementation together, frozen', () => {
    const implementation = { ping: () => Promise.resolve(null) };
    const binding = bindFacade(pingFacade, implementation);

    expect(binding.facade).toBe(pingFacade);
    expect(binding.implementation).toBe(implementation);
    expect(Object.isFrozen(binding)).toBe(true);
  });
});
