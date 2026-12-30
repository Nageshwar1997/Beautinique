import {
  catalogPermissions,
  defineSetting,
  GSTIN_CHECKS,
  type GstinCheck,
} from '@beautinique/shared-contracts';
import { enum as enumOf, int } from 'zod';

const GROUP = 'Seller applications';

const days = (words: {
  key: `catalog.${string}`;
  title: string;
  defaultValue: number;
  /** 7 unless it says another. */
  min?: number;
  max: number;
  description: string;
}) => {
  const { min = 7, max, ...rest } = words;
  return defineSetting({
    ...rest,
    group: GROUP,
    unit: 'days',
    schema: int(`${words.key} is a whole number of days.`)
      .min(min, `${words.key} is ${String(min)} or more.`)
      .max(max, `${words.key} is ${String(max)} or less.`),
    change: catalogPermissions.settingsChange,
  });
};

/** How long an application and its files stay, which Master changes (D-552 rule 8). */
export const DRAFT_DAYS = days({
  key: 'catalog.application.draftDays',
  title: 'Days an untouched application stays',
  defaultValue: 90,
  max: 365,
  description:
    'An application that nobody changes for this long is deleted with its files. One that was answered keeps only the answer.',
});
export const REJECTED_DOCUMENT_DAYS = days({
  key: 'catalog.application.rejectedDocumentDays',
  title: 'Days a rejected application keeps its files',
  defaultValue: 30,
  max: 180,
  description: 'The files of a rejected application that is not sent again go after this long.',
});
/** When Seller Ops' list says that an application waits too long (D-553 rule 5). */
export const LATE_DAYS = days({
  key: 'catalog.application.lateDays',
  title: 'Days before an application is late',
  defaultValue: 3,
  min: 1,
  max: 30,
  description:
    'An application, an appeal or a new state that waits for Seller Ops longer than this is marked “Late”.',
});
export const CATALOG_SETTINGS = [DRAFT_DAYS, REJECTED_DOCUMENT_DAYS, LATE_DAYS];

/**
 * Which GSTINs the forms take (D-552 rule 9). Not a number, so it changes only with a release: with
 * the first real business.
 */
export const GSTIN_CHECK = defineSetting({
  key: 'catalog.gstin.check',
  title: 'GSTINs the forms take',
  group: GROUP,
  unit: 'other',
  schema: enumOf(GSTIN_CHECKS, 'catalog.gstin.check is dummy or real.'),
  defaultValue: 'dummy' satisfies GstinCheck,
  description: 'dummy takes only numbers that no business can have; real takes real ones.',
});
