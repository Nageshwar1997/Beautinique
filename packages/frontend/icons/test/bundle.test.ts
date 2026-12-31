// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import react from '@vitejs/plugin-react';
import { build, type Rolldown } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

import { MARK_INK } from '../src/brand/mark-paths.ts';
import { PACKAGE_ROOT } from '../src/copy/copy.ts';
import { ICON_SETS } from '../src/credits/sets.ts';

// D-350, D-476: an app that imports one icon bundles that icon only, with a real Vite build.
const CLOSE_PATH = 'M19.0068 5L5.00684 19';
const SEARCH_PATH = 'M18.2168 18.2178L21.9994 22.0004';

const work = mkdtempSync(join(tmpdir(), 'bq-icons-bundle-'));
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

async function bundle(code: string): Promise<string> {
  const entry = join(work, 'entry.ts');
  writeFileSync(entry, code);
  const output = (await build({
    configFile: false,
    logLevel: 'silent',
    root: work,
    plugins: [react()],
    build: {
      write: false,
      minify: false,
      lib: { entry, formats: ['es'], fileName: 'entry' },
      rolldownOptions: { external: [/^react($|\/)/] },
    },
  })) as Rolldown.RolldownOutput[];
  return output
    .flatMap((each) => each.output)
    .map((chunk) => (chunk.type === 'chunk' ? chunk.code : ''))
    .join('\n');
}

// Vite takes an absolute path with forward slashes on every system.
const from = (path: string) => join(PACKAGE_ROOT, path).replaceAll('\\', '/');

describe('the bundle of an app', () => {
  it('holds only the icons it imports', { timeout: 60_000 }, async () => {
    const code = await bundle(`export { CloseIcon } from ${JSON.stringify(from('src/index.ts'))};`);
    expect(code).toContain(CLOSE_PATH);
    expect(code).not.toContain(SEARCH_PATH);
    expect(code).not.toContain(MARK_INK);
    // No license notice rides along with an icon.
    for (const set of ICON_SETS) expect(code).not.toContain(set.notice.slice(0, 40));
  });
});
