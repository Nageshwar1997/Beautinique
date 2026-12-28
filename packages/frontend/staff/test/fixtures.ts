import { addIstDays, istDay } from '@beautinique/shared-clock';
import {
  identityPermissions,
  logisticsPermissions,
  type AreaGap,
  type MyAreas,
  type SubRoleId,
} from '@beautinique/shared-contracts';

import type { GivenRoles, StaffGrant, StaffInvite, StaffMember } from '../src/parts.ts';

// People, invites and places, as the services answer: for the tests and the playground.

export const id = (n: number) => n.toString(16).padStart(24, '0');
export const TODAY = istDay(new Date());
export const YEAR = addIstDays(TODAY, 365);
export const FRESH = '2099-01-01T00:00:00.000Z';
export const OWNER_ID = '6750a1b2c3d4e5f6a7b8c9d0';

/** Whoever appoints, in every app of the areas. */
export const APPOINTER = [
  'identity.session.read',
  identityPermissions.staffRead.name,
  identityPermissions.staffAppoint.name,
  logisticsPermissions.areaRead.name,
];

export const HAVELI_PLACE = {
  level: 'subDistrict',
  code: 4194,
  name: 'Haveli',
  within: 'Pune, Maharashtra',
} as const;
export const PUNE_PLACE = {
  level: 'district',
  code: 490,
  name: 'Pune',
  within: 'Maharashtra',
} as const;

export const grant = (n: number, overrides: Partial<StaffGrant> = {}): StaffGrant => ({
  id: id(n),
  place: HAVELI_PLACE,
  since: '2026-12-20T05:00:00.000Z',
  lastDay: YEAR,
  endsSoon: false,
  ...overrides,
});

export const asha = (overrides: Partial<StaffMember> = {}): StaffMember => ({
  accountId: id(1),
  name: 'Asha Patil',
  email: 'asha@example.com',
  role: 'admin',
  you: false,
  joinedAt: '2026-12-20T05:00:00.000Z',
  grants: [grant(11)],
  ...overrides,
});

export const owner: StaffMember = {
  accountId: OWNER_ID,
  name: null,
  email: 'owner@example.com',
  role: 'master',
  you: true,
  joinedAt: '2026-12-01T05:00:00.000Z',
  grants: [grant(12, { place: null })],
};

export const page = (...staff: StaffMember[]) => ({ staff, next: null });

export const invite = (overrides: Partial<StaffInvite> = {}): StaffInvite => ({
  id: id(21),
  name: 'Meera Rao',
  email: 'meera@example.com',
  role: 'admin',
  place: HAVELI_PLACE,
  lastDay: YEAR,
  sentAt: '2026-12-26T05:00:00.000Z',
  expiresAt: '2026-12-29T05:00:00.000Z',
  expired: false,
  ...overrides,
});

export const CHECKER = `admin${id(31)}` as SubRoleId;
/** A role that Master made (D-546), as an account or an invite has it. */
export const ofChecker = {
  id: CHECKER,
  name: 'Pincode checker',
  base: 'admin',
  deleted: false,
} as const;

/** What each may give (D-547 rule 1): Master, a State Admin and a Super Admin. */
export const MASTER_GIVES: GivenRoles = {
  roles: ['stateAdmin', 'superAdmin', 'admin'],
  subRoles: [{ id: CHECKER, name: 'Pincode checker', base: 'admin' }],
};
export const STATE_ADMIN_GIVES: GivenRoles = { roles: ['superAdmin'], subRoles: [] };
export const SUPER_ADMIN_GIVES: GivenRoles = {
  roles: ['admin'],
  subRoles: [{ id: CHECKER, name: 'Pincode checker', base: 'admin' }],
};

export const WIDE: MyAreas = { wide: true, subDistricts: [] };
const MAHARASHTRA = { code: 27, name: 'Maharashtra' };
const PUNE = { code: 490, name: 'Pune' };
const NASHIK = { code: 487, name: 'Nashik' };
export const HAVELI = { code: 4194, name: 'Haveli', district: PUNE, state: MAHARASHTRA };
export const MULSHI = { code: 4195, name: 'Mulshi', district: PUNE, state: MAHARASHTRA };
export const NIPHAD = { code: 4160, name: 'Niphad', district: NASHIK, state: MAHARASHTRA };
export const mineOf = (...subDistricts: MyAreas['subDistricts']): MyAreas => ({
  wide: false,
  subDistricts,
});

// The place fields read no more of a place than this.
const place = (code: number, name: string, gaps: readonly AreaGap[] = []) => ({ code, name, gaps });
export const PLACES = {
  myAreas: () => WIDE,
  areaStates: () => ({
    items: [place(27, 'Maharashtra'), place(30, 'Goa'), place(99, 'Old State', ['retired'])],
  }),
  areaState: () => ({ districts: [place(490, 'Pune'), place(487, 'Nashik')] }),
  areaDistrict: () => ({ subDistricts: [place(4194, 'Haveli'), place(4195, 'Mulshi')] }),
};
