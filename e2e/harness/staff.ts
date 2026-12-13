// A staff person's side of the E2E (FL-3): the first Master by the owner's command, and an
// authenticator app that gives the codes the person would type.
import { execFileSync } from 'node:child_process';

import { totpCode, totpStep } from '@beautinique/backend-crypto';

import { ROOT } from './setup.ts';

/** Each app's name, as its pages say it. */
export const APP_NAMES: Readonly<Record<string, string>> = Object.freeze({ master: 'Master' });

/** The first Master, by `seed-master.ts`: its setup code, which the command shows once. */
export function seedMaster(email: string): string {
  const output = execFileSync(process.execPath, ['e2e/harness/seed-master.ts', email], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const token = /^Setup code \(shown once\): (\S+)$/m.exec(output)?.[1];
  if (token === undefined) throw new Error(`No setup code in:\n${output}`);
  return token;
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * The person's authenticator app. Identity takes a code of the step now, or one either side, and
 * never a step it already took (SR-011): so each code is of a step after the last one, waiting for
 * the clock when the next step is still too far ahead.
 */
export function authenticator(secret: string) {
  let last = Number.NEGATIVE_INFINITY;
  return {
    async next(): Promise<string> {
      const step = Math.max(last + 1, totpStep(Date.now()) - 1);
      while (step > totpStep(Date.now()) + 1) await sleep(1_000);
      last = step;
      return totpCode(secret, step);
    },
    /** A code no step near now has: a wrong code. */
    wrong(): string {
      const now = totpStep(Date.now());
      const near = new Set([-2, -1, 0, 1, 2].map((offset) => totpCode(secret, now + offset)));
      for (let offset = 10; ; offset += 1) {
        const code = totpCode(secret, now + offset);
        if (!near.has(code)) return code;
      }
    },
  };
}
