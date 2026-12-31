import type { ApiClient } from '@beautinique/frontend-api-client';
import { DASHBOARD_APP_ROUTES } from '@beautinique/frontend-auth-ui';
import { INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { catalogRoutes, identityRoutes } from '@beautinique/shared-contracts';

/**
 * The application to sell (D-552): its forms, its documents, what the seller agrees to, and the
 * appeal of an answer (D-553 rule 6).
 */
export const ONBOARDING_ROUTES = Object.freeze({
  application: catalogRoutes.application,
  applicationOptions: catalogRoutes.applicationOptions,
  applicationStart: catalogRoutes.applicationStart,
  applicationBusiness: catalogRoutes.applicationBusiness,
  applicationBrand: catalogRoutes.applicationBrand,
  applicationGst: catalogRoutes.applicationGst,
  applicationContacts: catalogRoutes.applicationContacts,
  applicationSend: catalogRoutes.applicationSend,
  applicationTakeBack: catalogRoutes.applicationTakeBack,
  appealSend: catalogRoutes.appealSend,
  appealTakeBack: catalogRoutes.appealTakeBack,
  documentUpload: catalogRoutes.documentUpload,
  documentAdd: catalogRoutes.documentAdd,
  documentRemove: catalogRoutes.documentRemove,
  documentLink: catalogRoutes.documentLink,
  policy: identityRoutes.policies.get,
  policyAgree: identityRoutes.policies.agree,
  sellerNoticeAgree: identityRoutes.policies.sellerNotice,
});

/** The store of an approved seller, one more state of it (D-553), and who customers reach (D-554). */
export const STORE_ROUTES = Object.freeze({
  store: catalogRoutes.store,
  storeStateUpload: catalogRoutes.storeStateUpload,
  storeStateDocument: catalogRoutes.storeStateDocument,
  storeStateSend: catalogRoutes.storeStateSend,
  storeStateTakeBack: catalogRoutes.storeStateTakeBack,
  storeContacts: catalogRoutes.storeContacts,
  storeContactsChange: catalogRoutes.storeContactsChange,
});

/** The staff of the store, and its invites (D-554): its Account Owner's. */
export const STORE_STAFF_ROUTES = Object.freeze({
  storeStaff: identityRoutes.storeStaff.list,
  storeStaffChange: identityRoutes.storeStaff.change,
  storeStaffRemove: identityRoutes.storeStaff.remove,
  storeStaffGiveAgain: identityRoutes.storeStaff.giveAgain,
  storeInvite: identityRoutes.storeStaff.invite,
  storeInviteSendAgain: identityRoutes.storeStaff.sendAgain,
  storeInviteCancel: identityRoutes.storeStaff.cancel,
});

/**
 * Every route of Seller's pages: the sign-in and session, the application to sell (D-552), the
 * store and its staff (D-554), the person's own inbox (D-553 rule 9) and the app's own errors
 * (SR-099). Each phase adds the routes of its own pages. The sign-up's come with its own page (D-551).
 */
export const SELLER_ROUTES = Object.freeze({
  ...DASHBOARD_APP_ROUTES,
  ...ONBOARDING_ROUTES,
  ...STORE_ROUTES,
  ...STORE_STAFF_ROUTES,
  ...INBOX_ROUTES,
});

/** The app's one client with the routes of its pages, which come with them (DS-10.9, D-506). */
export type SellerClient = ApiClient<typeof SELLER_ROUTES>;
