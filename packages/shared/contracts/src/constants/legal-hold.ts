// The legal hold of what is deleted (D-250, docs/ARCHITECTURE.md §10.3 rule 4): its sealed copy stays
// this long in the service's own `sealed_records`, and then goes by itself.

/** 180 days now; the rule of one year begins about 13 May 2027 (D-250 rule 5), with a release. */
export const LEGAL_HOLD_DAYS = 180;

const DAY_MS = 86_400_000;

/** When the sealed copy of something deleted at this moment goes. */
export const legalHoldEnd = (deletedAt: Date): Date =>
  new Date(deletedAt.getTime() + LEGAL_HOLD_DAYS * DAY_MS);
