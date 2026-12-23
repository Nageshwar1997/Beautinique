// The questions of the backup commands, on the owner's terminal only: a private key that is typed or
// pasted is never shown, and never comes from an argument, a file or an env key (docs/RULES.md
// SR-072, D-543).
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

import { BackupError } from './files.ts';

export function needTerminal(): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new BackupError('This command asks its questions on a terminal: run it in one.');
  }
}

export async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

export const confirmed = async (question: string): Promise<boolean> =>
  /^y(es)?$/i.test(await ask(`${question} (y/N) `));

/** Asks without showing what is typed or pasted. */
export async function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  const nowhere = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output: nowhere, terminal: true });
  try {
    return (await rl.question('')).trim();
  } finally {
    rl.close();
    process.stdout.write('\n');
  }
}

/** Clears the terminal and what it can scroll back to. */
export function clearTerminal(): void {
  process.stdout.write('\u001B[2J\u001B[3J\u001B[H');
}
