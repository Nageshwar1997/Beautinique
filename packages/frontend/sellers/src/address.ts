import { catalogPermissions } from '@beautinique/shared-contracts';

/** The address of the Sellers page, in every app that has one. */
export const SELLERS_PATH = '/sellers';

/** Who reads the sellers' applications: the page, its nav item and its count. */
export const SELLERS_PERMISSION = catalogPermissions.sellerRead.name;

/** The page of one application, for the route `/sellers/:applicationId`. */
export const applicationHref = (applicationId: string): string =>
  `${SELLERS_PATH}/${applicationId}`;

/** The tabs of the page: the four lists of applications, then the new states (D-553 rule 5). */
export const SELLERS_VIEWS = ['toCheck', 'appeals', 'sentBack', 'approved', 'states'] as const;
export type SellersView = (typeof SELLERS_VIEWS)[number];

/** A tab in the address: the first one is the page itself. */
export const viewHref = (view: SellersView): string =>
  view === 'toCheck' ? SELLERS_PATH : `${SELLERS_PATH}?view=${view}`;
