import { describe, expect, it } from 'vitest';

import { csvRows, PostListError, readPostList } from '../src/post.ts';

/** The rows of a text that comes in chunks of a size, as a stream gives it. */
async function rowsOf(text: string, size = text.length): Promise<string[][]> {
  async function* chunks(): AsyncGenerator<string> {
    for (let i = 0; i < text.length; i += size)
      yield await Promise.resolve(text.slice(i, i + size));
  }
  const rows: string[][] = [];
  for await (const row of csvRows(chunks())) rows.push(row);
  return rows;
}

describe('csvRows (D-540)', () => {
  const TEXT = [
    'OfficeName,Pincode,StateName',
    '"Haveli B.O","411001","MAHARASHTRA"',
    '"Fort, ""Old"" S.O"," 400001 ",""',
    '',
    '"Two\nlines",560001,KARNATAKA',
  ].join('\r\n');
  const ROWS = [
    ['OfficeName', 'Pincode', 'StateName'],
    ['Haveli B.O', '411001', 'MAHARASHTRA'],
    ['Fort, "Old" S.O', '400001', ''],
    ['Two\nlines', '560001', 'KARNATAKA'],
  ];

  it('reads quoted cells with commas, quotes and line ends, and leaves out empty lines', async () => {
    expect(await rowsOf(TEXT)).toEqual(ROWS);
    expect(await rowsOf(`${TEXT}\r\n`)).toEqual(ROWS);
    expect(await rowsOf('')).toEqual([]);
  });

  it('reads the same rows wherever a chunk ends', async () => {
    for (const size of [1, 2, 3, 7]) expect(await rowsOf(TEXT, size)).toEqual(ROWS);
  });

  it('takes a quoted cell at the very end, and refuses a quote that is never closed', async () => {
    expect(await rowsOf('a,"b"')).toEqual([['a', 'b']]);
    await expect(rowsOf('a,"b\nc,d\n')).rejects.toThrow(PostListError);
  });
});

const STATES = [
  { code: 27, name: 'Maharashtra' },
  { code: 29, name: 'Karnataka' },
  { code: 35, name: 'Andaman And Nicobar Islands' },
];
const HEADER = ['OfficeName', 'Pincode', 'OfficeType', 'Delivery', 'District', 'StateName'];
const office = (pincode: string, state: string, delivery = 'Delivery') => [
  'Office',
  pincode,
  'BO',
  delivery,
  'DISTRICT',
  state,
];

describe('readPostList (D-540)', () => {
  it('gives each pincode that an office delivers to, with its states', async () => {
    const list = await readPostList(
      [
        HEADER,
        office('560001', 'KARNATAKA', 'Non Delivery'),
        office('560001', 'KARNATAKA'),
        office('560001', 'KARNATAKA'),
        office('591201', 'KARNATAKA'),
        office('591201', 'MAHARASHTRA'),
        office('744101', 'ANDAMAN  AND NICOBAR ISLANDS'),
      ],
      STATES,
    );
    expect([...list.pincodes]).toEqual([
      ['560001', new Set([29])],
      ['591201', new Set([29, 27])],
      ['744101', new Set([35])],
    ]);
    expect(list).toMatchObject({ skipped: 1, unknownStates: [] });
  });

  it('leaves out what is no pincode of a place, and names the states LGD does not have', async () => {
    const list = await readPostList(
      [
        HEADER,
        office('411001', 'MAHARASHTRA'),
        // The Army Postal Service's, one made up, one cut short, one with no delivery at all.
        office('900099', 'MAHARASHTRA'),
        office('999999', 'MAHARASHTRA'),
        office('41100', 'MAHARASHTRA'),
        office('363002', 'MAHARASHTRA', 'Non Delivery'),
        office('500001', 'TELANGANA'),
        office('500002', 'TELANGANA'),
        office('500003', 'NA'),
        ['Office'],
      ],
      STATES,
    );
    expect([...list.pincodes.keys()]).toEqual(['411001']);
    expect(list.skipped).toBe(8);
    expect(list.unknownStates).toEqual(['TELANGANA', 'NA']);
  });

  it('finds its columns by their names, in any order and case', async () => {
    const list = await readPostList(
      [
        ['\ufeffstatename', 'delivery', 'pincode'],
        ['Karnataka', 'Delivery', '560001'],
      ],
      STATES,
    );
    expect([...list.pincodes.keys()]).toEqual(['560001']);
  });

  it('refuses another file, and a list with no pincode', async () => {
    await expect(readPostList([['<!DOCTYPE html>']], STATES)).rejects.toThrow(
      'Its first row has no Pincode, StateName and Delivery columns.',
    );
    await expect(readPostList([], STATES)).rejects.toThrow('It has no pincodes.');
    await expect(readPostList([HEADER], STATES)).rejects.toThrow('It has no pincodes.');
  });
});
