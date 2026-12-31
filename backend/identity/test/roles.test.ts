import type { Grant } from '@beautinique/backend-server-kit';
import {
  APPOINTED_ROLES,
  APPS,
  AREA_ROLES,
  catalogPermissions,
  NATIONAL_ROLES,
  STAFF_APPS,
  type App,
  type AppointedRole,
  type StaffAccountRole,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { describe, expect, it, test } from 'vitest';

import type { AreaGrantRecord, GrantRecord, PlaceRole } from '../src/grant-records.ts';
import {
  appOfGrants,
  appointingGrant,
  endingId,
  endOf,
  givingGrant,
  lastDayOf,
  MASTER_PERMISSIONS,
  opensApp,
  ownGrantsOf,
  rolesGivenBy,
  scopeOf,
  SYSTEM_ROLES,
} from '../src/grants.ts';
import { checkLastDay, endsSoon } from '../src/staff.ts';

const OWN = [
  'identity.session.read',
  'identity.session.manage',
  'identity.authenticator.use',
  'notify.inbox.read',
  'notify.push.manage',
];
const DISTRICT = [
  'logistics.area.read',
  'logistics.district.switch',
  'logistics.sub_district.switch',
  'logistics.warehouse.manage',
  'logistics.pincode.look',
  'logistics.pincode.primary',
  'logistics.pincode.override',
  'identity.staff.read',
  'identity.staff.appoint',
];

const grantOf = (role: string): Grant => ({
  role,
  permission: 'identity.staff.appoint',
  scope: { type: 'global' },
  validFrom: 0,
  validUntil: 1,
});

describe('Master’s permissions (D-491, SR-034)', () => {
  it('has none of what only a seller’s people do, and the rest of identity', () => {
    const ofIdentity = MASTER_PERMISSIONS.filter((name) => name.startsWith('identity.'));
    expect(ofIdentity).not.toContain('identity.store_staff.read');
    expect(ofIdentity).not.toContain('identity.store_staff.manage');
    expect(ofIdentity).not.toContain('identity.authenticator.add');
    expect(ofIdentity).toContain('identity.staff.appoint');
  });
});

describe('the roles of an area (D-426, D-545)', () => {
  it('gives each role its own permissions, and no other', () => {
    const sorted = (names: readonly string[]) => [...names].sort();
    expect(sorted(SYSTEM_ROLES.stateAdmin)).toEqual(
      sorted([...OWN, ...DISTRICT, 'logistics.legal.manage']),
    );
    expect(sorted(SYSTEM_ROLES.superAdmin)).toEqual(sorted([...OWN, ...DISTRICT]));
    expect(sorted(SYSTEM_ROLES.admin)).toEqual(
      sorted([
        ...OWN,
        'logistics.area.read',
        'logistics.sub_district.switch',
        'logistics.hub.manage',
        'logistics.pincode.look',
        'logistics.pincode.primary',
      ]),
    );
    expect(SYSTEM_ROLES.master).toBe(MASTER_PERMISSIONS);
  });

  it('D-553 rules 3 and 4: Seller Ops answers a seller, the Lead alone an appeal, and Master only reads (docs/ARCHITECTURE.md §11 rule 6.5)', () => {
    const { appealAnswer, documentOpen, sellerDecide, sellerRead } = catalogPermissions;
    const having = ({ name }: { name: string }) =>
      Object.entries(SYSTEM_ROLES).flatMap(([role, names]) => (names.includes(name) ? [role] : []));
    expect(having(sellerRead)).toEqual(['master', 'sellerOpsLead', 'sellerOpsExecutive']);
    expect(having(documentOpen)).toEqual(['sellerOpsLead', 'sellerOpsExecutive']);
    expect(having(sellerDecide)).toEqual(['sellerOpsLead', 'sellerOpsExecutive']);
    expect(having(appealAnswer)).toEqual(['sellerOpsLead']);
    // What a seller does in their own store is no role of the staff's.
    expect(having(catalogPermissions.storeRead)).toEqual([]);
    expect(having(catalogPermissions.storeStateAdd)).toEqual([]);
    expect(MASTER_PERMISSIONS).toContain(catalogPermissions.settingsChange.name);
    // Beside these a role of Seller Ops has only what is its own.
    expect([...SYSTEM_ROLES.sellerOpsExecutive].sort()).toEqual(
      [...OWN, sellerRead.name, documentOpen.name, sellerDecide.name].sort(),
    );
    expect(SYSTEM_ROLES.sellerOpsLead).toHaveLength(SYSTEM_ROLES.sellerOpsExecutive.length + 1);
  });

  it('D-553 rule 1: a role is given in the place of its level, or for all of India with none', () => {
    expect(scopeOf('admin', 4185)).toEqual({ type: 'subDistrict', id: '4185' });
    for (const role of NATIONAL_ROLES) {
      expect(scopeOf(role, null)).toEqual({ type: 'national' });
    }
    expect(() => scopeOf('admin', null)).toThrow(
      new RangeError('A role of an area is given in a place.'),
    );
  });

  it('gives no role of an area what is Master’s alone', () => {
    for (const role of AREA_ROLES) {
      for (const name of [
        'identity.allowlist.read',
        'identity.allowlist.change',
        'identity.sub_role.manage',
        'identity.authenticator.reset',
        'logistics.state.switch',
        'logistics.staff_plan.change',
      ]) {
        expect(SYSTEM_ROLES[role]).not.toContain(name);
        expect(MASTER_PERMISSIONS).toContain(name);
      }
    }
  });

  test.each<[StaffAccountRole, AppointedRole[]]>([
    ['master', ['stateAdmin', 'superAdmin', 'admin', 'sellerOpsLead', 'sellerOpsExecutive']],
    ['stateAdmin', ['superAdmin']],
    ['superAdmin', ['admin']],
    ['admin', []],
    ['sellerOpsLead', []],
    ['sellerOpsExecutive', []],
  ])('AC-MASTER-6, SR-037: %s appoints %j, never its own role or one above it', (role, given) => {
    for (const one of APPOINTED_ROLES) {
      const own = grantOf(role);
      if (given.includes(one)) expect(appointingGrant([own], one)).toBe(own);
      else {
        expect(() => appointingGrant([own], one)).toThrow(
          expect.objectContaining({ status: 403, code: 'FORBIDDEN' }),
        );
      }
    }
  });

  it('SR-012: the app of an account is that of its role, and Master’s with none', () => {
    expect(appOfGrants([{ role: 'admin' }, { role: 'admin' }])).toBe('admin');
    expect(appOfGrants([{ role: 'later' }, { role: 'superAdmin' }])).toBe('super-admin');
    expect(appOfGrants([{ role: 'master' }])).toBe('master');
    expect(appOfGrants([{ role: 'later' }])).toBe('master');
    expect(appOfGrants([])).toBe('master');
  });

  it('gives the email of an end one id for as long as the end and the day of the job are the same', () => {
    const grant = (id: string, validUntil: string) =>
      ({ _id: new ObjectId(id), validUntil: new Date(validUntil) }) as AreaGrantRecord;
    const day = '2026-12-27';
    const one = endingId(grant('a'.repeat(24), '2027-01-15T18:30:00.000Z'), day);
    expect(one).toMatch(/^[a-f0-9]{24}$/);
    expect(endingId(grant('a'.repeat(24), '2027-01-15T18:30:00.000Z'), day)).toBe(one);
    expect(endingId(grant('a'.repeat(24), '2027-01-15T18:30:00.000Z'), '2026-12-28')).not.toBe(one);
    expect(endingId(grant('a'.repeat(24), '2027-02-15T18:30:00.000Z'), day)).not.toBe(one);
    expect(endingId(grant('b'.repeat(24), '2027-01-15T18:30:00.000Z'), day)).not.toBe(one);
  });

  it('appoints by the one grant that may, of all that reach the place', () => {
    const right = grantOf('superAdmin');
    expect(appointingGrant([grantOf('admin'), grantOf('later'), right], 'admin')).toBe(right);
    // A role that this version does not know, or no grant at all, appoints nobody.
    expect(() => appointingGrant([grantOf('later')], 'admin')).toThrow(/./);
    expect(() => appointingGrant([], 'admin')).toThrow(/./);
  });

  it('the roles that one gives, the highest first; a sub-role and one of a later version give none', () => {
    expect(rolesGivenBy('master')).toEqual([
      'stateAdmin',
      'superAdmin',
      'admin',
      'sellerOpsLead',
      'sellerOpsExecutive',
    ]);
    expect(rolesGivenBy('stateAdmin')).toEqual(['superAdmin']);
    expect(rolesGivenBy('superAdmin')).toEqual(['admin']);
    for (const role of [
      'admin',
      'sellerOpsLead',
      `superAdmin${'0'.repeat(24)}`,
      'later',
      'toString',
    ]) {
      expect(rolesGivenBy(role), role).toEqual([]);
    }
  });

  it('SR-037: who is not there may still give a role by one grant that is of the role and of the place', () => {
    const held = (role: string, type: string, id?: string) =>
      ({ role, scope: { type, ...(id === undefined ? {} : { id }) } }) as unknown as GrantRecord;
    const area = { state: '27', district: '490', subDistrict: '4185' };
    const gives = (role: string, ...grants: GrantRecord[]) =>
      givingGrant(grants, { role: role as PlaceRole, area });
    const right = held('superAdmin', 'district', '490');
    expect(gives('admin', held('superAdmin', 'district', '459'), right)).toBe(right);
    // A sub-role is given as the role it is under is (D-546 rule 2).
    expect(gives(`admin${'0'.repeat(24)}`, right)).toBe(right);
    const master = held('master', 'global');
    expect(gives('stateAdmin', master)).toBe(master);
    // Another role, another place, the same code at another level, and nothing at all.
    expect(gives('superAdmin', right)).toBeUndefined();
    expect(gives('admin', held('stateAdmin', 'state', '27'))).toBeUndefined();
    expect(gives('admin', held('superAdmin', 'district', '27'))).toBeUndefined();
    expect(gives('admin', held('superAdmin', 'state', '490'))).toBeUndefined();
    expect(gives('admin')).toBeUndefined();
    // Where the place is was not found: only a role of everywhere reaches it.
    const lost = { role: 'admin' as PlaceRole, area: {} };
    expect(givingGrant([right], lost)).toBeUndefined();
    expect(givingGrant([right, master], lost)).toBe(master);
    // A role for all of India is in no area, and one held for it reaches no place.
    const india = { role: 'sellerOpsExecutive' as const, area: {} };
    expect(givingGrant([right, master], india)).toBe(master);
    expect(givingGrant([right, held('sellerOpsLead', 'national')], india)).toBeUndefined();
    expect(givingGrant([held('superAdmin', 'national')], { role: 'admin', area })).toBeUndefined();
  });

  test.each<[string, App[]]>([
    ['master', ['master', 'super-admin', 'admin', 'support-desk']],
    ['stateAdmin', ['super-admin']],
    ['superAdmin', ['super-admin']],
    ['admin', ['admin']],
    ['sellerOpsLead', ['admin']],
    ['sellerOpsExecutive', ['admin']],
    ['later', []],
    ['toString', []],
  ])('D-545: %s opens %j', (role, apps) => {
    expect(STAFF_APPS.filter((app) => opensApp([grantOf(role)], app)).sort()).toEqual(
      [...apps].sort(),
    );
    expect(opensApp([], 'admin')).toBe(false);
  });

  it('D-551: a seller’s own role opens the Seller app and nothing else, with what is its own', () => {
    const own = ownGrantsOf('seller');
    expect(APPS.filter((app) => opensApp(own, app))).toEqual(['seller']);
    expect(own.map((grant) => grant.permission).sort()).toEqual([
      'catalog.application.manage',
      'identity.authenticator.use',
      'identity.consent.give',
      'identity.session.manage',
      'identity.session.read',
      'notify.inbox.read',
    ]);
    for (const grant of own)
      expect(grant).toMatchObject({ role: 'seller', scope: { type: 'self' } });
    // The staff have none of their family alone: each has a grant of a place, or Master's.
    expect(ownGrantsOf('staff')).toEqual([]);
  });
});

describe('the last day of a role (docs/ARCHITECTURE.md §4 rule 5)', () => {
  // 23:30 on 26 December in India; 18:00 of the same day in UTC.
  const NOW = new Date('2026-12-26T18:00:00.000Z');

  it('ends at the IST midnight after it', () => {
    expect(endOf('2027-01-25').toISOString()).toBe('2027-01-25T18:30:00.000Z');
    expect(endOf('2026-12-31').toISOString()).toBe('2026-12-31T18:30:00.000Z');
    expect(lastDayOf(endOf('2027-01-25'))).toBe('2027-01-25');
    // One taken away in the middle of a day had that day.
    expect(lastDayOf(NOW)).toBe('2026-12-26');
  });

  it('is today at the soonest and 365 days away at the latest', () => {
    const problem = (lastDay: string, now = NOW) => {
      try {
        checkLastDay(lastDay, now);
        return undefined;
      } catch (error) {
        return error;
      }
    };
    const refused = (message: string) =>
      expect.objectContaining({
        status: 400,
        details: { issues: [{ path: 'lastDay', message }] },
      }) as unknown;
    expect(problem('2026-12-26')).toBeUndefined();
    expect(problem('2027-12-26')).toBeUndefined();
    expect(problem('2026-12-25')).toEqual(refused('The last day is today or a later day.'));
    expect(problem('2027-12-27')).toEqual(refused('A role is given for 365 days at most.'));
    // The next day in India, and still the same one in UTC.
    const later = new Date('2026-12-26T18:30:00.000Z');
    expect(problem('2026-12-26', later)).toBeDefined();
    expect(problem('2027-12-27', later)).toBeUndefined();
  });

  it('ends soon from 30 days before', () => {
    expect(endsSoon(endOf('2027-01-25'), NOW)).toBe(true);
    expect(endsSoon(endOf('2027-01-26'), NOW)).toBe(false);
    expect(endsSoon(endOf('2026-12-26'), NOW)).toBe(true);
  });
});
