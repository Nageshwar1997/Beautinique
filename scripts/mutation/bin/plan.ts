// `node scripts/mutation/bin/plan.ts`: the plan job of the full run's workflow (mutation-full.yml,
// D-472). The `packages` input comes in through PACKAGES; the step's outputs `packages` and `sha` go
// to $GITHUB_OUTPUT (to the log when there is none).
import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { main } from '../src/plan.ts';

const root = resolve(import.meta.dirname, '../../..');

process.exitCode = main({
  env: process.env,
  git: (args) => {
    const result = spawnSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${result.stderr}`);
    return result.stdout;
  },
  log: (line) => {
    console.log(line);
  },
  output: (text) => {
    const file = process.env['GITHUB_OUTPUT'];
    if (file) appendFileSync(file, text);
    else process.stdout.write(text);
  },
});
