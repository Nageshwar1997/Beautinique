import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { locationFileSchema } from '@beautinique/shared-contracts';
import { afterAll, describe, expect, it } from 'vitest';

import { POST_FILE } from '../src/post.ts';
import { LGD_FILES, prepareLocationFile, primaryOf, type LocationReports } from '../src/prepare.ts';
import { reportHtml } from './utils/lgd-report.ts';

// Made-up rows in the columns of LGD's reports (D-528 rule 1): two states, three districts, four
// sub-districts; their names and codes are only for the tests.
const STATES = [
  ['S.No.', 'State Code', 'State Version', 'State Name(In English)', 'State Name (In Local)'],
  ['1', '27', '1', 'Maharashtra', 'Maharashtra'],
  ['2', '29', '1', 'Karnataka', 'Karnataka'],
];
const DISTRICTS = [
  ['S.No.', 'State Code', 'State Name (In English)', 'District Code', 'District Name (In English)'],
  ['1', '27', 'Maharashtra', '490', 'Pune'],
  ['2', '27', 'Maharashtra', '491', 'Satara'],
  ['3', '29', 'Karnataka', '560', 'Belagavi'],
];
const SUB_DISTRICTS = [
  [
    'S.No.',
    'State Code',
    'State Name',
    'District Code',
    'District Name',
    'Sub-district Code',
    'Version',
    'Sub-district Name',
  ],
  ['1', '27', 'Maharashtra', '490', 'Pune', '4185', '1', 'Haveli'],
  ['2', '27', 'Maharashtra', '490', 'Pune', '4186', '1', 'Mulshi'],
  // A serial with a comma, as a long report writes it.
  ['1,000', '27', 'Maharashtra', '491', 'Satara', '4200', '1', 'Wai'],
  ['1001', '29', 'Karnataka', '560', 'Belagavi', '5600', '1', 'Chikodi'],
];
const village = (state: string, subDistrict: string, code: string, pincode: string) => [
  state,
  'State',
  '490',
  'District',
  subDistrict,
  'Sub-district',
  code,
  `Village ${code}`,
  pincode,
];
const VILLAGES = [
  [
    'State Code',
    'State Name',
    'District Code',
    'District Name',
    'SubDistrict Code',
    'SubDistrict Name',
    'Village Code',
    'Village Name',
    'Pincode',
  ],
  // 412108: two in Mulshi, one in Haveli; the same village twice is one.
  village('27', '4186', '100001', '412108'),
  village('27', '4186', '100002', '412108'),
  village('27', '4186', '100002', '412108'),
  village('27', '4185', '100003', '412108'),
  // 412801: one each in Haveli and Wai: the lower code is its primary.
  village('27', '4200', '100004', '412801'),
  village('27', '4185', '100005', '412801'),
  // 591201: across the border, in Karnataka's Chikodi and Maharashtra's Haveli.
  village('29', '5600', '100006', '591201'),
  village('27', '4185', '100007', '591201'),
  // Not a pincode, and a page's header again.
  village('27', '4185', '100008', '012345'),
  [
    'State Code',
    'State Name',
    'District Code',
    'District Name',
    'SubDistrict Code',
    'SubDistrict Name',
    'Village Code',
    'Village Name',
    'Pincode',
  ],
];
const URBAN = [
  [
    'State Code',
    'State Name',
    'Localbody Code',
    'Localbody Name',
    'Localbody Type Name',
    'Pincode',
  ],
  // 411001: only of Pune's corporation, whose coverage is in two sub-districts.
  ['27', 'Maharashtra', '250001', 'Pune', 'Municipal Corporation', '411001'],
  ['27', 'Maharashtra', '250002', 'Pimpri', 'Municipal Corporation', '411001'],
  // 411099: a body with no sub-district in its coverage: no mapping.
  ['27', 'Maharashtra', '250003', 'Cantonment', 'Cantonment Board', '411099'],
  // 412108 has villages too: those decide.
  ['27', 'Maharashtra', '250001', 'Pune', 'Municipal Corporation', '412108'],
];
const cover = (serial: string, body: string, subDistrict: string, villageCode: string) => [
  serial,
  'Maharashtra',
  body,
  'Body',
  '000000',
  '490',
  'Pune',
  subDistrict,
  subDistrict === '&#xa0;' ? '&#xa0;' : 'Sub-district',
  villageCode,
  villageCode === '&#xa0;' ? '&#xa0;' : `Village ${villageCode}`,
];
const COVERAGE = [
  [
    'S.No',
    'State Name (In English)',
    'Localbody Code',
    'Localbody Name (In English)',
    'Census 2011 Code',
    'District Code',
    'District Name (In English)',
    'Subdistrict Code',
    'Subdistrict Name (In English)',
    'Village Code',
    'Village Name (In English)',
  ],
  cover('1', '250001', '4185', '200001'),
  cover('2', '250001', '4185', '200002'),
  cover('3', '250002', '4186', '200003'),
  cover('4', '250002', '4186', '200004'),
  // Mulshi with no village of its own: in the coverage, with none.
  cover('5', '250001', '4186', '&#xa0;'),
  cover('6', '250003', '&#xa0;', '&#xa0;'),
];
// India Post's list (D-540), one row an office. 411001 is in LGD's reports too: those decide.
const POST = [
  ['OfficeName', 'Pincode', 'Delivery', 'StateName'],
  ['Pune H.O', '411001', 'Delivery', 'KARNATAKA'],
  ['Belha S.O', '412410', 'Delivery', 'MAHARASHTRA'],
  ['Ane B.O', '412410', 'Delivery', 'MAHARASHTRA'],
  ['Border B.O', '416001', 'Delivery', 'KARNATAKA'],
  ['Border S.O', '416001', 'Delivery', 'MAHARASHTRA'],
  ['Counter S.O', '416002', 'Non Delivery', 'MAHARASHTRA'],
];
const csv = (rows: readonly (readonly string[])[]) =>
  rows.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\r\n');

