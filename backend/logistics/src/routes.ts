import type { Actor, Registration, ServerKit } from '@beautinique/backend-server-kit';
import { logisticsRoutes } from '@beautinique/shared-contracts';

import type { Imports } from './imports.ts';

// A route that is not public always has an actor: the kit turns away a call without one (401).
const actorOf = (actor: Actor | undefined): Actor => actor as Actor;

export interface LogisticsRoutesOptions {
  kit: ServerKit;
  imports: Imports;
}

/** The routes of logistics (D-528): the location master and its import, Master's only for now. */
export function logisticsRegistrations({ kit, imports }: LogisticsRoutesOptions): Registration[] {
  return [
    kit.route(logisticsRoutes.location, () => imports.summary()),
    kit.route(logisticsRoutes.imports, async () => ({ items: await imports.list() })),
    kit.route(logisticsRoutes.importGet, ({ params }) => imports.get(params.importId)),
    kit.route(logisticsRoutes.importCreate, ({ actor, body }) =>
      imports.create(
        {
          downloadedOn: body.downloadedOn,
          digest: body.digest,
          parts: body.parts,
          counts: body.counts,
        },
        actorOf(actor),
      ),
    ),
    kit.route(logisticsRoutes.importPart, async ({ params, body }) => {
      await imports.putPart(params.importId, Number(params.part), body.part);
    }),
    kit.route(logisticsRoutes.importCheck, ({ params }) => imports.check(params.importId)),
    kit.route(logisticsRoutes.importApply, (context) => {
      const { actor, grants, params, body, ip, userAgent, requestId } = context;
      // The kit has let the call in: an actor with a grant of the route's permission.
      const [grant] = grants;
      if (grant === undefined) throw new Error('An apply call with no grant.');
      return imports.apply(params.importId, body.digest, {
        actor: actorOf(actor),
        role: grant.role,
        ip: ip === '' ? null : ip,
        userAgent,
        requestId,
      });
    }),
  ];
}
