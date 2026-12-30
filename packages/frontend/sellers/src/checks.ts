import {
  SELLER_FORM_SECTIONS,
  SELLER_REJECT_REASONS,
  type SellerFormSection,
  type SellerRejectReason,
} from '@beautinique/shared-contracts';
import { strictObject, string, type input } from 'zod';

import { NOTE_ASKED, noteField } from './note.ts';
import { reasonWords } from './words.ts';

// What Seller Ops says of each part before the whole is answered (D-553 rule 5). It lives on the
// page alone: the server gets the answer, never a half of it.

/** The two answers to a part. */
export const RIGHT = 'right';
export const WRONG = 'wrong';

/** Why a part is sent back, in the words that the seller reads. */
export const reasonOptions = (section: SellerFormSection) =>
  SELLER_REJECT_REASONS[section].map((reason: SellerRejectReason) => ({
    value: reason,
    label: reasonWords(reason),
  }));

const check = strictObject({
  result: string(),
  reason: string().nullable(),
  note: noteField,
})
  .refine(({ result }) => result !== '', { path: ['result'], error: 'Say how this part looks.' })
  .refine(({ result, reason }) => result !== WRONG || reason !== null, {
    path: ['reason'],
    error: 'Choose what is wrong.',
  })
  .refine(({ result, reason, note }) => result !== WRONG || reason !== 'other' || note !== '', {
    path: ['note'],
    error: NOTE_ASKED,
  });

export const checksSchema = strictObject({
  business: check,
  brand: check,
  gst: check,
  contacts: check,
} satisfies Record<SellerFormSection, typeof check>);
export type Checks = input<typeof checksSchema>;

const untouched = () => ({ result: '', reason: null, note: '' });
export const noChecks = (): Checks => ({
  business: untouched(),
  brand: untouched(),
  gst: untouched(),
  contacts: untouched(),
});

/** How far the checking is: the parts looked at, and those that need a change. */
export function progressOf(checks: Checks) {
  const looked = SELLER_FORM_SECTIONS.filter((section) => checks[section].result !== '');
  const wrong = SELLER_FORM_SECTIONS.filter((section) => checks[section].result === WRONG);
  return {
    looked: looked.length,
    of: SELLER_FORM_SECTIONS.length,
    wrong,
    isDone: looked.length === SELLER_FORM_SECTIONS.length,
  };
}

export interface Problem {
  section: SellerFormSection;
  reason: string;
  note: string | null;
}

/** What goes to the seller: a reason for each part that needs a change. */
export const problemsOf = (checks: Checks): Problem[] =>
  SELLER_FORM_SECTIONS.flatMap((section) => {
    const { result, reason, note } = checks[section];
    return result === WRONG && reason !== null
      ? [{ section, reason, note: note === '' ? null : note }]
      : [];
  });
