import type { AreaRole, StaffAccountRole } from '@beautinique/shared-contracts';

// The roles of the staff in words, on the Staff page (D-545) and in an app's own pages.

export const ROLE_NAMES: Readonly<Record<StaffAccountRole, string>> = Object.freeze({
  master: 'Master',
  stateAdmin: 'State Admin',
  superAdmin: 'Super Admin',
  admin: 'Admin',
});

/** "Under Admin": what a role that Master made is a part of (D-546). */
export const underRole = (base: AreaRole): string => `Under ${ROLE_NAMES[base]}`;
