import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../src/index.ts';

// An install with no pino-pretty (a production one): the logger's require of it fails. The logger
// takes only `createRequire` from node:module.
vi.mock('node:module', () => ({
  createRequire: () => (id: string) => {
    throw Object.assign(new Error(`Cannot find module '${id}'`), { code: 'MODULE_NOT_FOUND' });
  },
}));

describe('createLogger: pretty lines with no pino-pretty installed (D-339)', () => {
  it('D-339: says to add pino-pretty to the development dependencies of the service', () => {
    vi.stubEnv('NODE_ENV', 'development');
    try {
      expect(() => createLogger({ service: 'identity', level: 'info', pretty: true })).toThrow(
        new RangeError(
          'The logger needs pino-pretty for pretty lines: add it to the development dependencies of the service.',
        ),
      );
      // JSON lines need nothing of it.
      expect(() => createLogger({ service: 'identity', level: 'info' })).not.toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
