// Characters of the two sides of an email address. The work starts from each `@` and goes outwards,
// so it is one pass over the text: a regex that starts at every letter and looks for a `@` after it
// goes over a long text again and again (docs/RULES.md CR-40).
const LOCAL = /[A-Za-z0-9._%+-]/;
// The domain right after a `@` (`y`: read from `lastIndex` only), up to its last character that is
// no dot: in `a@b.com.` the dot that ends a sentence is not a part of the address. A domain has no
// `@`, so the domains of all the `@` together are read once.
const DOMAIN = /[A-Za-z0-9.-]*[A-Za-z0-9-]/y;

/** Told of each value that is masked: where it starts and ends in the text before the masking. */
export type Told = (start: number, end: number) => void;

/** The text with every email address taken out, as `<email>`. */
export function maskEmails(text: string, told: Told = () => undefined): string {
  let result = '';
  let copiedTo = 0;
  for (const { index: at } of text.matchAll(/@/g)) {
    let start = at;
    // The local part goes back to a character of no address, or to the end of the address taken
    // out before it (whose last letters are characters of a local part too).
    while (start > copiedTo && LOCAL.test(text.charAt(start - 1))) start -= 1;
    DOMAIN.lastIndex = at + 1;
    const domain = DOMAIN.exec(text);
    if (start < at && domain !== null && domain[0].includes('.') && !domain[0].startsWith('.')) {
      result += `${text.slice(copiedTo, start)}<email>`;
      copiedTo = DOMAIN.lastIndex;
      told(start, copiedTo);
    }
  }
  return result + text.slice(copiedTo);
}
