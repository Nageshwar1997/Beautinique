// `npm run mutation -- <package...> | --all` and `npm run mutation:changed` (D-472).
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';

import { Stryker } from '@stryker-mutator/core';

import { readTunnel, takenPorts } from '../../foundation/src/remote-infra.ts';
import { main } from '../src/cli.ts';
import type { MutantResult } from '../src/stryker.ts';

const root = resolve(import.meta.dirname, '../../..');

function git(args: string[]): string {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${result.stderr}`);
  return result.stdout;
}

// Stryker reads the folder it runs in and hands the environment to its test runner processes.
async function runStryker(
  cwd: string,
  options: Record<string, unknown>,
  env: Readonly<Record<string, string>>,
): Promise<MutantResult[]> {
  const before = process.cwd();
  const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  process.chdir(cwd);
  Object.assign(process.env, env);
  try {
    return await new Stryker(options).runMutationTest();
  } finally {
    process.chdir(before);
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
  }
}

process.exitCode = await main(process.argv.slice(2), {
  root,
  env: process.env,
  cpus: availableParallelism(),
  log: (line) => {
    console.log(line);
  },
  git,
  infra: (args, env) =>
    spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' }).status ?? 1,
  devTunnelOpen: async () => {
    const tunnel = readTunnel();
    return tunnel !== undefined && (await takenPorts(tunnel.ports)).length > 0;
  },
  runStryker,
});
