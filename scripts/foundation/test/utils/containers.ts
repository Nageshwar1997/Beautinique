import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import { ROOT } from '../../src/constants/paths.ts';
import { compose, composeProject, DEV_PROJECT } from '../../src/infra.ts';

const CLI = join(ROOT, 'scripts', 'foundation', 'bin', 'infra.ts');

/**
 * Removes what a test's own compose project started: its SSH tunnel, containers and volumes.
 * `infra:down` comes first, because only it closes the tunnel that `infra:up` opens when the containers
 * run on the secondary laptop. That ssh outlives the test: it holds the ports, so the next run stops at
 * "already taken", and on Windows it holds the folder it was started in, which then cannot be removed.
 */
export function removeProject(env: NodeJS.ProcessEnv): void {
  assert.notEqual(composeProject(env), DEV_PROJECT, 'a test never removes the development project');
  const down = spawnSync(process.execPath, [CLI, 'down'], { env, encoding: 'utf8' });
  compose(['--profile', '*', 'down', '--volumes'], { env });
  assert.equal(down.status, 0, `${down.stdout}\n${down.stderr}`);
}
