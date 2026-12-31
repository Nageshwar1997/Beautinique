// The laptop's command that closes a Seller account (D-554 rule 12): `npm run identity:close-account
// -- <email>` shows what goes, `--apply` closes it for good, and `--from <file>` is for live.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

import { systemClock } from '@beautinique/shared-clock';

import { closeAccount, closeArgsOf, closeRunId } from '../src/close-account.ts';

/** The email typed once more: by a person in a terminal, and by nothing else. */
async function ask(question: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('--apply asks for the email once more: run it in a terminal.');
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
}

try {
  const { command, target } = closeArgsOf(process.argv.slice(2), {
    readFile: (path) => readFileSync(path, 'utf8'),
  });
  console.log(`identity (${target.where}): close-account${command.apply ? '' : ', only shown'}`);
  await closeAccount(command, target, {
    clock: systemClock,
    owner: closeRunId(),
    say: (line) => {
      console.log(`  ${line}`);
    },
    ask,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
