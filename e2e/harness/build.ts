// `npm run test:e2e`'s first step: the gateway and the apps' packages with turbo, then each app's
// build with the laptop's gateway in place of Render's (its `/wake` and the CSP's), into e2e/dist.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { APP_PORTS, GATEWAY_ORIGIN, ROOT, buildOf } from './setup.ts';

// The tools' own scripts, run by this node with no shell: `^` of a turbo filter stays as it is.
const TURBO = join(ROOT, 'node_modules', 'turbo', 'bin', 'turbo');
const VITE = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

function run(tool: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(process.execPath, [tool, ...args], { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${tool} ${args.join(' ')} failed`);
}

const apps = Object.keys(APP_PORTS);
run(
  TURBO,
  [
    'run',
    'build',
    '--filter=@beautinique/service-gateway',
    ...apps.map((app) => `--filter=@beautinique/app-${app}^...`),
  ],
  ROOT,
);
for (const app of apps) {
  run(VITE, ['build', '--outDir', buildOf(app), '--emptyOutDir'], join(ROOT, 'frontend', app), {
    ...process.env,
    BQ_GATEWAY_ORIGIN: GATEWAY_ORIGIN,
  });
}
