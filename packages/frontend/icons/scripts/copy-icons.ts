// `npm run icons:copy -w @beautinique/frontend-icons`: copies the icons of src/copy/icon-list.ts
// from their sets, checked (D-350, D-476), writes their files and takes out the icon files no
// longer in the list. Review the diff and commit it; a test fails while the files and the list
// disagree.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { copyIcons, ICONS_DIR, PACKAGE_ROOT } from '../src/copy/copy.ts';
import { CopyError } from '../src/copy/errors.ts';

try {
  const files = await copyIcons();
  for (const [path, source] of files) {
    const target = join(PACKAGE_ROOT, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, source);
  }
  const stale = readdirSync(join(PACKAGE_ROOT, ICONS_DIR)).filter(
    (file) => !files.has(`${ICONS_DIR}/${file}`),
  );
  for (const file of stale) rmSync(join(PACKAGE_ROOT, ICONS_DIR, file));
  const icons = files.size - 2;
  console.log(
    `Copied ${String(icons)} icons${stale.length > 0 ? `, took out ${stale.join(', ')}` : ''}. Review the diff, then commit it.`,
  );
} catch (error) {
  if (!(error instanceof CopyError)) throw error;
  console.error(`Icons not copied: ${error.message}`);
  process.exitCode = 1;
}
