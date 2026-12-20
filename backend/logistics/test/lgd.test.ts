import { describe, expect, it } from 'vitest';

import { cellsOf, cellText, tableRows } from '../src/lgd.ts';
import { reportHtml } from './utils/lgd-report.ts';

/** The text as a stream gives it: in chunks of a size. */
function* chunksOf(text: string, size: number): Generator<string> {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size);
}

async function* streamed(chunks: Iterable<string>): AsyncGenerator<string> {
  for (const chunk of chunks) yield await Promise.resolve(chunk);
}

async function collect(rows: AsyncIterable<string[]>): Promise<string[][]> {
  const all: string[][] = [];
  for await (const row of rows) all.push(row);
  return all;
}

describe('cellText', () => {
  it('takes the tags out, decodes the entities and makes the spaces one', () => {
    expect(cellText('<div style=" text-align:center;">\n  Jammu &amp; Kashmir </div>')).toBe(
      'Jammu & Kashmir',
    );
    expect(cellText('&#xa0;')).toBe('');
    expect(cellText('A&#160;B&nbsp;C &lt;D&gt; &quot;E&quot; &apos;F&#39;')).toBe(
      'A B C <D> "E" \'F\'',
    );
    expect(cellText('Vill&eacute;')).toBe('Vill&eacute;');
  });
});

describe('cellsOf', () => {
  it('reads the cells of a row, header or data', () => {
    expect(cellsOf('<tr><th class="a">S.No.</th><td><div>1</div></td><TD>x</TD></tr>')).toEqual([
      'S.No.',
      '1',
      'x',
    ]);
  });
});

describe('tableRows', () => {
  const rows = [
    ['S.No.', 'State Code', 'State Name'],
    ['1', '35', 'Andaman And Nicobar Islands'],
    ['1,000', '28', 'Andhra &amp; Pradesh'],
    ['&#xa0;', '&#xa0;', '&#xa0;'],
    ['3', '12', 'Arunachal Pradesh'],
  ];
  const html = reportHtml('List Of All States', rows);
  const expected = [
    ['S.No.', 'State Code', 'State Name'],
    ['1', '35', 'Andaman And Nicobar Islands'],
    ['1,000', '28', 'Andhra & Pradesh'],
    ['3', '12', 'Arunachal Pradesh'],
  ];

  it('reads the data table’s rows, never the layout table’s, and leaves the empty ones out', async () => {
    expect(await collect(tableRows(streamed(chunksOf(html, html.length))))).toEqual(expected);
  });

  it('reads the same rows however the stream cuts the text', async () => {
    for (const size of [1, 2, 3, 5, 7, 64, 333]) {
      expect(await collect(tableRows(streamed(chunksOf(html, size))))).toEqual(expected);
    }
  });

  it('reads many rows with little held back', async () => {
    const many = reportHtml('Pincodes', [
      ['State Code', 'Pincode'],
      ...Array.from({ length: 20_000 }, (_, i) => ['27', String(400_000 + i)]),
    ]);
    const all = await collect(tableRows(streamed(chunksOf(many, 1 << 16))));
    expect(all).toHaveLength(20_001);
    expect(all.at(-1)).toEqual(['27', '419999']);
  });
});
