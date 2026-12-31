import type { Actor, Grant, Registration, ServerKit } from '@beautinique/backend-server-kit';
import { catalogRoutes } from '@beautinique/shared-contracts';

import type { Applications } from './applications.ts';
import type { Ask } from './audit-entry.ts';
import type { SellerProblem } from './records.ts';
import type { Review } from './review.ts';
import type { Sellers } from './sellers.ts';
import type { StateAnswers } from './state-answers.ts';
import type { Store } from './store.ts';

/** What the routes answer from: a seller's own side, and that of Seller Ops. */
export interface CatalogParts {
  applications: Applications;
  store: Store;
  review: Review;
  sellers: Sellers;
  stateAnswers: StateAnswers;
}

interface CallContext {
  actor: Actor | undefined;
  grants: readonly Grant[];
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

// A route that is not public has an actor and a grant: the kit turns away a call without them.
const askOf = (context: CallContext): Ask => ({
  actor: context.actor as Actor,
  grant: context.grants[0] as Grant,
  ip: context.ip === '' ? null : context.ip,
  userAgent: context.userAgent,
  requestId: context.requestId,
});

/**
 * The routes of catalog (TASK 11 §3.1 and §3.8, D-552, D-553): a seller's own application, whose
 * grant is of `self` and which no id names, so it is only ever the asker's (SR-034); an approved
 * seller's own store, which is the grant's; and the staff's lists and answers, for all of India
 * (D-084).
 */
export function catalogRegistrations(
  kit: ServerKit,
  { applications, sellers, store, review, stateAnswers }: CatalogParts,
): Registration[] {
  const routes = catalogRoutes;
  return [
    kit.route(routes.application, (context) => applications.mine(askOf(context))),
    kit.route(routes.applicationOptions, (context) => applications.options(askOf(context))),
    kit.route(routes.applicationStart, (context) => applications.start(askOf(context))),
    kit.route(routes.applicationBusiness, (context) =>
      applications.save(askOf(context), 'business', context.body),
    ),
    kit.route(routes.applicationBrand, (context) =>
      applications.save(askOf(context), 'brand', context.body),
    ),
    kit.route(routes.applicationGst, (context) =>
      applications.save(askOf(context), 'gst', context.body),
    ),
    kit.route(routes.applicationContacts, (context) =>
      applications.save(askOf(context), 'contacts', context.body),
    ),
    kit.route(routes.documentUpload, (context) =>
      applications.upload(askOf(context), context.body),
    ),
    kit.route(routes.documentAdd, (context) =>
      applications.add(askOf(context), context.params.documentId),
    ),
    kit.route(routes.documentRemove, (context) =>
      applications.remove(askOf(context), context.params.documentId),
    ),
    kit.route(routes.documentLink, (context) =>
      applications.link(askOf(context), context.params.documentId),
    ),
    kit.route(routes.applicationSend, (context) =>
      applications.send(askOf(context), context.body.version),
    ),
    kit.route(routes.applicationTakeBack, (context) => applications.takeBack(askOf(context))),
    kit.route(routes.appealSend, (context) => applications.appeal(askOf(context), context.body)),
    kit.route(routes.appealTakeBack, (context) => applications.takeAppealBack(askOf(context))),
    kit.route(routes.store, (context) => store.mine(askOf(context))),
    kit.route(routes.storeContacts, (context) => store.contacts(askOf(context))),
    kit.route(routes.storeContactsChange, (context) =>
      store.changeContacts(askOf(context), context.body),
    ),
    kit.route(routes.storeStateUpload, (context) =>
      store.upload(askOf(context), Number(context.params.stateCode), context.body),
    ),
    kit.route(routes.storeStateDocument, (context) =>
      store.addDocument(
        askOf(context),
        Number(context.params.stateCode),
        context.params.documentId,
      ),
    ),
    kit.route(routes.storeStateSend, (context) =>
      store.send(askOf(context), Number(context.params.stateCode), context.body),
    ),
    kit.route(routes.storeStateTakeBack, (context) =>
      store.takeBack(askOf(context), Number(context.params.stateCode)),
    ),
    kit.route(routes.sellerQueue, (context) =>
      review.queue(context.query.queue, context.query.cursor),
    ),
    kit.route(routes.sellerCounts, () => review.counts()),
    kit.route(routes.sellerReview, (context) =>
      review.read(askOf(context), context.params.applicationId),
    ),
    kit.route(routes.sellerDocumentOpen, (context) =>
      review.openDocument(askOf(context), context.params.applicationId, context.params.documentId),
    ),
    kit.route(routes.sellerApprove, (context) =>
      sellers.approve(askOf(context), context.params.applicationId, context.body.version),
    ),
    kit.route(routes.sellerReject, (context) =>
      sellers.reject(
        askOf(context),
        context.params.applicationId,
        context.body.version,
        // The contract takes a reason only from its section's own list.
        context.body.problems as SellerProblem[],
      ),
    ),
    kit.route(routes.appealApprove, (context) =>
      sellers.approveAppeal(askOf(context), context.params.applicationId, context.body.version),
    ),
    kit.route(routes.appealKeep, (context) =>
      sellers.keepAppeal(
        askOf(context),
        context.params.applicationId,
        context.body.version,
        context.body.note,
      ),
    ),
    kit.route(routes.storeStateQueue, (context) =>
      stateAnswers.queue(askOf(context), context.query.cursor),
    ),
    kit.route(routes.storeStateDocumentOpen, (context) =>
      stateAnswers.openDocument(askOf(context), context.params.requestId),
    ),
    kit.route(routes.storeStateApprove, (context) =>
      stateAnswers.approve(askOf(context), context.params.requestId, context.body.version),
    ),
    kit.route(routes.storeStateReject, (context) =>
      stateAnswers.reject(askOf(context), context.params.requestId, context.body),
    ),
  ];
}
