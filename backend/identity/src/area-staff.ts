import type { AreaGrantRecord, AreaScope } from './grant-records.ts';
import type { Grants } from './grants.ts';

/** A place by the codes of its state, its district and, for a hub's, its sub-district. */
export interface StaffedPlace {
  stateCode: number;
  districtCode: number;
  subDistrictCode: number | null;
}

/** Who answers for a place now, level by level: accounts, and never a name or an email. */
export interface PlaceStaff {
  admins: string[];
  superAdmins: string[];
  stateAdmins: string[];
}

/**
 * Who answers for some places, for notify's news of them (D-549 rule 3). Only the roles in force now,
 * and only the role itself: a sub-role under it cannot turn a switch, and sees the sign on the page.
 */
export function createAreaStaff(grants: Pick<Grants, 'inPlaces' | 'isNow'>) {
  return async (places: readonly StaffedPlace[]): Promise<PlaceStaff[]> => {
    const scopes = new Map<string, AreaScope>();
    const keyOf = ({ type, id }: AreaScope) => `${type}:${id}`;
    const add = (type: AreaScope['type'], code: number | null) => {
      if (code === null) return;
      const scope: AreaScope = { type, id: String(code) };
      scopes.set(keyOf(scope), scope);
    };
    for (const place of places) {
      add('state', place.stateCode);
      add('district', place.districtCode);
      add('subDistrict', place.subDistrictCode);
    }
    const held = (await grants.inPlaces([...scopes.values()])).filter((grant) =>
      grants.isNow(grant),
    );
    const byPlace = Map.groupBy(held, (grant: AreaGrantRecord) => keyOf(grant.scope));
    const accountsOf = (
      role: 'admin' | 'superAdmin' | 'stateAdmin',
      type: AreaScope['type'],
      code: number | null,
    ): string[] => [
      ...new Set(
        (byPlace.get(`${type}:${String(code)}`) ?? [])
          .filter((grant) => grant.role === role)
          .map((grant) => grant.accountId),
      ),
    ];
    return places.map(({ stateCode, districtCode, subDistrictCode }) => ({
      admins: accountsOf('admin', 'subDistrict', subDistrictCode),
      superAdmins: accountsOf('superAdmin', 'district', districtCode),
      stateAdmins: accountsOf('stateAdmin', 'state', stateCode),
    }));
  };
}
