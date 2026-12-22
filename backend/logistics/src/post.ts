// India Post's list of post offices (D-540): LGD's reports leave out some pincodes, mostly of
// cities, and the list has them. It is a CSV of data.gov.in, one row an office. Like LGD's reports
// it is read as a stream, on the laptop only, by `npm run location:prepare`.

/** The list's name in the folder of a download, after LGD's six. */
export const POST_FILE = '7-post-pincodes.csv';

/** The list cannot be read: another file, or one cut short. */
export class PostListError extends Error {
  override name = 'PostListError';
}

/**
 * The rows of the CSV that the chunks make, each as its cells' text, in order; an empty line is
 * left out. A cell may be in quotes, with commas, line ends and doubled quotes in it.
 */
export async function* csvRows(chunks: AsyncIterable<string>): AsyncGenerator<string[]> {
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  // A quote inside a quoted cell: the cell's end, or the first of a doubled one.
  let sawQuote = false;
  for await (const chunk of chunks) {
    for (const char of chunk) {
      if (inQuotes && !sawQuote) {
        if (char === '"') sawQuote = true;
        else cell += char;
        continue;
      }
      if (sawQuote) {
        sawQuote = false;
        if (char === '"') {
          cell += '"';
          continue;
        }
        inQuotes = false;
      }
      if (char === '"' && cell === '') inQuotes = true;
      else if (char === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (char === '\n') {
        row.push(cell.trim());
        cell = '';
        if (row.some((text) => text !== '')) yield row;
        row = [];
      } else cell += char;
    }
  }
  if (inQuotes && !sawQuote) throw new PostListError('A quote is never closed.');
  row.push(cell.trim());
  if (row.some((text) => text !== '')) yield row;
}

/** A pincode of a place: one that starts with 9 is of the Army Postal Service. */
const PLACE_PINCODE = /^[1-8]\d{5}$/;

/** A name as its letters only, so that case, spaces and marks do not matter. */
const lettersOf = (text: string): string => text.toLowerCase().replace(/[^a-z]/g, '');

export interface PostList {
  /** The pincodes that a post office delivers to, each with its states' LGD codes. */
  pincodes: Map<string, Set<number>>;
  /** The rows left out: no pincode of a place, no delivery, or a state that LGD does not have. */
  skipped: number;
  /** The states' names that LGD does not have, in the list's order. */
  unknownStates: string[];
}

/** The list's pincodes. Its columns are found by their names: their order has changed before. */
export async function readPostList(
  rows: AsyncIterable<readonly string[]> | Iterable<readonly string[]>,
  states: Iterable<{ code: number; name: string }>,
): Promise<PostList> {
  const codes = new Map<string, number>();
  for (const { code, name } of states) codes.set(lettersOf(name), code);

  const pincodes = new Map<string, Set<number>>();
  const unknownStates = new Set<string>();
  let skipped = 0;
  let at: { pincode: number; state: number; delivery: number } | undefined;
  for await (const row of rows) {
    if (at === undefined) {
      const header = row.map(lettersOf);
      at = {
        pincode: header.indexOf('pincode'),
        state: header.indexOf('statename'),
        delivery: header.indexOf('delivery'),
      };
      if (Object.values(at).includes(-1)) {
        throw new PostListError('Its first row has no Pincode, StateName and Delivery columns.');
      }
      continue;
    }
    const pincode = row[at.pincode] ?? '';
    // "Non Delivery": an office that only sends. No address has its pincode.
    if (!PLACE_PINCODE.test(pincode) || !/^delivery$/i.test(row[at.delivery] ?? '')) {
      skipped += 1;
      continue;
    }
    const name = row[at.state] ?? '';
    const state = codes.get(lettersOf(name));
    if (state === undefined) {
      unknownStates.add(name);
      skipped += 1;
      continue;
    }
    const own = pincodes.get(pincode);
    if (own === undefined) pincodes.set(pincode, new Set([state]));
    else own.add(state);
  }
  if (pincodes.size === 0) throw new PostListError('It has no pincodes.');
  return { pincodes, skipped, unknownStates: [...unknownStates] };
}
