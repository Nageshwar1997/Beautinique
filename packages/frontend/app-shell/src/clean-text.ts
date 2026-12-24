// An app's error text before it leaves the browser (SR-099, D-505): cut to its length first, so the
// work is bounded whatever the text is (docs/RULES.md CR-40), then without what could name a person
// or open an account. Logs cleans it again on the server; this side keeps it out of the request too.

// Characters of the two sides of an email address. The work starts from each `@` and goes outwards,
// so it is one pass over the text (a regex that starts at every letter goes over it again and again).
const LOCAL = /[A-Za-z0-9._%+-]/;
// The domain right after a `@` (`y`: read from `lastIndex` only), up to its last character that is
// no dot, so the dot that ends a sentence is not a part of the address.
const DOMAIN = /[A-Za-z0-9.-]*[A-Za-z0-9-]/y;

/** The text with every email address taken out, as `<email>`. */
function maskEmails(text: string): string {
  let result = '';
  let copiedTo = 0;
  for (const { index: at } of text.matchAll(/@/g)) {
    let start = at;
    while (start > copiedTo && LOCAL.test(text.charAt(start - 1))) start -= 1;
    DOMAIN.lastIndex = at + 1;
    const domain = DOMAIN.exec(text);
    if (start < at && domain !== null && domain[0].includes('.') && !domain[0].startsWith('.')) {
      result += `${text.slice(copiedTo, start)}<email>`;
      copiedTo = DOMAIN.lastIndex;
    }
  }
  return result + text.slice(copiedTo);
}

// A run of letters, digits, `_` and `-` this long with both a letter and a digit is a token, a key
// or a setup token, not a word of the code (a long name has no digit).
const LONG_RUN = /[A-Za-z0-9_-]{20,}/g;
const tokenOrWord = (run: string): string =>
  /\d/.test(run) && /[A-Za-z]/.test(run) ? '<token>' : run;

// Each one has a fixed shape or starts with a fixed word, so none goes over the text again and again.
const PATTERNS: readonly (readonly [RegExp, string])[] = [
  // A URL keeps its path; its query and fragment can hold anything.
  [/(\bhttps?:\/\/[^\s?#]*)[?#][^\s]*/g, '$1'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <token>'],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '<token>'],
  // A recovery code (D-199): two groups of five.
  [/\b[A-Z0-9]{5}-[A-Z0-9]{5}\b/g, '<code>'],
  // An Indian mobile number: 10 digits from 6 to 9, with +91 or not, not a part of a longer number.
  [/(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, '<phone>'],
  // Six digits or more: a code of an email or an authenticator, or a number of a person.
  [/\d{6,}/g, '<number>'],
];

// How much is read after the cut, to know an address that the cut goes through: the longest one.
const ROOM = 320;
const PART_OF_ADDRESS = /[A-Za-z0-9._%+@-]/;

/**
 * The first `maxLength` characters. An address that the cut goes through is left out whole, its
 * half before the `@` too: without its end it has no address's shape, and no mask would find it.
 */
function cutText(text: string, maxLength: number): string {
  const inAddress = (index: number) => PART_OF_ADDRESS.test(text.charAt(index));
  if (!inAddress(maxLength)) return text.slice(0, maxLength);
  let start = maxLength;
  while (start > 0 && inAddress(start - 1)) start -= 1;
  let end = maxLength;
  while (end < maxLength + ROOM && inAddress(end)) end += 1;
  return text.slice(0, text.slice(start, end).includes('@') ? start : maxLength);
}

/**
 * The text cut to `maxLength` characters first, then with emails, URL queries, tokens, recovery
 * codes, phone numbers and long numbers taken out.
 */
export function cleanErrorText(text: string, maxLength: number): string {
  const masked = PATTERNS.reduce(
    (current, [pattern, replacement]) => current.replace(pattern, replacement),
    maskEmails(cutText(text, maxLength)).replace(LONG_RUN, tokenOrWord),
  );
  // A mask may make the text longer than the cut ("<number>" for six digits); it is cut again.
  return masked.slice(0, maxLength);
}
