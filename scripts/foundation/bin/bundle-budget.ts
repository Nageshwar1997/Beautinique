// `npm run apps:budget`: each built app's first load against its budget (DS-10.9, D-506). CI runs
// it after `npm run build`, and fails while an app is over.
import { bundleReports, kbText } from '../src/bundle-budget.ts';
import { ROOT } from '../src/constants/paths.ts';

const reports = bundleReports(ROOT);
for (const { app, js, css, budget } of reports) {
  console.log(
    `${app.padEnd(14)} JS ${kbText(js)} of ${kbText(budget.js)}, CSS ${kbText(css)} of ${kbText(budget.css)}`,
  );
}
const problems = reports.flatMap((report) => report.problems);
for (const problem of problems) console.error(problem);
if (reports.length === 0) console.log('No app folder under frontend/ yet.');
process.exitCode = problems.length > 0 ? 1 : 0;
