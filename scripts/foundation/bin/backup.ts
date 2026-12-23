// The backup of live's databases and its restore on the laptop (docs/OPERATIONS.md §6, D-543). Only the
// owner runs them against live, in a terminal, with this laptop's own Docker picked (D-462).
//   npm run backup -- --from <file>        reads every live cluster into backups/
//   npm run backup:restore [-- <backup>]   restores the newest (or the named) backup here and checks it
//       --keep    leaves the restored MongoDB and gateway running    --clean   takes them away
//   npm run backup:key [-- <id>]           a new key pair, once
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

import {
  generateSealingKeyPair,
  parseOpeningKey,
} from '../../../packages/backend/crypto/src/break-glass.ts';
import { backupConfigOf, clusterNamesOf, PUBLIC_KEY } from '../src/backup/clusters.ts';
import { createBackup, type Checkout } from '../src/backup/create.ts';
import { createDrill, RESTORE_PROJECT, restoreUri } from '../src/backup/drill.ts';
import { BackupError, MANIFEST_FILE, openDataKey, sha256Of } from '../src/backup/files.ts';
import { assertLocalDocker } from '../src/backup/guard.ts';
import { opsNoteOf } from '../src/backup/note.ts';
import { restoreBackup } from '../src/backup/restore.ts';
import {
  BACKUPS,
  findBackup,
  recentBackup,
  recordRun,
  type RunRecord,
} from '../src/backup/store.ts';
import { askHidden, clearTerminal, confirmed, needTerminal } from '../src/backup/terminal.ts';
import { ROOT } from '../src/constants/paths.ts';
import { dockerIsRunning } from '../src/infra.ts';
import { blueprintVars } from '../src/memory-measure.ts';
import { dockerEndpoint } from '../src/remote-infra.ts';

const say = (line: string): void => {
  console.log(line);
};

function git(args: string[]): string {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) throw new BackupError(`git ${args[0] ?? ''} failed.`);
  return result.stdout.trim();
}
const checkoutOf = (): Checkout => ({
  commit: git(['rev-parse', 'HEAD']),
  dirty: git(['status', '--porcelain']) !== '',
});

/** Runs a command and keeps its line in backups/runs.jsonl, whether it is done or it failed. */
async function kept(
  command: RunRecord['command'],
  commit: string,
  work: () => Promise<{ backup: string; note: string }>,
): Promise<void> {
  const at = new Date().toISOString();
  try {
    const { backup, note } = await work();
    recordRun(BACKUPS, { at, command, result: 'done', backup, commit, note });
  } catch (error) {
    const [first = ''] = (error instanceof BackupError ? error.message : 'not expected').split(
      '\n',
    );
    recordRun(BACKUPS, { at, command, result: 'failed', commit, note: first });
    throw error;
  }
}

async function create(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { from: { type: 'string' } } });
  if (values.from === undefined || values.from === '') {
    throw new BackupError('Usage: npm.cmd run backup -- --from <file>   the private .env.backup');
  }
  assertLocalDocker(dockerEndpoint());
  needTerminal();
  const { clusters, key } = backupConfigOf(
    readFileSync(values.from, 'utf8'),
    basename(values.from),
    clusterNamesOf(blueprintVars()),
  );
  const recent = recentBackup(BACKUPS, new Date());
  if (recent !== undefined) {
    say(`The last backup is of ${recent}: a free cluster gives 10 GB in 7 days, Render's own too.`);
    if (!(await confirmed('Another whole backup now?'))) return;
  }
  const checkout = checkoutOf();
  await kept('backup', checkout.commit, async () => {
    const made = await createBackup({ dir: BACKUPS, clusters, key, checkout, say });
    const { day, note } = opsNoteOf(made.manifest, made.manifestHash);
    say(`\nDone: ${made.path}`);
    if (made.removed.length > 0) say(`Older ones taken away: ${made.removed.join(', ')}`);
    say("\nNow on Master's Ops page, under Last backup:");
    say(`  Day of the backup: ${day}`);
    say(`  Note: ${note}`);
    say("\nThen take this laptop's IP out of each Atlas project, if it does not end by itself.");
    return { backup: made.manifest.id, note };
  });
}

