import {
  baseRoleOf,
  isSubRoleId,
  type AreaRole,
  type StaffAccountRole,
} from '@beautinique/shared-contracts';

// The roles of the staff in words, on the Staff page (D-545) and in an audit entry.

export const ROLE_NAMES: Readonly<Record<StaffAccountRole, string>> = Object.freeze({
  master: 'Master',
  stateAdmin: 'State Admin',
  superAdmin: 'Super Admin',
  admin: 'Admin',
});

/** "Under Admin": what a role that Master made is a part of (D-546). */
export const underRole = (base: AreaRole): string => `Under ${ROLE_NAMES[base]}`;

/**
 * The words of a role as an audit entry keeps it. A sub-role is there by its id, whose name may
 * have changed since: the role that it is under is in the id itself.
 */
export function roleOfEntry(role: string): { words: string; id: string | null } {
  return isSubRoleId(role)
    ? { words: `A role under ${ROLE_NAMES[baseRoleOf(role)]}`, id: role }
    : { words: role, id: null };
}
