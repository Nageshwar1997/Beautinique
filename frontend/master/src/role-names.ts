import { ROLE_NAMES } from '@beautinique/frontend-staff';
import { baseRoleOf, isSubRoleId } from '@beautinique/shared-contracts';

/**
 * The words of a role as an audit entry keeps it. A sub-role is there by its id, whose name may
 * have changed since: the role that it is under is in the id itself.
 */
export function roleOfEntry(role: string): { words: string; id: string | null } {
  return isSubRoleId(role)
    ? { words: `A role under ${ROLE_NAMES[baseRoleOf(role)]}`, id: role }
    : { words: role, id: null };
}
