import type { Actor, Registration, ServerKit } from '@beautinique/backend-server-kit';
import { logisticsRoutes } from '@beautinique/shared-contracts';

import type { AreaAsk, AreaOf, Areas, Reach } from './areas.ts';
import type { Delivery } from './delivery.ts';
import type { Imports } from './imports.ts';
import type { Legal } from './legal.ts';
import type { Pincodes } from './pincodes.ts';
import type { Waitlist } from './waitlist.ts';

// A route that is not public always has an actor: the kit turns away a call without one (401).
const actorOf = (actor: Actor | undefined): Actor => actor as Actor;

export interface LogisticsRoutesOptions {
  kit: ServerKit;
  imports: Imports;
  areas: Areas;
  pincodes: Pincodes;
  delivery: Delivery;
  waitlist: Waitlist;
  legal: Legal;
}

interface CallContext {
  actor: Actor | undefined;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
  grants: readonly { role: string }[];
  authorize: (resource: { area: Partial<AreaOf> }) => readonly { role: string }[];
}

/** The account of a customer's own waitlist: the route's grant is of `self`, so only their own. */
const accountOf = (context: { actor: Actor | undefined }): string =>
  actorOf(context.actor).accountId;

/** Who asks, for the audit entry of a change. */
const askOf = (context: CallContext): AreaAsk => ({
  actor: actorOf(context.actor),
  ip: context.ip === '' ? null : context.ip,
  userAgent: context.userAgent,
  requestId: context.requestId,
});

/** The route's `authorize` for a place: a 404 outside the actor's areas, else the grant's role. */
const reachOf =
  (context: CallContext): Reach =>
  (area) => {
    const [grant] = context.authorize({ area });
    // `authorize` throws when no grant reaches the place.
    if (grant === undefined) throw new Error('A place reached by no grant.');
    return grant.role;
  };

/**
 * The route's `authorize` for all of India: India is in no state, so only a grant of the whole
 * country reaches it, and any other gets a 404. The grant's role, for the audit entry.
 */
function indiaReachOf(context: CallContext): string {
  const [grant] = context.authorize({ area: {} });
  if (grant === undefined) throw new Error('India reached by no grant.');
  return grant.role;
}

/** The role of the grant that let a call of a `global` permission in, for its audit entry. */
function roleOf(context: CallContext): string {
  const [grant] = context.grants;
  if (grant === undefined) throw new Error('A call with no grant.');
  return grant.role;
}

const codeOf = (code: string): number => Number(code);

/**
 * The routes of logistics: the location master and its import (D-528), Master's; and the areas
 * (D-529): Master's states and staff list, Super Admin's districts and warehouses, Admin's
 * sub-districts and hubs, each with a role above it too (D-015); and the pincodes' primaries in each
 * state, their lists on a sub-district's page and the public check (D-531, D-534); the delivery
 * settings of India and of each area, Master's to change (D-538); and the waitlist, a customer's own
 * and its counts for Master, and the legal checklist of a state (D-541).
 */
