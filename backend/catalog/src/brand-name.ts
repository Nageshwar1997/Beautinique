/**
 * When two brands are the same one (D-552 rule 4): their letters and numbers are, whatever the case,
 * the spaces, the marks (a ™ too) and a Latin letter's accent. A vowel sign of an Indian script is
 * not an accent: without it the word is another one.
 */
export const brandNameKey = (name: string): string =>
  name
    // Before the next line, which would make the letters TM of a ™.
    .replaceAll(/[™℠®©]/g, '')
    .normalize('NFKD')
    .replaceAll(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]/gu, '');