const arrays = (): LocationReports => ({
  states: STATES,
  districts: DISTRICTS,
  subDistricts: SUB_DISTRICTS,
  villages: VILLAGES,
  urban: URBAN,
  coverage: COVERAGE.map((row) => row.map((cell) => (cell === '&#xa0;' ? '' : cell))),
  post: POST,
});

describe('primaryOf (D-528 rule 4)', () => {
  it('is the sub-district with the most villages, the lower code on a tie', () => {
    expect(primaryOf([])).toBeNull();
    expect(
      primaryOf([
        { code: 9, villages: 1 },
        { code: 8, villages: 3 },
        { code: 7, villages: 2 },
      ]),
    ).toBe(8);
    expect(
      primaryOf([
        { code: 9, villages: 2 },
        { code: 4, villages: 2 },
        { code: 6, villages: 2 },
      ]),
    ).toBe(4);
    expect(
      primaryOf([
        { code: 9, villages: 0 },
        { code: 4, villages: 0 },
      ]),
    ).toBe(4);
  });
});

describe('prepareLocationFile (D-528 rules 1 and 4)', () => {
  it('makes the file of a download, each pincode with its sub-districts and primary', async () => {
    const { file, report } = await prepareLocationFile(arrays(), '2026-11-22');
    expect(locationFileSchema.parse(file)).toEqual(file);
    expect(file.states).toEqual([
      { code: 27, name: 'Maharashtra' },
      { code: 29, name: 'Karnataka' },
    ]);
    expect(file.districts.map(({ code }) => code)).toEqual([490, 491, 560]);
    expect(file.subDistricts).toEqual([
      { code: 4185, name: 'Haveli', districtCode: 490 },
      { code: 4186, name: 'Mulshi', districtCode: 490 },
      { code: 4200, name: 'Wai', districtCode: 491 },
      { code: 5600, name: 'Chikodi', districtCode: 560 },
    ]);
    expect(file.pincodes).toEqual([
      {
        pincode: '411001',
        states: [27],
        subDistricts: [
          { code: 4185, villages: 2 },
          { code: 4186, villages: 2 },
        ],
        primary: 4185,
      },
      { pincode: '411099', states: [27], subDistricts: [], primary: null },
      {
        pincode: '412108',
        states: [27],
        subDistricts: [
          { code: 4185, villages: 1 },
          { code: 4186, villages: 2 },
        ],
        primary: 4186,
      },
      { pincode: '412410', states: [27], subDistricts: [], primary: null },
      {
        pincode: '412801',
        states: [27],
        subDistricts: [
          { code: 4185, villages: 1 },
          { code: 4200, villages: 1 },
        ],
        primary: 4185,
      },
      { pincode: '416001', states: [27, 29], subDistricts: [], primary: null },
      {
        pincode: '591201',
        states: [27, 29],
        subDistricts: [
          { code: 4185, villages: 1 },
          { code: 5600, villages: 1 },
        ],
        primary: 4185,
      },
    ]);
    expect(report).toEqual({
      states: 2,
      districts: 3,
      subDistricts: 4,
      villagePincodes: 3,
      urbanPincodes: 2,
      postPincodes: 2,
      nearPincodes: 0,
      noState: [],
      unknownStates: [],
      unmapped: 3,
      review: 4,
      twoStates: 2,
      skipped: {
        states: 1,
        districts: 1,
        subDistricts: 1,
        villages: 3,
        urban: 1,
        coverage: 1,
        post: 1,
      },
    });
  });

  it('gives a pincode with no state in the list the state of the nearest ones', async () => {
    const reports = arrays();
    const { file, report } = await prepareLocationFile(
      {
        ...reports,
        post: [
          ...POST,
          // Near 412410, near 416001 of two states, in LGD's reports, and near none.
          ['Belha NDC', '412411', 'Delivery', 'NA'],
          ['Border NDC', '416009', 'Delivery', 'NA'],
          ['Haveli NDC', '412108', 'Delivery', 'NA'],
          ['Agartala NDC', '799001', 'Delivery', 'NA'],
          // Near 799001 only, whose own state is not known.
          ['Agartala S.O', '799002', 'Delivery', 'NA'],
        ],
      },
      '2026-11-22',
    );
    expect(locationFileSchema.parse(file)).toEqual(file);
    const rowsOf = (...codes: string[]) =>
      file.pincodes.filter(({ pincode }) => codes.includes(pincode));
    expect(rowsOf('412411', '416009')).toEqual([
      { pincode: '412411', states: [27], subDistricts: [], primary: null },
      { pincode: '416009', states: [27, 29], subDistricts: [], primary: null },
    ]);
    expect(rowsOf('412108')).toMatchObject([{ primary: 4186 }]);
    expect(rowsOf('799001', '799002')).toEqual([]);
    expect(report).toMatchObject({
      postPincodes: 4,
      nearPincodes: 2,
      noState: ['799001', '799002'],
      unknownStates: [],
    });
  });

  it('lists a sub-district’s state with its pincode, though a row gives another', async () => {
    const reports = arrays();
    const { file } = await prepareLocationFile(
      { ...reports, villages: [village('29', '4185', '300001', '590001')], urban: [] },
      '2026-11-22',
    );
    expect(file.pincodes.filter(({ pincode }) => pincode === '590001')).toEqual([
      {
        pincode: '590001',
        states: [27, 29],
        subDistricts: [{ code: 4185, villages: 1 }],
        primary: 4185,
      },
    ]);
  });
});

