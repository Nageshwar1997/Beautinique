import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Every module of `src` and of the test helpers, loaded inside a test. A module that builds or
// checks something as it loads (here the gateway's settings) throws while it loads when a change
// breaks that; loaded here, that fails a test, where a file that cannot load is only an error
// outside the tests, which the mutation run cannot count as caught (docs/LESSONS.md §6).
const ROOT = new URL('../', import.meta.url);
// The processes themselves: each starts as it loads (the gateway, a service of the split, and the
// laptop's watcher), so they are run, never loaded here.
const PROCESSES = new Set(['src/main.ts', 'src/service-main.ts', 'src/dev.ts']);
const MODULES = ['src', 'test/utils']
  .flatMap((dir) =>
    readdirSync(new URL(dir, ROOT), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      .map((file) => `${dir}/${file.replaceAll('\\', '/')}`),
  )
  .filter((module) => !PROCESSES.has(module))
  .sort();

// The first module to load brings its dependencies with it: with the tests of every workspace at
// once, that has taken more than the 5 seconds of a unit test.
const LOAD_MS = 30_000;

describe('the modules of the gateway (D-472)', () => {
  it('SR-071: there are modules to load, and the processes are not among them', () => {
    expect(MODULES).toContain('src/app-version.ts');
    expect(MODULES).toContain('test/utils/gate.ts');
    expect(MODULES.filter((module) => PROCESSES.has(module))).toEqual([]);
  });

  it.each(MODULES)(
    'SR-071: %s loads',
    async (module) => {
      const loaded: unknown = await import(new URL(module, ROOT).href);
      expect(loaded).toBeTypeOf('object');
    },
    LOAD_MS,
  );
});
