import type { CallContext, FacadeClient, Grant } from '@beautinique/backend-server-kit';
import type { logisticsFacade } from '@beautinique/service-logistics/facade';
import {
  AREA_ROLE_LEVELS,
  baseRoleOf,
  type AreaLevel,
  type AreaRole,
} from '@beautinique/shared-contracts';

import { placeNotFound } from './errors.ts';
import type { AreaScope, PlaceRole } from './grant-records.ts';
import { rolesGivenBy, type AreaOf } from './grants.ts';
import type { IdentityLogger } from './logger.ts';

/** Logistics' facade as identity asks it: the places of the staff's roles (D-545). */
export type LogisticsClient = FacadeClient<(typeof logisticsFacade)['methods']>;

/** The most places one question may ask about (logistics' `PLACES_MAX`). */
export const PLACES_ASKED = 200;

/** A place as the lists show it. */
export interface PlaceView {
  level: AreaLevel;
  code: number;
  name: string;
  within: string;
}

export interface KnownPlace {
  view: PlaceView;
  area: AreaOf;
  /** Logistics has said where it is: without that, `area` is the place alone. */
  found: boolean;
}

/** A place inside an area, with its own switch. */
export interface InsidePlace extends KnownPlace {
  scope: AreaScope;
  retired: boolean;
  on: boolean;
}

/**
 * The staff that a State Admin or a Super Admin sees (D-547 rule 1): the roles they give, in the
 * places of their own area.
 */
export interface OwnStaff {
  scopes: readonly AreaScope[];
  sees: (one: { role: string; scope: { type: string; id?: string } }) => boolean;
}

export interface StaffPlaces {
  /** The place that a role is given in, by its code; a 422 when there is none, or no longer. */
  forRole(
    role: AreaRole,
    code: number,
    call: CallContext,
  ): Promise<Pick<KnownPlace, 'view' | 'area'>>;
  /**
   * The places of grants and invites, by their scope. It never fails: a place that logistics does
   * not have, or cannot be asked for now, has its code for a name and only itself for an area, so
   * the owner still sees a role and can take it away.
   */
  known(scopes: readonly AreaScope[], call: CallContext): Promise<(scope: AreaScope) => KnownPlace>;
  /** Where a place is, for a decision: it fails when logistics does not answer. */
  areaOf(scope: AreaScope, call: CallContext): Promise<AreaOf>;
  /** The places of a level inside others, by their names; it fails when they cannot be read. */
  inside(
    level: InnerLevel,
    within: readonly AreaScope[],
    call: CallContext,
  ): Promise<InsidePlace[]>;
  /**
   * The staff that these grants let their account see: `undefined` is everyone, for Master. It fails
   * when the places cannot be read: whose they are is not known then.
   */
  ownStaff(grants: readonly Grant[], call: CallContext): Promise<OwnStaff | undefined>;
}

/** The levels that are inside another. */
type InnerLevel = Exclude<AreaLevel, 'state'>;

const keyOf = (scope: { type: string; id?: string }): string => `${scope.type}.${String(scope.id)}`;
/** A question asks about so many places at most; more go in more than one. */
const pagesOf = <T>(places: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(places.length / PLACES_ASKED) }, (_, page) =>
    places.slice(page * PLACES_ASKED, (page + 1) * PLACES_ASKED),
  );
/** A place that logistics does not have is in no other. */
const alone = ({ type, id }: AreaScope): AreaOf => ({ [type]: id });
const refOf = ({ type, id }: AreaScope) => ({ level: type, code: Number(id) });

export function createStaffPlaces(logistics: LogisticsClient, logger: IdentityLogger): StaffPlaces {
  async function ask(scopes: readonly AreaScope[], call: CallContext) {
    const places = [...new Map(scopes.map((scope) => [keyOf(scope), scope])).values()].map(refOf);
    return (
      await Promise.all(pagesOf(places).map((page) => logistics.placesOf({ places: page }, call)))
    ).flat();
  }

  async function inside(level: InnerLevel, within: readonly AreaScope[], call: CallContext) {
    const above = within.map(refOf) as { level: Exclude<AreaLevel, 'subDistrict'>; code: number }[];
    const found = await Promise.all(
      pagesOf(above).map((page) => logistics.placesInside({ level, within: page }, call)),
    );
    return found.flat().map(({ code, name, within: where, area, retired, on }): InsidePlace => ({
      view: { level, code, name, within: where },
      area: levelsOf(area),
      found: true,
      scope: { type: level, id: String(code) },
      retired,
      on,
    }));
  }

  return Object.freeze({
    async forRole(role: AreaRole, code: number, call: CallContext) {
      const [place] = await ask([{ type: AREA_ROLE_LEVELS[role], id: String(code) }], call);
      if (place === undefined || place.retired) throw placeNotFound();
      const { level, name, within } = place;
      return { view: { level, code, name, within }, area: levelsOf(place.area) };
    },
    async known(scopes: readonly AreaScope[], call: CallContext) {
      const found = await ask(scopes, call).catch((error: unknown) => {
        logger.warn(
          { err: error, requestId: call.requestId },
          'The names of the staff’s places could not be read: their codes are shown.',
        );
        return [];
      });
      const known = new Map<string, KnownPlace>(
        found.map(({ level, code, name, within, area }) => [
          keyOf({ type: level, id: String(code) }),
          { view: { level, code, name, within }, area: levelsOf(area), found: true },
        ]),
      );
      return (scope: AreaScope) =>
        known.get(keyOf(scope)) ?? {
          view: { level: scope.type, code: Number(scope.id), name: scope.id, within: '' },
          area: alone(scope),
          found: false,
        };
    },
    async areaOf(scope: AreaScope, call: CallContext) {
      const [place] = await ask([scope], call);
      return place === undefined ? alone(scope) : levelsOf(place.area);
    },
    inside,
    async ownStaff(grants: readonly Grant[], call: CallContext) {
      if (grants.some((grant) => grant.scope.type === 'global')) return undefined;
      // The places of each role they give, inside the place that lets them.
      const asked = new Map<AreaRole, AreaScope[]>();
      for (const { role, scope } of grants) {
        for (const given of rolesGivenBy(role)) {
          asked.set(given, [...(asked.get(given) ?? []), scope as AreaScope]);
        }
      }
      const seen = new Map(
        await Promise.all(
          [...asked].map(async ([role, within]) => {
            const places = await inside(AREA_ROLE_LEVELS[role] as InnerLevel, within, call);
            return [role, places.map(({ scope }) => scope)] as const;
          }),
        ),
      );
      const keys = new Map([...seen].map(([role, scopes]) => [role, new Set(scopes.map(keyOf))]));
      return {
        scopes: [...seen.values()].flat(),
        sees: ({ role, scope }: Parameters<OwnStaff['sees']>[0]) =>
          keys.get(baseRoleOf(role as PlaceRole))?.has(keyOf(scope)) ?? false,
      };
    },
  });
}

// Only the levels that are there: an optional one of the facade may be `undefined`.
const levelsOf = (area: Readonly<Record<string, string | undefined>>): AreaOf =>
  Object.fromEntries(Object.entries(area).filter(([, id]) => id !== undefined));
