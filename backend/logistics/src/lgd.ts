// The rows of an LGD report (D-528 rule 1): the Local Government Directory's downloads are HTML
// tables (one row a `<tr>`, one cell a `<td>` or `<th>`), the biggest 1.66 GB. This reads them as
// a stream, a row at a time, so a file of any size takes little memory. It never runs on the
// server: the laptop's `npm run location:prepare` uses it.

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** The text of a cell: its tags taken out, its entities decoded, its spaces made one. */
export function cellText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity: string, name: string) => {
      if (name.startsWith('#x') || name.startsWith('#X')) {
        return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
      }
      if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
      return NAMED[name.toLowerCase()] ?? entity;
    })
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}

const CELL = /<t([dh])\b[^>]*>([\s\S]*?)<\/t\1>/gi;

/** The cells of one row's HTML. */
export function cellsOf(row: string): string[] {
  const cells: string[] = [];
  for (const match of row.matchAll(CELL)) cells.push(cellText(match[2] ?? ''));
  return cells;
}

const ROW_START = /<tr[\s>]/gi;

/**
 * The rows of the HTML that the chunks make, each as its cells' text, in order; a row with no
 * text in any cell is left out. A report's table sits inside a layout table: the row is the one
 * that a `</tr>` ends, from the last `<tr` before it, so an outer row is never taken.
 */
export async function* tableRows(chunks: AsyncIterable<string>): AsyncGenerator<string[]> {
  let text = '';
  for await (const chunk of chunks) {
    text += chunk;
    let from = 0;
    for (;;) {
      const end = text.indexOf('</tr>', from);
      if (end < 0) break;
      const start = lastRowStart(text, from, end);
      from = end + '</tr>'.length;
      if (start < 0) continue;
      const cells = cellsOf(text.slice(start, end));
      if (cells.some((cell) => cell !== '')) yield cells;
    }
    // What is left is the start of a row that the next chunk ends.
    text = text.slice(from);
  }
}

function lastRowStart(text: string, from: number, end: number): number {
  ROW_START.lastIndex = from;
  let start = -1;
  for (;;) {
    const match = ROW_START.exec(text);
    if (match === null || match.index >= end) return start;
    start = match.index;
  }
}