describe('npm run location:prepare (D-528 rule 1)', () => {
  const root = mkdtempSync(join(tmpdir(), 'bq-location-prepare-'));
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const bin = join(import.meta.dirname, '..', 'bin', 'location-prepare.ts');
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', cwd: root });

  /** A download's folder: LGD's six reports, and India Post's list where its text is given. */
  const download = (date: string, post?: string, villages = VILLAGES): string => {
    const folder = join(root, date);
    mkdirSync(folder);
    const tables = {
      states: STATES,
      districts: DISTRICTS,
      subDistricts: SUB_DISTRICTS,
      villages,
      urban: URBAN,
      coverage: COVERAGE,
    };
    for (const [kind, name] of Object.entries(LGD_FILES)) {
      writeFileSync(join(folder, name), reportHtml(kind, tables[kind as keyof typeof tables]));
    }
    if (post !== undefined) writeFileSync(join(folder, POST_FILE), post);
    return folder;
  };

  it('reads a folder of the reports and the list, and writes the file with its counts', () => {
    const folder = download('2026-11-22', csv(POST));
    const result = run(folder);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "Pincodes       7 (3 with villages, 2 of municipal bodies only, 2 of India Post's list only)",
    );
    expect(result.stdout).toContain('No mapping     3');
    expect(result.stdout).not.toContain('not in LGD');
    expect(result.stdout).not.toContain('no state');
    expect(result.stdout).toContain('Needs a look   4 (more than one sub-district)');
    const file = locationFileSchema.parse(
      JSON.parse(readFileSync(join(folder, 'location-master-2026-11-22.json'), 'utf8')),
    );
    expect(file.downloadedOn).toBe('2026-11-22');
    expect(file.pincodes).toHaveLength(7);

    const out = join(root, 'elsewhere.json');
    expect(run(folder, '--out', out).status).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(file);
  });

  it('stops on a folder that is not a download, or a report that is missing', () => {
    expect(run().stderr).toContain('Usage: npm run location:prepare');
    const named = join(root, 'lgd');
    mkdirSync(named);
    expect(run(named).stderr).toContain('named by the date of its download');
    const empty = join(root, '2026-11-23');
    mkdirSync(empty);
    expect(run(empty).stderr).toContain('1-states.htm is not in');
  });

  // Without the list the import would retire its pincodes, those an Admin has mapped too (D-540).
  it('stops without the list of India Post, or on another file in its name', () => {
    const without = run(download('2026-11-25'));
    expect(without.status).toBe(1);
    expect(without.stderr).toContain('7-post-pincodes.csv is not in');

    const page = download('2026-11-26', '<!DOCTYPE html>\n<title>Not found</title>\n');
    const wrong = run(page);
    expect(wrong.status).toBe(1);
    expect(wrong.stderr).toContain("7-post-pincodes.csv is not India Post's list. Its first row");
    expect(existsSync(join(page, 'location-master-2026-11-26.json'))).toBe(false);
  });

  it('names the states of the list that LGD does not have', () => {
    const rows = [...POST, ['Port Blair H.O', '744101', 'Delivery', 'ANDAMAN']];
    const result = run(download('2026-11-27', csv(rows)));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("States of India Post's list not in LGD: ANDAMAN");
  });

  it('says which pincodes had no state in the list', () => {
    const rows = [
      ...POST,
      ['Belha NDC', '412411', 'Delivery', 'NA'],
      ['Agartala NDC', '799001', 'Delivery', 'NA'],
    ];
    const result = run(download('2026-11-28', csv(rows)));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("With no state in India Post's list: 1,");
    expect(result.stdout).toContain('Left out, with no state and no pincode near: 799001');
    expect(result.stdout).not.toContain('not in LGD');
  });

  it('stops on a file the server would refuse, and writes nothing', () => {
    const lost = [...VILLAGES, village('27', '9999', '100009', '413001')];
    const folder = download('2026-11-24', csv(POST), lost);
    const result = run(folder);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('pincodes 413001: Its sub-district 9999 is not in the file.');
    expect(existsSync(join(folder, 'location-master-2026-11-24.json'))).toBe(false);
  });
});
