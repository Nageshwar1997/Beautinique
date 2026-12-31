import { AppError } from '@beautinique/backend-server-kit';
import { catalogErrors, COMMON_ERRORS, type SellerSection } from '@beautinique/shared-contracts';

// Catalog's own answers (D-552), each in the words that the page shows.

const answer = (code: keyof typeof catalogErrors, message: string, details?: unknown): AppError =>
  new AppError({ status: catalogErrors[code], code, message, details });

export const noticeRequired = (): AppError =>
  answer(
    'CATALOG_NOTICE_REQUIRED',
    'Read and agree to the notice about your business’s details first.',
  );

export const applicationSent = (): AppError =>
  answer(
    'CATALOG_APPLICATION_SENT',
    'Your application is with Seller Ops. Take it back to change it.',
  );

export const applicationApproved = (): AppError =>
  answer('CATALOG_APPLICATION_APPROVED', 'Your application is approved already.');

/** With the sections that are still to do, or to put right. */
export const applicationIncomplete = (sections: readonly SellerSection[]): AppError =>
  answer('CATALOG_APPLICATION_INCOMPLETE', 'Finish every section before you send it.', {
    sections,
  });

export const NO_WAREHOUSE_MESSAGE = 'Beautinique has no warehouse open yet.';
export const noWarehouse = (): AppError => answer('CATALOG_NO_WAREHOUSE', NO_WAREHOUSE_MESSAGE);

export const BRAND_TAKEN_MESSAGE = 'This brand already has a seller.';
export const brandTaken = (): AppError => answer('CATALOG_BRAND_TAKEN', BRAND_TAKEN_MESSAGE);

export const brandWithDistributor = (): AppError =>
  answer(
    'CATALOG_BRAND_WITH_DISTRIBUTOR',
    'A distributor sells this brand now. The seller of the brand changes before its owner is approved.',
  );

export const gstinTaken = (): AppError =>
  answer('CATALOG_GSTIN_TAKEN', 'Another seller has this GSTIN.');

export const documentsFull = (max: number): AppError =>
  answer(
    'CATALOG_DOCUMENTS_FULL',
    `You can add up to ${String(max)} files here. Remove one to add another.`,
  );

export const documentRefused = (): AppError =>
  answer(
    'CATALOG_DOCUMENT_REFUSED',
    'This file could not be used. Check that it opens, and that it is a PDF, JPEG, PNG or WebP.',
  );

export const applicationNotSent = (): AppError =>
  answer(
    'CATALOG_APPLICATION_NOT_SENT',
    'This application changed since you opened it. Load it again.',
  );

export const appealClosed = (): AppError =>
  answer(
    'CATALOG_APPEAL_CLOSED',
    'This answer cannot be appealed now. Put it right and send it again.',
  );

export const appealSent = (): AppError =>
  answer('CATALOG_APPEAL_SENT', 'Your appeal is with Seller Ops. Take it back to change the form.');

export const appealNotSent = (): AppError =>
  answer('CATALOG_APPEAL_NOT_SENT', 'This appeal was answered or taken back. Load it again.');

export const storeStateClosed = (): AppError =>
  answer('CATALOG_STORE_STATE_CLOSED', 'This state cannot be added now. Load the page again.');

export const storeStateSent = (): AppError =>
  answer(
    'CATALOG_STORE_STATE_SENT',
    'This state’s GSTIN is with Seller Ops. Take it back to change it.',
  );

export const storeStateNotSent = (): AppError =>
  answer(
    'CATALOG_STORE_STATE_NOT_SENT',
    'This state’s GSTIN was answered or taken back. Load it again.',
  );

const mayNot = (message: string): AppError =>
  new AppError({ status: COMMON_ERRORS.FORBIDDEN, code: 'FORBIDDEN', message });

/** D-553 rule 11, D-554 rule 11: who applied to sell, or works for a seller, answers no seller. */
export const relatedToSeller = (): AppError =>
  mayNot(
    'You applied to sell on Beautinique, or work for a seller here, so you cannot answer for a seller.',
  );

/** D-553 rule 3: the appeal of a rejection is answered by another one than who gave it. */
export const ownRejection = (): AppError =>
  mayNot('You sent this application back, so someone else answers its appeal.');

/** SR-038: whoever applies does not answer, whatever other account they do it from. */
export const ownApplication = (): AppError => mayNot('You cannot answer your own application.');

/** Changed in another tab since it was opened (D-552 rule 3): neither saved nor sent. */
export const formChanged = (): AppError =>
  new AppError({
    status: COMMON_ERRORS.CONFLICT,
    code: 'CONFLICT',
    message: 'This was changed since you opened it. Load it again.',
  });
