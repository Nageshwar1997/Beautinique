import { existsSync, readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Every module of `src` and of the test helpers, loaded inside a test. A module that builds or
// checks something as it loads (here the routes, events, permissions, error codes and audited
// actions) throws while it loads when a change breaks that; loaded here, that fails a test, where a
// file that cannot load is only an error outside the tests, which the mutation run cannot count as
// caught (docs/LESSONS.md §6).
const ROOT = new URL('../', import.meta.url);
const MODULES = ['src', 'test/utils']
  .filter((dir) => existsSync(new URL(dir, ROOT)))
  .flatMap((dir) =>
    readdirSync(new URL(dir, ROOT), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .map((file) => `${dir}/${file.replaceAll('\\', '/')}`),
  )
  .sort();

// The first module to load brings its dependencies with it: with the tests of every package at
// once, that has taken more than the 5 seconds of a unit test.
const LOAD_MS = 30_000;

describe('the modules of the package (D-472)', () => {
  it('CR-12: there are modules to load', () => {
    expect(MODULES).toContain('src/index.ts');
  });

  it.each(MODULES)(
    'CR-12: %s loads',
    async (module) => {
      const loaded: unknown = await import(new URL(module, ROOT).href);
      expect(loaded).toBeTypeOf('object');
    },
    LOAD_MS,
  );
});
