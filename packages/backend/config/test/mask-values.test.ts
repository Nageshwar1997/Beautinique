import { describe, expect, it } from 'vitest';

import { ConfigError } from '../src/index.ts';
import { maskValues } from '../src/utils/mask-values.ts';

describe('maskValues', () => {
  it('SR-077: masks the longest value first, so a value inside another leaves nothing of it', () => {
    expect(maskValues('got secretpassword1', ['secretpassword', 'secretpassword1'])).toBe(
      'got <value>',
    );
  });

  it('SR-077: a value of 8 characters is masked, a shorter one is not', () => {
    expect(maskValues('a 12345678 b 1234567', ['12345678', '1234567'])).toBe('a <value> b 1234567');
  });
});

describe('ConfigError', () => {
  it('CR-3: names itself, and lists each problem on a line of its own', () => {
    const error = new ConfigError('payments', [
      { key: 'A_KEY', kind: 'missing', message: 'A_KEY is missing' },
      { key: 'B_KEY', kind: 'empty', message: 'B_KEY is empty' },
    ]);
    expect(error.name).toBe('ConfigError');
    expect(error.message).toBe(
      'The config of payments is wrong:\n  - A_KEY is missing\n  - B_KEY is empty',
    );
  });
});
