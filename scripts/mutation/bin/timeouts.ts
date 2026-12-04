// `node scripts/mutation/bin/timeouts.ts`: the timed-out mutants of the reports in reports/mutation,
// into reports/mutation/timeouts.json and, on GitHub Actions, the run's summary (D-472;
// docs/MUTATION_TIMEOUTS.md). The full run's workflow calls it after the run, also after a failure.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { REPORT_DIR } from '../src/stryker.ts';
import { collectTimeouts, timeoutsMarkdown } from '../src/timeouts.ts';

const reports = join(resolve(import.meta.dirname, '../../..'), REPORT_DIR);
const list = collectTimeouts(reports);

mkdirSync(reports, { recursive: true });
writeFileSync(join(reports, 'timeouts.json'), `${JSON.stringify(list, null, 2)}\n`);

const summary = process.env['GITHUB_STEP_SUMMARY'];
if (summary) appendFileSync(summary, timeoutsMarkdown(list));

console.log(
  `${String(list.timeouts.length)} timed-out mutant(s) in ${String(list.reported.length)} report(s): ${REPORT_DIR}/timeouts.json`,
);
