import type { Actor, Grant } from '@beautinique/backend-server-kit';
import { identityPermissions } from '@beautinique/shared-contracts';
import { describe, expect, it } from 'vitest';

import { MASTER_PERMISSIONS, MASTER_ROLE } from '../src/grants.ts';
import { sessionPermissionsOf, storeRoleOf } from '../src/routes.ts';

const NOW = new Date('2026-12-12T06:00:00.000Z');
const HOUR = 3_600_000;

const grantOf = (permission: string, extra: Partial<Grant> = {}): Grant => ({
  role: MASTER_ROLE,
  permission,
  scope: { type: 'global' },
  validFrom: NOW.getTime() - HOUR,
  validUntil: NOW.getTime() + HOUR,
  ...extra,
});

const actorOf = (grants: Grant[], extra: Partial<Actor> = {}): Actor => ({
  accountId: 'a'.repeat(24),
  personId: 'b'.repeat(24),
  app: 'master',
  sessionId: 'c'.repeat(24),
  deviceId: 'd'.repeat(24),
  authenticator: true,
  grants,
  ...extra,
});

const { allowlistRead, authenticatorUse, sessionRead } = identityPermissions;

describe('the permissions of a session (D-498)', () => {
  it('gives the permissions of the app’s routes that the account may use, each once', () => {
    const twice = [...MASTER_PERMISSIONS, ...MASTER_PERMISSIONS].map((name) => grantOf(name));
    const names = sessionPermissionsOf(actorOf(twice), NOW);
    expect(names).toContain(sessionRead.name);
    expect(names).toContain(allowlistRead.name);
    expect(new Set(names).size).toBe(names.length);
    // The ops page of D-508: the owner reads it, tries stuck work again and writes the backup's day.
    expect(names).toEqual(
      expect.arrayContaining([
        'gateway.ops_status.read',
        'gateway.dead_letter.retry',
        'gateway.backup.record',
      ]),
    );
  });

  it('D-504: counts one that waits only for a fresh code, with no step-up in force', () => {
    const names = sessionPermissionsOf(actorOf([grantOf(allowlistRead.name)]), NOW);
    expect(names).toEqual([allowlistRead.name]);
  });

  it('gives only the app’s own: the Master allowlist is not an Admin app’s', () => {
    const grants = [grantOf(allowlistRead.name), grantOf(sessionRead.name)];
    expect(sessionPermissionsOf(actorOf(grants, { app: 'admin' }), NOW)).toEqual([
      sessionRead.name,
    ]);
  });

  it('leaves out a grant not in force, and one that needs an authenticator the account lacks', () => {
    const ended = grantOf(sessionRead.name, { validUntil: NOW.getTime() });
    const later = grantOf(allowlistRead.name, { validFrom: NOW.getTime() + 1 });
    expect(sessionPermissionsOf(actorOf([ended, later]), NOW)).toEqual([]);
    const noAuthenticator = actorOf([grantOf(authenticatorUse.name), grantOf(sessionRead.name)], {
      authenticator: false,
    });
    expect(sessionPermissionsOf(noAuthenticator, NOW)).toEqual([sessionRead.name]);
  });

  it('gives nothing to an account with no grants', () => {
    expect(sessionPermissionsOf(actorOf([]), NOW)).toEqual([]);
  });
});

describe('D-554 rule 4: the role that a store’s own staff see on their Home', () => {
  const ofStore = (extra: Partial<Grant>): Grant =>
    grantOf(sessionRead.name, { scope: { type: 'self' }, ...extra });

  it('is the one in force, with its last day in India', () => {
    // The first moment of 1 January in India: the role's last day is the one before.
    const validUntil = Date.parse('2026-12-31T18:30:00.000Z');
    expect(storeRoleOf(actorOf([ofStore({ role: 'sellerFinance', validUntil })]), NOW)).toEqual({
      role: 'sellerFinance',
      lastDay: '2026-12-31',
    });
  });

  it('is none for anybody else, and none once it is over', () => {
    expect(storeRoleOf(actorOf([]), NOW)).toBeUndefined();
    expect(storeRoleOf(actorOf([ofStore({ role: 'seller' })]), NOW)).toBeUndefined();
    const over = ofStore({ role: 'sellerFinance', validUntil: NOW.getTime() });
    expect(storeRoleOf(actorOf([over]), NOW)).toBeUndefined();
  });
});
