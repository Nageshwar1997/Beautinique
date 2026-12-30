import type { Actor, Grant, Registration, ServerKit } from '@beautinique/backend-server-kit';
import { catalogRoutes } from '@beautinique/shared-contracts';

import type { Applications } from './applications.ts';
import type { Ask } from './audit-entry.ts';
import type { SellerProblem } from './records.ts';
import type { Sellers } from './sellers.ts';

export interface CatalogRoutesOptions {
  kit: ServerKit;
  applications: Applications;
  sellers: Sellers;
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
 * The routes of catalog (TASK 11 §3.1, D-552): a seller's own application, whose grant is of `self`
 * and which no id names, so it is only ever the asker's (SR-034); and the staff's answer to one,
 * for all of India (D-084).
 */
export function catalogRegistrations({
  kit,
  applications,
  sellers,
}: CatalogRoutesOptions): Registration[] {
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
  ];
}
