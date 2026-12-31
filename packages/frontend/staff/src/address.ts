import { APPOINTED_ROLES, isSubRoleId, LGD_CODE } from '@beautinique/shared-contracts';
import type { AppointedRole, AreaLevel, SubRoleId } from '@beautinique/shared-contracts';

// The addresses of the Staff page (DS-5.6): the tab, the role to look at, and what a new invite
// starts with. A name or an email is never in one, since it is personal.

export const STAFF_PATH = '/staff';

/** The codes of a place and of those above it, as the address keeps them. */
export type PlaceCodes = Partial<Record<AreaLevel, string>>;

/** A role of an area or for all of India (D-553), or one that Master made under one of an area (D-546). */
export type InviteRole = AppointedRole | SubRoleId;

export const isInviteRole = (value: unknown): value is InviteRole =>
  typeof value === 'string' &&
  (APPOINTED_ROLES.some((role) => role === value) || isSubRoleId(value));

// The same names as the address of the delivery settings.
const KEYS = Object.freeze({ state: 'state', district: 'district', subDistrict: 'sub' });
const LEVELS = ['state', 'district', 'subDistrict'] as const;

/** The invite form with its role and its place chosen: the link from the page of that place. */
export function inviteHref(
  role: InviteRole,
  codes: Readonly<Partial<Record<AreaLevel, number>>>,
): string {
  const search = new URLSearchParams({ view: 'invites', role });
  for (const level of LEVELS) {
    const code = codes[level];
    if (code !== undefined) search.set(KEYS[level], String(code));
  }
  return `${STAFF_PATH}?${search.toString()}`;
}

/** What the address asks a new invite to start with. */
export function inviteStart(search: string): { role: InviteRole | null; codes: PlaceCodes } {
  const params = new URLSearchParams(search);
  const role = params.get('role');
  const codes: PlaceCodes = {};
  for (const level of LEVELS) {
    const code = params.get(KEYS[level]);
    if (code !== null && LGD_CODE.test(code)) codes[level] = code;
  }
  return { role: isInviteRole(role) ? role : null, codes };
}
