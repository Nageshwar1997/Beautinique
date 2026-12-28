import type { CallContext } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { STAFF_ESCALATIONS, type StaffEscalation } from '@beautinique/shared-contracts';

import type { Accounts } from './accounts.ts';
import type { AreaGrantRecord, AreaScope } from './grant-records.ts';
import { lastDayOf, type AreaOf, type Grants } from './grants.ts';
import type { InsidePlace, StaffPlaces } from './staff-places.ts';
import { endsSoon } from './staff.ts';

/** Who answers for a place now: a name, and never an email. */
export interface PlaceStaffView {
  placeCode: number;
  name: string | null;
  since: string;
  lastDay: string;
  endsSoon: boolean;
}

interface NamedCode {
  code: number;
  name: string;
}

/** One thing of a state's staff to put right: it goes by itself once it is. */
export interface EscalationView {
  kind: StaffEscalation;
  role: 'superAdmin' | 'admin';
  district: NamedCode;
  subDistrict: NamedCode | null;
  name: string | null;
  lastDay: string | null;
}

/** Who looks, as the route's permission check knows them. */
export interface Watcher {
  /** A 404 for a place that no grant of theirs reaches (SR-033). */
  reach: (area: AreaOf) => unknown;
  call: CallContext;
}

export interface StaffWatchDeps {
  clock: Clock;
  accounts: Pick<Accounts, 'namesOf'>;
  grants: Pick<Grants, 'inPlaces' | 'isNow'>;
  places: Pick<StaffPlaces, 'areaOf' | 'inside'>;
}

export interface StaffWatch {
  /** The Super Admins of a state's districts, and what of its staff is to be put right. */
  ofState(
    stateCode: string,
    by: Watcher,
  ): Promise<{ superAdmins: PlaceStaffView[]; escalations: EscalationView[] }>;
  /** The Admins of a district's sub-districts. */
  ofDistrict(districtCode: string, by: Watcher): Promise<{ admins: PlaceStaffView[] }>;
}

const byName = (a: string, b: string): number => a.localeCompare(b, 'en');

/**
 * Who answers for the places of a state and of a district, on their pages (`19` ST-5, D-547 rules 3
 * and 4). Only the role itself counts, not a sub-role under it: that one cannot turn a switch. All of
 * it is worked out from the roles as they are now, so nothing here is ever closed by hand.
 */
export function createStaffWatch({ clock, accounts, grants, places }: StaffWatchDeps): StaffWatch {
  // The roles in force now in these places, of the role itself.
  async function heldIn(scopes: readonly AreaScope[], role: 'superAdmin' | 'admin') {
    const held = (await grants.inPlaces(scopes)).filter(
      (grant) => grant.role === role && grants.isNow(grant),
    );
    const names = await accounts.namesOf([...new Set(held.map((grant) => grant.accountId))]);
    return held
      .map((grant) => ({ grant, name: names.get(grant.accountId) ?? null }))
      .sort((a, b) => a.grant.validFrom.getTime() - b.grant.validFrom.getTime());
  }
  const viewOf = ({ grant, name }: { grant: AreaGrantRecord; name: string | null }) => ({
    placeCode: Number(grant.scope.id),
    name,
    since: grant.validFrom.toISOString(),
    lastDay: lastDayOf(grant.validUntil),
    endsSoon: endsSoon(grant.validUntil, clock.now()),
  });

  const namedCode = ({ view }: InsidePlace): NamedCode => ({ code: view.code, name: view.name });

  // Each place with nobody of the role, and each role there that ends soon. A place that the last
  // import did not have takes no staff, so nothing of it can be put right.
  function escalationsOf(
    role: 'superAdmin' | 'admin',
    list: readonly InsidePlace[],
    people: readonly PlaceStaffView[],
    districtOf: (place: InsidePlace) => NamedCode,
  ): EscalationView[] {
    const peopleOf = Map.groupBy(people, (one) => one.placeCode);
    return list
      .filter((place) => !place.retired)
      .flatMap((place): EscalationView[] => {
        const there = peopleOf.get(place.view.code) ?? [];
        const at = {
          role,
          district: districtOf(place),
          subDistrict: role === 'admin' ? namedCode(place) : null,
        };
        if (there.length === 0) {
          // A sub-district that is off needs nobody yet; a district gets its Super Admin first.
          if (role === 'admin' && !place.on) return [];
          const kind = role === 'admin' ? 'noAdmin' : 'noSuperAdmin';
          return [{ kind, ...at, name: null, lastDay: null }];
        }
        return there
          .filter((one) => one.endsSoon)
          .map(({ name, lastDay }) => ({ kind: 'endsSoon', ...at, name, lastDay }));
      });
  }

  return Object.freeze({
    async ofState(stateCode: string, { reach, call }: Watcher) {
      reach({ state: stateCode });
      const state: AreaScope = { type: 'state', id: stateCode };
      const [districts, subDistricts] = await Promise.all([
        places.inside('district', [state], call),
        places.inside('subDistrict', [state], call),
      ]);
      const scopesOf = (list: readonly InsidePlace[]) => list.map(({ scope }) => scope);
      const [superAdmins, admins] = await Promise.all([
        heldIn(scopesOf(districts), 'superAdmin'),
        heldIn(scopesOf(subDistricts), 'admin'),
      ]);
      const names = new Map(districts.map((one) => [one.scope.id, namedCode(one)]));
      const ofSuperAdmins = superAdmins.map(viewOf);
      const escalations = [
        ...escalationsOf('superAdmin', districts, ofSuperAdmins, namedCode),
        ...escalationsOf('admin', subDistricts, admins.map(viewOf), ({ area }) => {
          const code = area.district ?? '';
          return names.get(code) ?? { code: Number(code), name: code };
        }),
      ];
      return {
        superAdmins: ofSuperAdmins,
        escalations: escalations.sort(
          (a, b) =>
            STAFF_ESCALATIONS.indexOf(a.kind) - STAFF_ESCALATIONS.indexOf(b.kind) ||
            byName(a.district.name, b.district.name) ||
            byName(a.subDistrict?.name ?? '', b.subDistrict?.name ?? ''),
        ),
      };
    },

    async ofDistrict(districtCode: string, { reach, call }: Watcher) {
      const district: AreaScope = { type: 'district', id: districtCode };
      reach(await places.areaOf(district, call));
      const inside = await places.inside('subDistrict', [district], call);
      const admins = await heldIn(
        inside.map(({ scope }) => scope),
        'admin',
      );
      return { admins: admins.map(viewOf) };
    },
  });
}
