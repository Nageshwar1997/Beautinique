import type { CallContext, FacadeClient } from '@beautinique/backend-server-kit';
import type { logisticsFacade } from '@beautinique/service-logistics/facade';
import { AREA_ROLE_LEVELS, type AreaLevel, type AreaRole } from '@beautinique/shared-contracts';

import { placeNotFound } from './errors.ts';
import type { AreaScope } from './grant-records.ts';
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

/** The place and those above it, by code: what `authorize` takes. */
export type AreaOf = Partial<Record<AreaLevel, string>>;

export interface KnownPlace {
  view: PlaceView;
  area: AreaOf;
}

export interface StaffPlaces {
  /** The place that a role is given in, by its code; a 422 when there is none, or no longer. */
  forRole(role: AreaRole, code: number, call: CallContext): Promise<KnownPlace>;
  /**
   * The places of grants and invites, by their scope. It never fails: a place that logistics does
   * not have, or cannot be asked for now, has its code for a name and only itself for an area, so
   * the owner still sees a role and can take it away.
   */
  known(scopes: readonly AreaScope[], call: CallContext): Promise<(scope: AreaScope) => KnownPlace>;
}

const keyOf = (scope: AreaScope): string => `${scope.type}.${scope.id}`;

export function createStaffPlaces(logistics: LogisticsClient, logger: IdentityLogger): StaffPlaces {
  async function ask(scopes: readonly AreaScope[], call: CallContext) {
    const places = [...new Map(scopes.map((scope) => [keyOf(scope), scope])).values()].map(
      ({ type, id }) => ({ level: type, code: Number(id) }),
    );
    const pages = Array.from({ length: Math.ceil(places.length / PLACES_ASKED) }, (_, page) =>
      places.slice(page * PLACES_ASKED, (page + 1) * PLACES_ASKED),
    );
    return (
      await Promise.all(pages.map((page) => logistics.placesOf({ places: page }, call)))
    ).flat();
  }

  return Object.freeze({
    async forRole(role: AreaRole, code: number, call: CallContext) {
      const [place] = await ask([{ type: AREA_ROLE_LEVELS[role], id: String(code) }], call);
      if (place === undefined || place.retired) throw placeNotFound();
      const { level, name, within } = place;
      return { view: { level, code, name, within }, area: areaOf(place.area) };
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
          { view: { level, code, name, within }, area: areaOf(area) },
        ]),
      );
      return (scope: AreaScope) =>
        known.get(keyOf(scope)) ?? {
          view: { level: scope.type, code: Number(scope.id), name: scope.id, within: '' },
          area: { [scope.type]: scope.id },
        };
    },
  });
}

// Only the levels that are there: an optional one of the facade may be `undefined`.
const areaOf = (area: Readonly<Record<string, string | undefined>>): AreaOf =>
  Object.fromEntries(Object.entries(area).filter(([, id]) => id !== undefined));
