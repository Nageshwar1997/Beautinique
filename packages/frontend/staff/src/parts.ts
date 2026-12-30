import { dayWords } from '@beautinique/frontend-areas';
import { addIstDays } from '@beautinique/shared-clock';
import { GRANT_DAYS_MAX, type AreaRole } from '@beautinique/shared-contracts';
import { string } from 'zod';

import type { StaffClient } from './client.ts';
import { ROLE_NAMES } from './role-names.ts';

// What the Staff page's tabs have in common (D-545): the role of a person or an invite, its place
// and its last day.

export type StaffMember = Awaited<ReturnType<StaffClient['staff']>>['staff'][number];
export type StaffGrant = StaffMember['grants'][number];
export type StaffInvite = Awaited<ReturnType<StaffClient['invites']>>['invites'][number];
export type GivenRoles = Awaited<ReturnType<StaffClient['givenRoles']>>;
type PlaceView = NonNullable<StaffGrant['place']>;

/** A role that is given in places: a role of an area, or one that Master made under it (D-546). */
export interface PlaceRole {
  /** The role of an area itself, or the one that it is under. */
  base: AreaRole;
  /** The name of one that Master made; `null` for a role of an area. */
  own: string | null;
  /** Master deleted it: who had it keeps it, and gets no other place. */
  deleted: boolean;
}

/** How a person is called: some have no name yet. */
export const nameOf = ({ name, email }: Pick<StaffMember, 'name' | 'email'>): string =>
  name ?? email;

/** The role that a person or an invite has in places: Master's own is the laptop's alone to give. */
export function placeRoleOf({
  role,
  subRole,
}: Pick<StaffMember, 'role' | 'subRole'>): PlaceRole | null {
  if (subRole !== null && subRole !== undefined) {
    return { base: subRole.base, own: subRole.name, deleted: subRole.deleted };
  }
  return role === null || role === 'master' ? null : { base: role, own: null, deleted: false };
}

/** "State Admin", or the name that Master gave it. */
export const roleName = ({ base, own }: PlaceRole): string => own ?? ROLE_NAMES[base];

/** "a State Admin", "an Admin"; one that Master made is said by its name alone. */
export const aRole = ({ base, own }: PlaceRole): string =>
  own ?? `${base === 'admin' ? 'an' : 'a'} ${ROLE_NAMES[base]}`;

/** "Haveli, Pune, Maharashtra"; Master's place is the whole country. */
export const placeWords = (place: PlaceView | null): string =>
  place === null
    ? 'All of India'
    : [place.name, place.within].filter((part) => part !== '').join(', ');

/** The last day that a role can have, from today in India. */
export const lastDayMax = (today: string): string => addIstDays(today, GRANT_DAYS_MAX);

/** A role's last day in a form: from today to a year away. The server checks it again. */
export const lastDayField = (today: string) =>
  // An emptied date or place is `null`, not '': both get the field's own words.
  string('Choose the last day.')
    .min(1, 'Choose the last day.')
    .refine(
      (value) => value >= today && value <= lastDayMax(today),
      `Choose a day from today to ${dayWords(lastDayMax(today))}.`,
    );

export const placeCodeField = string('Choose the place.').min(1, 'Choose the place.');