async function restore(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { keep: { type: 'boolean' }, clean: { type: 'boolean' } },
  });
  assertLocalDocker(dockerEndpoint());
  if (!dockerIsRunning()) throw new BackupError("This laptop's Docker does not answer: start it.");
  const drill = createDrill(say);
  if (values.clean === true) {
    drill.clean();
    say('The restored containers and their data are gone.');
    return;
  }
  needTerminal();
  const { folder, manifest } = findBackup(BACKUPS, positionals[0]);
  say(`The backup ${manifest.id}, of the commit ${manifest.commit.slice(0, 8)}.`);
  const hash = sha256Of(readFileSync(join(folder, MANIFEST_FILE)));
  say(`Its manifest is ${hash}: this backup's own note for the Ops page must have the same.`);
  const text = await askHidden(
    `The private key ${manifest.keyId}: from the password manager (not shown): `,
  );
  const commit = git(['rev-parse', 'HEAD']);
  await kept('restore', commit, async () => {
    const key = parseOpeningKey(text);
    // A wrong key is known now, not after the image's build.
    openDataKey(manifest, key).fill(0);
    // Restored data is open data: no Ctrl+C, a second one either, ends the command before it is gone.
    let leaving = false;
    const takeAway = (): void => {
      leaving = true;
      say('Taking the restored containers and their data away: a moment, please.');
      try {
        drill.clean();
        say('They are gone.');
      } catch (error) {
        console.error(`\n${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
      }
    };
    const stopped = (): void => {
      if (leaving) return;
      takeAway();
      const at = new Date().toISOString();
      const note = 'stopped with Ctrl+C';
      recordRun(BACKUPS, { at, command: 'restore', result: 'failed', commit, note });
      process.exit(130);
    };
    process.on('SIGINT', stopped);
    let whole = false;
    try {
      drill.clean();
      drill.build();
      drill.start();
      const restored = await restoreBackup({ folder, manifest, key, uri: restoreUri(), say });
      await drill.smoke(manifest);
      say('The smoke passed: the gateway works on the restored data.');
      whole = true;
      const note = `${String(restored.collections)} collections, ${String(restored.documents)} documents, ${String(restored.auditDays)} audit days, smoke passed`;
      say(`\nThe backup ${manifest.id} is whole: ${note}.`);
      return { backup: manifest.id, note };
    } finally {
      if (whole && values.keep === true) {
        say(`Kept (${RESTORE_PROJECT}). Take it away with: npm.cmd run backup:restore -- --clean`);
      } else takeAway();
      process.off('SIGINT', stopped);
    }
  });
}

async function newKey(args: string[]): Promise<void> {
  const { positionals } = parseArgs({ args, allowPositionals: true });
  needTerminal();
  const pair = generateSealingKeyPair(positionals[0] ?? 'b1');
  say('The private key. Keep it in the password manager and in one offline copy, nowhere else:\n');
  say(pair.privateKey);
  const back = await askHidden('\nNow paste it back from the password manager (not shown): ');
  clearTerminal();
  if (back !== pair.privateKey) {
    throw new BackupError('That is not the key: nothing was made. Run the command again.');
  }
  say('The password manager has the private key. The public key, for the .env.backup file:\n');
  say(`${PUBLIC_KEY}=${pair.publicKey}`);
}

const COMMANDS: Readonly<Record<string, (args: string[]) => Promise<void>>> = {
  create,
  restore,
  key: newKey,
};

try {
  const [name = '', ...args] = process.argv.slice(2);
  const command = COMMANDS[name];
  if (command === undefined) throw new BackupError('Usage: backup.ts create|restore|key');
  await command(args);
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
