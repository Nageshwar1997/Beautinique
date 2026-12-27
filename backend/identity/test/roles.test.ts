import type { Grant } from '@beautinique/backend-server-kit';
import {
  AREA_ROLES,
  STAFF_APPS,
  type App,
  type AreaRole,
  type StaffAccountRole,
} from '@beautinique/shared-contracts';
import { ObjectId } from 'mongodb';
import { describe, expect, it, test } from 'vitest';

import type { AreaGrantRecord } from '../src/grant-records.ts';
import {
  appOfGrants,
  appointingGrant,
  endingId,
  endOf,
  lastDayOf,
  MASTER_PERMISSIONS,
  opensApp,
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
  'identity.staff.appoint',
];

const grantOf = (role: string): Grant => ({
  role,
  permission: 'identity.staff.appoint',
  scope: { type: 'global' },
  validFrom: 0,
  validUntil: 1,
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

  it('gives no role of an area what is Master’s alone', () => {
    for (const role of AREA_ROLES) {
      for (const name of [
        'identity.staff.read',
        'identity.allowlist.change',
        'identity.authenticator.reset',
        'logistics.state.switch',
        'logistics.staff_plan.change',
      ]) {
        expect(SYSTEM_ROLES[role]).not.toContain(name);
        expect(MASTER_PERMISSIONS).toContain(name);
      }
    }
  });

  test.each<[StaffAccountRole, AreaRole[]]>([
    ['master', ['stateAdmin', 'superAdmin', 'admin']],
    ['stateAdmin', ['superAdmin']],
    ['superAdmin', ['admin']],
    ['admin', []],
  ])('AC-MASTER-6, SR-037: %s appoints %j, never its own role or one above it', (role, given) => {
    for (const one of AREA_ROLES) {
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

  test.each<[string, App[]]>([
    ['master', ['master', 'super-admin', 'admin']],
    ['stateAdmin', ['super-admin']],
    ['superAdmin', ['super-admin']],
    ['admin', ['admin']],
    ['later', []],
    ['toString', []],
  ])('D-545: %s opens %j', (role, apps) => {
    expect(STAFF_APPS.filter((app) => opensApp([grantOf(role)], app)).sort()).toEqual(
      [...apps].sort(),
    );
    expect(opensApp([], 'admin')).toBe(false);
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
