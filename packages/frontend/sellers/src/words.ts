import { formatDate } from '@beautinique/shared-clock';
import {
  SELLER_REJECT_REASON_WORDS,
  type SellerAnswerStop,
  type SellerMark,
  type SellerSection,
} from '@beautinique/shared-contracts';

/** The parts of an application by the names that the seller reads too. */
export const SECTION_TITLES: Readonly<Record<SellerSection, string>> = Object.freeze({
  business: 'Business',
  brand: 'Brand',
  gst: 'GST',
  contacts: 'Contacts for customers',
  agreement: 'Agreement',
});

/** What to look at first (D-553 rule 5): short on a row, and in a sentence on its page. */
export const MARK_WORDS: Readonly<Record<SellerMark, { short: string; about: string }>> =
  Object.freeze({
    sameBrand: {
      short: 'Same brand',
      about: 'The same brand is in another application.',
    },
    sameGstin: {
      short: 'Same GSTIN',
      about: 'A GSTIN of it is in another application, or with a seller.',
    },
    brandHasDistributor: {
      short: 'Has a distributor',
      about: 'A distributor sells this brand here already.',
    },
    relatedParty: {
      short: 'Related party',
      about: 'The business is a related party of Beautinique. It is checked like any other.',
    },
  });

/** Why the person cannot give the answer (D-553 rules 3 and 11, D-554 rule 11). */
export const STOP_WORDS: Readonly<Record<SellerAnswerStop, { title: string; about: string }>> =
  Object.freeze({
    ownRejection: {
      title: 'Someone else answers this appeal',
      about: 'You sent this application back yourself, so another Seller Ops Lead looks at it.',
    },
    relatedToSeller: {
      title: 'You cannot answer sellers',
      about:
        'You applied to sell here yourself, or work for a seller. Another person of Seller Ops answers this one.',
    },
  });

/** A reason of the list in the words that the seller reads. */
export const reasonWords = (reason: string): string =>
  (SELLER_REJECT_REASON_WORDS as Readonly<Record<string, string>>)[reason] ??
  SELLER_REJECT_REASON_WORDS.other;

/** A day in India, in words: "30 Dec 2026". */
export const dayOf = (time: string): string => formatDate(new Date(time));

/** "less than a day", "1 day", "4 days": how long it waits. */
export const waitWords = (days: number): string =>
  days === 0 ? 'less than a day' : days === 1 ? '1 day' : `${String(days)} days`;
