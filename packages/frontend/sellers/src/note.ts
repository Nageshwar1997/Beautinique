import { PERSON_NAME, SELLER_NOTE_MAX } from '@beautinique/shared-contracts';
import { string } from 'zod';

/** A note to the seller: one line of plain text, so a line break typed in it is a space. */
export const noteField = string()
  .transform((text) => text.trim().replace(/\s+/g, ' '))
  .pipe(
    string()
      .max(SELLER_NOTE_MAX, `The note is ${String(SELLER_NOTE_MAX)} characters or less.`)
      .regex(PERSON_NAME.letters, 'Type the note again: a hidden character came with it.'),
  );

export const NOTE_ASKED = 'Write what is wrong.';
