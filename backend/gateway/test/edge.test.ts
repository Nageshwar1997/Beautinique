import { describe, expect, test } from 'vitest';

import { appSecretsOf, gatewayConfig } from '../src/config.ts';
import { edgeSecretMatches } from '../src/edge.ts';

const CURRENT = 'c'.repeat(40);
const OLD = 'o'.repeat(40);

describe("the apps' secret header (SR-002, AC-GATEWAY-1)", () => {
  test('the current value matches, and the old one while it changes', () => {
    expect(edgeSecretMatches(CURRENT, [CURRENT])).toBe(true);
    expect(edgeSecretMatches(OLD, [CURRENT, OLD])).toBe(true);
    expect(edgeSecretMatches(CURRENT, [CURRENT, OLD])).toBe(true);
  });

  test('a wrong, shorter, longer, empty or missing header does not', () => {
    for (const header of ['x'.repeat(40), CURRENT.slice(1), `${CURRENT}c`, '', undefined]) {
      expect(edgeSecretMatches(header, [CURRENT, OLD]), String(header)).toBe(false);
    }
    expect(edgeSecretMatches(CURRENT, [])).toBe(false);
  });
});

describe('GATEWAY_APP_SECRETS', () => {
  const parse = (value: string) => gatewayConfig.keys.GATEWAY_APP_SECRETS.safeParse(value).success;

  test('one value of 32 characters or more, or two with a comma', () => {
    expect(parse(CURRENT)).toBe(true);
    expect(parse(`${CURRENT},${OLD}`)).toBe(true);
    expect(parse(`${CURRENT}, ${OLD}`)).toBe(true);
    expect(appSecretsOf(`${CURRENT}, ${OLD}`)).toEqual([CURRENT, OLD]);
  });

  test('a short value, an empty one or three are turned away', () => {
    expect(parse('short')).toBe(false);
    expect(parse(`${CURRENT},`)).toBe(false);
    expect(parse(`${CURRENT},${OLD},${CURRENT}`)).toBe(false);
  });
});
