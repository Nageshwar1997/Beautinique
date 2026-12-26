import { maskEmails, type Told } from './utils/mask-emails.ts';

// What a log may never show, found by its shape (docs/security/SECURITY_REQUIREMENTS.md SR-077,
// SR-098). Each one has a fixed shape or starts with a fixed word, so none of them goes over the
// text again and again. A value that the end of the text cuts off is still one: `$` where a shape
// needs an end.
const PATTERNS: readonly (readonly [RegExp, string])[] = [
  // The value of a duplicate key error: only the index stays.
  [/dup key: \{[^}]*(?:\}|$)/g, 'dup key: { <value> }'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <token>'],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*|$)/g, '<token>'],
  // A GSTIN holds a PAN, so it comes first.
  [/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g, '<gstin>'],
  [/\b[A-Z]{3}[ABCFGHJKLPT][A-Z]\d{4}[A-Z]\b/g, '<pan>'],
  // An Indian mobile number: 10 digits from 6 to 9, with +91 or not, not a part of a longer number.
  [/(?<!\d)(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, '<phone>'],
];

const EMAIL = '<email>';

/** How much is read after the cut, to know a value that the cut goes through: the longest email. */
const ROOM = 320;

function maskOnce(text: string, maxLength: number): string {
  let masked = text.slice(0, maxLength + ROOM);
  // Where the cut is in `masked`: it moves with each value that is masked before it.
  let cut = maxLength;
  const mask = (replacement: string, run: (told: Told) => string): void => {
    let moved = cut;
    masked = run((start, end) => {
      if (start < cut) moved += replacement.length - (Math.min(end, cut) - start);
    });
    cut = moved;
  };

  mask(EMAIL, (told) => maskEmails(masked, told));
  for (const [pattern, replacement] of PATTERNS) {
    mask(replacement, (told) =>
      masked.replace(pattern, (value: string, start: number) => {
        told(start, start + value.length);
        return replacement;
      }),
    );
  }
  return masked.slice(0, Math.min(cut, maxLength));
}

/**
 * The first `maxLength` characters of the text, with emails, tokens, PAN, GSTIN, phone numbers and
 * the value of a duplicate key taken out: a value that the cut goes through is taken out whole, and
 * what is after the cut is never shown, however much shorter the masks make the text before it. The
 * result is never longer than `maxLength`, and no more than `maxLength + ROOM` characters are read,
 * so the work is bounded whatever the text is (docs/RULES.md CR-40).
 */
export function maskSensitiveText(text: string, maxLength: number): string {
  // Twice: the head of a longer number or word that the cut leaves can have a value's shape (10
  // digits of 11).
  return maskOnce(maskOnce(text, maxLength), maxLength);
}
