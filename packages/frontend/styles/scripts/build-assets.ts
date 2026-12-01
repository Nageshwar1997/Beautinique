// Runs after tsdown in `npm run build`: writes dist/theme.css from the tokens, and the subset fonts
// with their licenses to dist/fonts/ (docs/tasks/03-frontend-kit/TASK.md §3.1).
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { buildThemeCss } from '../src/build/css.ts';
import { licensePath, fontPath } from '../src/build/font-specs.ts';
import { buildFonts } from '../src/build/fonts.ts';

const packageDir = join(import.meta.dirname, '..');
const dist = join(packageDir, 'dist');

async function write(path: string, content: string | Uint8Array): Promise<void> {
  const target = join(dist, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, content);
}

await write('theme.css', buildThemeCss());
for (const font of await buildFonts(join(packageDir, 'fonts', 'source'))) {
  await write(fontPath(font.spec), font.woff2);
  await write(licensePath(font.spec), font.license);
  console.log(`${fontPath(font.spec)}: ${String(font.woff2.byteLength)} bytes`);
}