export function logisticsRegistrations({
  kit,
  imports,
  areas,
  pincodes,
  delivery,
  waitlist,
  legal,
}: LogisticsRoutesOptions): Registration[] {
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
      const { actor, params, body, ip, userAgent, requestId } = context;
      return imports.apply(params.importId, body.digest, {
        actor: actorOf(actor),
        role: roleOf(context),
        ip: ip === '' ? null : ip,
        userAgent,
        requestId,
      });
    }),

    kit.route(logisticsRoutes.states, async ({ scopes }) => ({
      items: await areas.states(scopes),
    })),
    kit.route(logisticsRoutes.stateGet, (context) =>
      areas.state(codeOf(context.params.stateCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.stateSwitch, (context) =>
      areas.switchState(
        codeOf(context.params.stateCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.districtGet, (context) =>
      areas.district(codeOf(context.params.districtCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.districtSwitch, (context) =>
      areas.switchDistrict(
        codeOf(context.params.districtCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.warehouseSave, (context) =>
      areas.saveWarehouse(
        codeOf(context.params.districtCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.warehouseArchive, async (context) => {
      await areas.archiveWarehouse(
        codeOf(context.params.districtCode),
        context.body.id,
        reachOf(context),
        askOf(context),
      );
    }),
    kit.route(logisticsRoutes.subDistrictGet, (context) =>
      areas.subDistrict(codeOf(context.params.subDistrictCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.subDistrictSwitch, (context) =>
      areas.switchSubDistrict(
        codeOf(context.params.subDistrictCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.hubSave, (context) =>
      areas.saveHub(
        codeOf(context.params.subDistrictCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.hubArchive, async (context) => {
      await areas.archiveHub(
        codeOf(context.params.subDistrictCode),
        context.body.id,
        reachOf(context),
        askOf(context),
      );
    }),
    // The plan is of all of India (D-529 rule 6): a grant of one area does not reach it.
    kit.route(logisticsRoutes.staffPlan, (context) => {
      indiaReachOf(context);
      return areas.staffPlan();
    }),
    kit.route(logisticsRoutes.staffPlanChange, (context) =>
      areas.changeStaffPlan(context.body, askOf(context), roleOf(context)),
    ),

    kit.route(logisticsRoutes.deliveryIndia, (context) => {
      indiaReachOf(context);
      return delivery.india();
    }),
    kit.route(logisticsRoutes.deliveryIndiaChange, (context) =>
      delivery.changeIndia(context.body, askOf(context), indiaReachOf(context)),
    ),
    kit.route(logisticsRoutes.deliveryState, (context) =>
      delivery.area('state', codeOf(context.params.stateCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.deliveryStateChange, (context) =>
      delivery.changeArea(
        'state',
        codeOf(context.params.stateCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.deliveryDistrict, (context) =>
      delivery.area('district', codeOf(context.params.districtCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.deliveryDistrictChange, (context) =>
      delivery.changeArea(
        'district',
        codeOf(context.params.districtCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.deliverySubDistrict, (context) =>
      delivery.area('subDistrict', codeOf(context.params.subDistrictCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.deliverySubDistrictChange, (context) =>
      delivery.changeArea(
        'subDistrict',
        codeOf(context.params.subDistrictCode),
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),

    kit.route(logisticsRoutes.mine, ({ scopes }) => pincodes.mine(scopes)),
    kit.route(logisticsRoutes.subDistrictPincodes, async (context) => ({
      items: await pincodes.list(codeOf(context.params.subDistrictCode), reachOf(context)),
    })),
    kit.route(logisticsRoutes.unmappedPincodes, async (context) => ({
      items: await pincodes.unmapped(codeOf(context.params.subDistrictCode), reachOf(context)),
    })),
    kit.route(logisticsRoutes.pincodeLook, async (context) => {
      await pincodes.look(
        context.params.pincode,
        context.body.stateCode,
        reachOf(context),
        askOf(context),
        false,
      );
    }),
    kit.route(logisticsRoutes.pincodeLookAgain, async (context) => {
      await pincodes.look(
        context.params.pincode,
        context.body.stateCode,
        reachOf(context),
        askOf(context),
        true,
      );
    }),
    kit.route(logisticsRoutes.pincodePrimary, async (context) => {
      await pincodes.setPrimary(
        context.params.pincode,
        context.body,
        reachOf(context),
        askOf(context),
        false,
      );
    }),
    kit.route(logisticsRoutes.pincodeOverride, async (context) => {
      await pincodes.setPrimary(
        context.params.pincode,
        context.body,
        reachOf(context),
        askOf(context),
        true,
      );
    }),
    kit.route(logisticsRoutes.pincodePlaces, ({ params }) => pincodes.places(params.pincode)),
    kit.route(logisticsRoutes.pincodeCheck, ({ params }) => pincodes.check(params.pincode)),

    kit.route(logisticsRoutes.waitlistMine, (context) => waitlist.mine(accountOf(context))),
    kit.route(logisticsRoutes.waitlistJoin, (context) =>
      waitlist.join(accountOf(context), context.params.pincode, context.body.stateCode),
    ),
    kit.route(logisticsRoutes.waitlistLeave, async (context) => {
      await waitlist.leave(accountOf(context), context.params.pincode);
    }),
    kit.route(logisticsRoutes.waitlist, () => waitlist.summary()),
    kit.route(logisticsRoutes.waitlistDistrict, (context) =>
      waitlist.district(codeOf(context.params.districtCode), reachOf(context)),
    ),

    kit.route(logisticsRoutes.legal, (context) =>
      legal.get(codeOf(context.params.stateCode), reachOf(context)),
    ),
    kit.route(logisticsRoutes.legalAdd, (context) =>
      legal.add(codeOf(context.params.stateCode), context.body, reachOf(context), askOf(context)),
    ),
    kit.route(logisticsRoutes.legalChange, (context) =>
      legal.change(
        codeOf(context.params.stateCode),
        context.params.itemId,
        context.body,
        reachOf(context),
        askOf(context),
      ),
    ),
    kit.route(logisticsRoutes.legalRemove, (context) =>
      legal.remove(
        codeOf(context.params.stateCode),
        context.params.itemId,
        reachOf(context),
        askOf(context),
      ),
    ),
  ];
}
