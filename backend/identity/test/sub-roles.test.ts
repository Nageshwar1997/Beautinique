import type { Grant } from '@beautinique/backend-server-kit';
import {
  AREA_ROLES,
  AUDIT_VALUE_MAX_LENGTH,
  auditPermissions,
  gatewayPermissions,
  identityPermissions,
  logisticsPermissions,
  logsPermissions,
  mediaPermissions,
  notifyPermissions,
  STAFF_APPS,
  type AreaRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import {
  appOfGrants,
  appointingGrant,
  MASTER_PERMISSIONS,
  opensApp,
  permissionsOfSubRole,
  SUB_ROLE_CHOICES,
  SYSTEM_ROLES,
} from '../src/grants.ts';
import { nameKeyOf } from '../src/sub-roles.ts';

const under = (base: AreaRole) => `${base}0123456789abcdef01234567` as SubRoleId;
const ALWAYS = [
  'identity.session.read',
  'identity.session.manage',
  'identity.authenticator.use',
  'notify.inbox.read',
  'notify.push.manage',
  'logistics.area.read',
];
const grantOf = (role: string): Grant => ({
  role,
  permission: 'identity.staff.appoint',
  scope: { type: 'global' },
  validFrom: 0,
  validUntil: 1,
});

describe('AC-MASTER-6: what a sub-role may do (D-017, D-546, SR-037)', () => {
  it('is chosen from what the role above it does, and only what a sub-role may do at all', () => {
    expect(SUB_ROLE_CHOICES).toEqual({
      stateAdmin: [
        'logistics.warehouse.manage',
        'logistics.pincode.look',
        'logistics.legal.manage',
      ],
      superAdmin: ['logistics.warehouse.manage', 'logistics.pincode.look'],
      admin: ['logistics.hub.manage', 'logistics.pincode.look'],
    });
    const allowed = new Set<string>(
      [
        ...Object.values(identityPermissions),
        ...Object.values(logisticsPermissions),
        ...Object.values(auditPermissions),
        ...Object.values(gatewayPermissions),
        ...Object.values(logsPermissions),
        ...Object.values(mediaPermissions),
        ...Object.values(notifyPermissions),
      ]
        .filter((permission) => permission.subRoleAllowed)
        .map((permission) => permission.name),
    );
    for (const base of AREA_ROLES) {
      expect(Object.isFrozen(SUB_ROLE_CHOICES[base]), base).toBe(true);
      for (const name of SUB_ROLE_CHOICES[base]) {
        expect(allowed.has(name), name).toBe(true);
        expect(SYSTEM_ROLES[base], name).toContain(name);
        expect(ALWAYS, name).not.toContain(name);
      }
    }
  });

  it('has its own account and the pages of its area always, and what was chosen beside them', () => {
    for (const base of AREA_ROLES) {
      expect(permissionsOfSubRole(under(base), []), base).toEqual(ALWAYS);
      const all = SUB_ROLE_CHOICES[base];
      expect(permissionsOfSubRole(under(base), all), base).toEqual([...ALWAYS, ...all]);
    }
    expect(permissionsOfSubRole(under('admin'), ['logistics.pincode.look'])).toEqual([
      ...ALWAYS,
      'logistics.pincode.look',
    ]);
  });

  it('opens nothing for a permission that it may not have, though the database says it is chosen', () => {
    for (const base of AREA_ROLES) {
      const choices = SUB_ROLE_CHOICES[base];
      const others = MASTER_PERMISSIONS.filter((name) => !choices.includes(name));
      expect(permissionsOfSubRole(under(base), others), base).toEqual(ALWAYS);
      expect(others).toContain('identity.staff.appoint');
      expect(others).toContain('identity.sub_role.manage');
    }
  });

  it('its permissions fit one value of an audit entry, all of them together', () => {
    for (const base of AREA_ROLES) {
      expect(SUB_ROLE_CHOICES[base].join(', ').length).toBeLessThanOrEqual(AUDIT_VALUE_MAX_LENGTH);
    }
  });

  it('opens the app of the role above it, and no other; its emails name that app', () => {
    const appsOf = (role: string) => STAFF_APPS.filter((app) => opensApp([grantOf(role)], app));
    expect(appsOf(under('admin'))).toEqual(['admin']);
    expect(appsOf(under('superAdmin'))).toEqual(['super-admin']);
    expect(appsOf(under('stateAdmin'))).toEqual(['super-admin']);
    expect(appsOf(`x${under('admin')}`)).toEqual([]);
    expect(appOfGrants([{ role: under('admin') }])).toBe('admin');
    expect(appOfGrants([{ role: 'later' }, { role: under('stateAdmin') }])).toBe('super-admin');
  });

  it('SR-037: is given by who gives the role above it, and gives no role itself', () => {
    const may = (by: string, role: AreaRole | SubRoleId) => {
      try {
        return appointingGrant([grantOf('later'), grantOf(by)], role).role === by;
      } catch (error) {
        expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN' });
        return false;
      }
    };
    const givenBy = (base: AreaRole) =>
      ['master', ...AREA_ROLES].filter((by) => may(by, under(base)));
    expect(givenBy('stateAdmin')).toEqual(['master']);
    expect(givenBy('superAdmin')).toEqual(['master', 'stateAdmin']);
    expect(givenBy('admin')).toEqual(['master', 'superAdmin']);
    for (const by of AREA_ROLES) {
      for (const role of AREA_ROLES) {
        expect(may(under(by), role), `${by} ${role}`).toBe(false);
        expect(may(under(by), under(role)), `${by} ${role}`).toBe(false);
      }
    }
  });

  it('two names are one when a reader would take them for one', () => {
    for (const name of ['Pincode Admin', 'pincode  admin', 'Pincode-Admin', 'ＰＩＮＣＯＤＥ admin'])
      expect(nameKeyOf(name), name).toBe('pincodeadmin');
    expect(nameKeyOf('Pincode Admin 2')).toBe('pincodeadmin2');
    // A letter's own marks stay: without them another name would look the same.
    expect(nameKeyOf('हब')).not.toBe(nameKeyOf('हाब'));
  });
});
