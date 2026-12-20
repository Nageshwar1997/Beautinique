// `npm run ops:weekly`: the weekly check (docs/OPERATIONS.md §9, D-526), on the laptop, once a week.
// The owner types each number off its provider's dashboard and answers each look; the day's record
// goes into the git-ignored `weekly-check/records.json`. A number at 70% of its limit or a look
// answered no makes the exit code 1.
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

import { ROOT } from '../src/constants/paths.ts';
import { RECORDS_PATH, weeklyCheck, weeklyText } from '../src/weekly-check.ts';

if (!process.stdin.isTTY) {
  console.error('The weekly check asks its questions on a terminal: run it in one.');
  process.exit(1);
}

const path = join(ROOT, RECORDS_PATH);
const rl = createInterface({ input: process.stdin, output: process.stdout });
try {
  const result = await weeklyCheck({ ask: (question) => rl.question(question), path });
  console.log('');
  for (const line of weeklyText(result)) console.log(line);
  console.log('');
  console.log(`Kept in ${RECORDS_PATH}.`);
  process.exitCode = result.lines.some((line) => line.act) || result.noes.length > 0 ? 1 : 0;
} finally {
  rl.close();
}
