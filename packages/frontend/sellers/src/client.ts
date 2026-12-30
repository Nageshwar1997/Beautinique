import type { ApiClient } from '@beautinique/frontend-api-client';
import { catalogRoutes } from '@beautinique/shared-contracts';

/** The routes that only read (D-553 rule 4): the whole of what Master has. */
export const SELLERS_READ_ROUTES = Object.freeze({
  sellerQueue: catalogRoutes.sellerQueue,
  sellerCounts: catalogRoutes.sellerCounts,
  sellerReview: catalogRoutes.sellerReview,
  storeStateQueue: catalogRoutes.storeStateQueue,
});

/** The routes that open a document or give an answer: Seller Ops' alone, in the Admin app. */
export const SELLERS_ANSWER_ROUTES = Object.freeze({
  sellerDocumentOpen: catalogRoutes.sellerDocumentOpen,
  sellerApprove: catalogRoutes.sellerApprove,
  sellerReject: catalogRoutes.sellerReject,
  appealApprove: catalogRoutes.appealApprove,
  appealKeep: catalogRoutes.appealKeep,
  storeStateDocumentOpen: catalogRoutes.storeStateDocumentOpen,
  storeStateApprove: catalogRoutes.storeStateApprove,
  storeStateReject: catalogRoutes.storeStateReject,
});

/** The client of an app that shows the applications. */
export type SellersReadClient = ApiClient<typeof SELLERS_READ_ROUTES>;
/** The client of an app where they are answered. */
export type SellersAnswerClient = ApiClient<typeof SELLERS_ANSWER_ROUTES>;
