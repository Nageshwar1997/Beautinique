// `npm run apps:vercel`: every app's `vercel.json` from the one template (D-505). Run it after the
// template changes or a new app folder comes; CI fails while a committed file differs from it.
import { ROOT } from '../src/constants/paths.ts';
import { VERCEL_FILE, writeVercelFiles } from '../src/vercel-config.ts';

const results = writeVercelFiles(ROOT);
for (const { app, changed } of results) {
  console.log(`${changed ? 'written ' : 'same    '} frontend/${app}/${VERCEL_FILE}`);
}
if (results.length === 0) console.log('No app folder under frontend/ yet.');
