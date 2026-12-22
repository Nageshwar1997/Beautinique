// `npm run location:prepare -- <LGD folder> [--out <file>]` (D-528 rule 1): LGD's six reports of
// one download (a folder named by its date, like `2026-11-22`), with India Post's list of pincodes
// beside them (D-540), become the import's JSON file for Master's Locations page. The file stays on
// the laptop, outside git; the villages and the municipal bodies stay out of it (D-022). It is
// checked as the server will check it before it is written.
import { createReadStream, existsSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import {
  LOCATION_PARTS_MAX,
  locationFileSchema,
  splitLocationFile,
} from '@beautinique/shared-contracts';

import { dryRun } from '../src/dry-run.ts';
import { tableRows } from '../src/lgd.ts';
import { csvRows, POST_FILE, PostListError } from '../src/post.ts';
import { LGD_FILES, prepareLocationFile, type LgdReports } from '../src/prepare.ts';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const USAGE = 'Usage: npm run location:prepare -- <LGD folder, named by its date> [--out <file>]';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const folderArg = args.find((arg, index) => !arg.startsWith('--') && args[index - 1] !== '--out');
const outAt = args.indexOf('--out');
if (folderArg === undefined || (outAt >= 0 && args[outAt + 1] === undefined)) fail(USAGE);
const folder = resolve(folderArg);
const downloadedOn = basename(folder);
if (!DATE.test(downloadedOn) || Number.isNaN(Date.parse(downloadedOn))) {
  fail(`The folder is named by the date of its download, like 2026-11-22: ${downloadedOn} is not.`);
}
// The list is not optional: an import retires every pincode that its file does not have.
for (const file of [...Object.values(LGD_FILES), POST_FILE]) {
  if (!existsSync(join(folder, file))) fail(`${file} is not in ${folder}.`);
}
const out = resolve(
  outAt >= 0 ? (args[outAt + 1] as string) : join(folder, `location-master-${downloadedOn}.json`),
);

const textOf = (file: string) =>
  createReadStream(join(folder, file), { encoding: 'utf8', highWaterMark: 1 << 20 });
const reports = Object.fromEntries(
  Object.entries(LGD_FILES).map(([kind, file]) => [kind, tableRows(textOf(file))]),
) as unknown as LgdReports;

const began = Date.now();
const { file, report } = await prepareLocationFile(
  { ...reports, post: csvRows(textOf(POST_FILE)) },
  downloadedOn,
).catch((error: unknown) => {
  if (error instanceof PostListError)
    fail(`${POST_FILE} is not India Post's list. ${error.message}`);
  throw error;
});

// The server's checks, here first: the schema of each row, and the rows against each other.
const parsed = locationFileSchema.safeParse(file);
if (!parsed.success) {
  const issues = parsed.error.issues
    .slice(0, 20)
    .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  fail(
    `The file is not right (${String(parsed.error.issues.length)} problems):\n${issues.join('\n')}`,
  );
}
const counts = {
  states: file.states.length,
  districts: file.districts.length,
  subDistricts: file.subDistricts.length,
  pincodes: file.pincodes.length,
};
const checked = dryRun(
  file,
  { states: new Map(), districts: new Map(), subDistricts: new Map(), pincodes: new Map() },
  counts,
);
if (checked.invalid > 0) {
  const errors = checked.errors.map(({ kind, key, message }) => `  ${kind} ${key}: ${message}`);
  fail(`The file has ${String(checked.invalid)} errors; the first:\n${errors.join('\n')}`);
}
const parts = splitLocationFile(file);
if (parts.length > LOCATION_PARTS_MAX) {
  fail(
    `The file is ${String(parts.length)} parts, more than the ${String(LOCATION_PARTS_MAX)} an import takes.`,
  );
}

const json = JSON.stringify(file);
writeFileSync(out, json);
const number = (value: number) => value.toLocaleString('en-IN');
console.log(
  `LGD download of ${downloadedOn}, read in ${String(Math.round((Date.now() - began) / 1000))} s`,
);
console.log(`  States         ${number(report.states)}`);
console.log(`  Districts      ${number(report.districts)}`);
console.log(`  Sub-districts  ${number(report.subDistricts)}`);
console.log(
  `  Pincodes       ${number(file.pincodes.length)} (${number(report.villagePincodes)} with villages, ${number(report.urbanPincodes)} of municipal bodies only, ${number(report.postPincodes)} of India Post's list only)`,
);
console.log(`  No mapping     ${number(report.unmapped)}`);
console.log(`  Needs a look   ${number(report.review)} (more than one sub-district)`);
console.log(`  In two states  ${number(report.twoStates)}`);
console.log(
  `  Rows left out  ${Object.entries(report.skipped)
    .map(([kind, skipped]) => `${kind} ${number(skipped)}`)
    .join(', ')} (page headers, rows with no code, offices that do not deliver)`,
);
if (report.nearPincodes > 0) {
  console.log(
    `  With no state in India Post's list: ${number(report.nearPincodes)}, each in the state of the pincodes nearest to it`,
  );
}
if (report.noState.length > 0) {
  console.log(`  Left out, with no state and no pincode near: ${report.noState.join(', ')}`);
}
if (report.unknownStates.length > 0) {
  console.log(`  States of India Post's list not in LGD: ${report.unknownStates.join(', ')}`);
}
console.log(
  `Wrote ${out}: ${number(Buffer.byteLength(json))} bytes, ${String(parts.length)} parts.`,
);
console.log('Keep it out of git. Import it on Master: Locations, Import.');
