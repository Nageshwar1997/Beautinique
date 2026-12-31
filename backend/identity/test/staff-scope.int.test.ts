import { hashToken, totpCode, totpStep } from '@beautinique/backend-crypto';
import { createOutbox } from '@beautinique/backend-events';
import {
  createFacadeClient,
  inProcessTransport,
  type Actor,
} from '@beautinique/backend-server-kit';
import type { App, AreaRole, SubRoleId } from '@beautinique/shared-contracts';
import { ObjectId, type MongoClient } from 'mongodb';
import { beforeEach, describe, expect, test } from 'vitest';

import type { AccountRecord } from '../src/accounts.ts';
import { identityFacade } from '../src/facade.ts';
import { GRANTS, type GrantRecord } from '../src/grant-records.ts';
import { createInvites, INVITES_MAX, type InvitesDeps } from '../src/invites.ts';
import { IDENTITY_SUBSCRIPTIONS, type IdentityService } from '../src/service.ts';
import { createStaffPlaces, type LogisticsClient } from '../src/staff-places.ts';
import { createSubRoles } from '../src/sub-roles.ts';
import { integrationRuns, MONGO_PORT } from './utils/containers.ts';
import {
  CHORYASI,
  DAY,
  GUJARAT,
  HAVELI,
  HOUR,
  MAHARASHTRA,
  MULSHI,
  NASHIK,
  NIPHAD,
  PHRASE,
  PUNE,
  RETIRED,
  SECOND,
  staffBench,
  START,
  SURAT,
  type Answer,
} from './utils/staff-bench.ts';

const runs = await integrationRuns('staff-scope.int.test.ts', [MONGO_PORT]);
const NOT_FOUND = [404, 'NOT_FOUND'];
const FORBIDDEN = [403, 'FORBIDDEN'];
const ELSEWHERE = [409, 'IDENTITY_STAFF_EXISTS', 'email'];
const INVALID = [400, 'IDENTITY_SETUP_INVALID'];

describe.skipIf(!runs)('the staff of a State Admin and of a Super Admin (`19` ST-5, D-547)', () => {
  const bench = staffBench('staff_scope');
  const { clock, codes, logged, down, clients, switchedOn, dbName, context, db } = bench;
  const { grantsOf, invites, audited, call, refusal, member, actorOf } = bench;
  const { asOwner, give, invite, allow, openSession } = bench;
  let service: IdentityService;
  let owner: AccountRecord;
  let own: MongoClient;
  beforeEach(() => {
    ({ service, owner, own } = bench.now());
  });

  /** As the account asks in its own app. */
  const inApp = (account: AccountRecord, app: App = 'super-admin') => actorOf(account, { app });
  const stateAdmin = (email = 'meera@example.com', state = MAHARASHTRA) =>
    member(email, 'stateAdmin', [state]);
  const superAdmin = (email = 'kavya@example.com', ...districts: number[]) =>
    member(email, 'superAdmin', districts.length === 0 ? [PUNE] : districts);
  type Shown = Record<string, unknown> & { grants: { place: { code: number } | null }[] };
  const staffOf = async (as: Actor, query = '') => {
    const answer = await call('GET', `/staff${query}`, { as });
    expect(answer.status).toBe(200);
    return answer.json['staff'] as Shown[];
  };
  const placesIn = (list: readonly Shown[]) =>
    list.map((one) => [
      one['email'],
      one.grants.map((grant) => grant.place?.code),
      one['elsewhere'],
    ]);
  const subRole = async (base: AreaRole, name: string) => {
    const body = { name, base, permissions: [] };
    const made = await call('POST', '/sub-roles', { as: await asOwner(), body });
    expect(made.status).toBe(201);
    return String(made.json['id']) as SubRoleId;
  };
  const removeFirst = async (account: AccountRecord, as: Actor) => {
    const id = account._id.toHexString();
    const [grant] = await grantsOf(id);
    return call('DELETE', `/staff/${id}/grants/${String(grant?._id)}`, { as });
  };

  describe('the staff list', () => {
    test('AC-MASTER-6: a State Admin has the Super Admins of the own state, and a Super Admin the Admins of the own district', async () => {
      const meera = await stateAdmin();
      const kavya = await superAdmin('kavya@example.com', PUNE, SURAT);
      await superAdmin('ravi@example.com', SURAT);
      await member('asha@example.com', 'admin', [HAVELI, CHORYASI]);
      await member('nila@example.com', 'admin', [NIPHAD]);

      const states = await staffOf(await inApp(meera));
      // Her own place in Surat is said to be elsewhere, and never which it is.
      expect(placesIn(states)).toEqual([['kavya@example.com', [PUNE], true]]);
      expect(JSON.stringify(states)).not.toMatch(/surat|gujarat/i);
      const districts = await staffOf(await inApp(kavya));
      expect(placesIn(districts)).toEqual([['asha@example.com', [HAVELI, CHORYASI], false]]);

      const [, surat] = await grantsOf(kavya._id.toHexString());
      const path = `/staff/${kavya._id.toHexString()}/grants/${String(surat?._id)}`;
      expect((await call('DELETE', path, { as: await asOwner() })).status).toBe(204);
      expect(placesIn(await staffOf(await inApp(kavya)))).toEqual([
        ['asha@example.com', [HAVELI], true],
      ]);
      expect(placesIn(await staffOf(await inApp(meera)))).toEqual([
        ['kavya@example.com', [PUNE], false],
      ]);
      // Master sees each with all of its places, in both apps.
      for (const app of ['master', 'super-admin'] as const) {
        const all = await staffOf(await inApp(owner, app));
        expect(all).toHaveLength(6);
        expect(all.every((one) => one['elsewhere'] === false)).toBe(true);
      }
    });

    test('it has those who had a place there and those of a sub-role; a filter is of what is seen', async () => {
      const meera = await stateAdmin();
      const role = await subRole('superAdmin', 'Warehouse keeper');
      const kavya = await superAdmin();
      await member('ravi@example.com', role, [NASHIK]);
      await superAdmin('uma@example.com', SURAT);
      expect((await removeFirst(kavya, await asOwner())).status).toBe(204);
      const as = await inApp(meera);
      expect(placesIn(await staffOf(as))).toEqual([
        ['ravi@example.com', [NASHIK], false],
        ['kavya@example.com', [], false],
      ]);
      const emails = async (query: string) => (await staffOf(as, query)).map((one) => one['email']);
      expect(await emails('?role=superAdmin')).toEqual(['kavya@example.com']);
      expect(await emails(`?role=${role}`)).toEqual(['ravi@example.com']);
      for (const query of ['?role=stateAdmin', '?role=master', '?find=uma', '?find=meera']) {
        expect(await emails(query), query).toEqual([]);
      }
      expect(await emails('?find=KAV')).toEqual(['kavya@example.com']);
    });

    test('the same code at two levels is two places: a role at the other level is not in the list', async () => {
      const kavya = await superAdmin();
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      await member('uma@example.com', 'superAdmin', [HAVELI]);
      const there = await service.grants.inPlaces([{ type: 'subDistrict', id: String(HAVELI) }]);
      expect(there.map((grant) => grant.accountId)).toEqual([asha._id.toHexString()]);
      expect(placesIn(await staffOf(await inApp(kavya)))).toEqual([
        ['asha@example.com', [HAVELI], false],
      ]);
    });

    test('with no answer from logistics nobody’s own staff are known: it fails, and Master’s still shows', async () => {
      const kavya = await superAdmin();
      const as = await inApp(kavya);
      down.logistics = true;
      for (const path of ['/staff', '/invites']) {
        expect((await call('GET', path, { as })).status, path).toBeGreaterThanOrEqual(500);
        expect((await call('GET', path, { as: await asOwner() })).status, path).toBe(200);
      }
    });

    test('an Admin and a sub-role under any role read none of it', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const role = await subRole('superAdmin', 'Warehouse keeper');
      const ravi = await member('ravi@example.com', role, [PUNE]);
      const paths = [
        '/staff',
        '/staff/roles',
        '/invites',
        `/staff/districts/${String(PUNE)}`,
        `/staff/states/${String(MAHARASHTRA)}`,
      ];
      for (const account of [asha, ravi]) {
        for (const path of paths) {
          expect(refusal(await call('GET', path, { as: await inApp(account) })), path).toEqual(
            FORBIDDEN,
          );
        }
      }
      expect(refusal(await call('GET', '/staff', { as: await inApp(asha, 'admin') }))).toEqual(
        FORBIDDEN,
      );
    });

    test('the roles to give: of an area and the sub-roles under them, by their names', async () => {
      const keeper = await subRole('superAdmin', 'Warehouse keeper');
      const pincodes = await subRole('admin', 'Pincode Admin');
      const auditor = await subRole('stateAdmin', 'Area auditor');
      const rolesOf = async (as: Actor) => (await call('GET', '/staff/roles', { as })).json;
      const named = {
        keeper: { id: keeper, name: 'Warehouse keeper', base: 'superAdmin' },
        pincodes: { id: pincodes, name: 'Pincode Admin', base: 'admin' },
        auditor: { id: auditor, name: 'Area auditor', base: 'stateAdmin' },
      };
      expect(await rolesOf(await asOwner())).toEqual({
        roles: ['stateAdmin', 'superAdmin', 'admin', 'sellerOpsLead', 'sellerOpsExecutive'],
        subRoles: [named.auditor, named.pincodes, named.keeper],
      });
      expect(await rolesOf(await inApp(await stateAdmin()))).toEqual({
        roles: ['superAdmin'],
        subRoles: [named.keeper],
      });
      const kavya = await inApp(await superAdmin());
      expect(await rolesOf(kavya)).toEqual({ roles: ['admin'], subRoles: [named.pincodes] });
      // A deleted one is offered no more.
      const path = `/sub-roles/${pincodes}`;
      expect((await call('DELETE', path, { as: await asOwner() })).status).toBe(204);
      expect(await rolesOf(kavya)).toEqual({ roles: ['admin'], subRoles: [] });
    });
  });

  describe('their changes', () => {
    test('one more place goes to who is in the own list, with the last day and the removal too', async () => {
      const kavya = await superAdmin();
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const nila = await member('nila@example.com', 'admin', [NIPHAD]);
      const as = await inApp(kavya);
      // Of another district: as if the account were not there.
      expect(refusal(await give(as, nila, MULSHI))).toEqual(NOT_FOUND);
      const given = await give(as, asha, MULSHI);
      expect(given.status).toBe(201);
      const id = asha._id.toHexString();
      const path = `/staff/${id}/grants/${String(given.json['id'])}`;
      const moved = await call('PUT', path, { as, body: { lastDay: '2027-02-28' } });
      expect(moved.json).toMatchObject({ lastDay: '2027-02-28' });
      expect((await call('DELETE', path, { as })).status).toBe(204);
      // The one that Master gave is the Super Admin's to take away too, and the sessions end with it.
      const session = await openSession(asha, 'admin');
      expect((await removeFirst(asha, as)).status).toBe(204);
      const input = { token: session.access.token, app: 'admin', background: false } as const;
      expect('actor' in (await service.sessions.authenticate(input))).toBe(false);
      // Who had a place there is given one again.
      expect((await give(as, asha, HAVELI)).status).toBe(201);
      // So is who works elsewhere too.
      const sita = await member('sita@example.com', 'admin', [HAVELI, CHORYASI]);
      expect((await give(as, sita, MULSHI)).status).toBe(201);
      // Audit says by which district each was done.
      const ofGrants = (await audited()).filter((one) => one.action.startsWith('identity.grant.'));
      expect(ofGrants).toHaveLength(6);
      for (const entry of ofGrants) {
        expect(entry).toMatchObject({
          actor: { accountId: kavya._id.toHexString(), role: 'superAdmin' },
          scope: { type: 'district', id: String(PUNE) },
        });
      }
    });

    test('SR-037: not outside the own area, not one’s own, and not one’s equal', async () => {
      const meera = await stateAdmin();
      const ravi = await stateAdmin('ravi@example.com', GUJARAT);
      const kavya = await superAdmin();
      const uma = await superAdmin('uma@example.com', PUNE);
      const surats = await superAdmin('sita@example.com', SURAT);
      const as = await inApp(kavya);
      expect(refusal(await give(as, kavya, NASHIK))).toEqual(NOT_FOUND);
      for (const equal of [kavya, uma]) {
        expect(refusal(await give(as, equal, PUNE))).toEqual(FORBIDDEN);
        expect(refusal(await removeFirst(equal, as))).toEqual(FORBIDDEN);
      }
      // A State Admin's own role is Master's to change, and the other state's is not there at all.
      const above = await inApp(meera);
      expect(refusal(await removeFirst(meera, above))).toEqual(FORBIDDEN);
      expect(refusal(await removeFirst(ravi, above))).toEqual(NOT_FOUND);
      expect(refusal(await removeFirst(surats, above))).toEqual(NOT_FOUND);
      expect(refusal(await give(above, surats, PUNE))).toEqual(NOT_FOUND);
      expect(refusal(await removeFirst(meera, as))).toEqual(NOT_FOUND);
      expect((await audited()).filter((one) => one.action.startsWith('identity.grant.'))).toEqual(
        [],
      );
      // The State Admin may, for a Super Admin whom Master made.
      expect((await removeFirst(uma, above)).status).toBe(204);
    });

    test('SR-063: each change asks for a fresh code in their app too', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const kavya = await superAdmin();
      const app = 'super-admin';
      const old = await actorOf(kavya, { app, stepUpUntil: clock.now().getTime() });
      expect(refusal(await give(old, asha, MULSHI))).toEqual([403, 'STEP_UP_REQUIRED']);
      expect(refusal(await removeFirst(asha, old))).toEqual([403, 'STEP_UP_REQUIRED']);
      expect(refusal(await invite(old, {}))).toEqual([403, 'STEP_UP_REQUIRED']);
    });
  });

  describe('their invites', () => {
    const waiting = async (as: Actor, key: 'invites' | 'subRoleInvites' = 'invites') =>
      ((await call('GET', '/invites', { as })).json[key] as Record<string, unknown>[]).map(
        (one) => [one['email'], one['stopped']],
      );

    test('each sees, sends again and cancels those of the own staff, whoever sent them', async () => {
      const meera = await inApp(await stateAdmin());
      const kavya = await inApp(await superAdmin());
      const role = await subRole('admin', 'Pincode Admin');
      const asked = [
        [await asOwner(), { email: 'ravi@example.com', role: 'superAdmin', placeCode: SURAT }],
        [await asOwner(), { email: 'asha@example.com' }],
        [await asOwner(), { email: 'nila@example.com', placeCode: NIPHAD }],
        [meera, { email: 'uma@example.com', role: 'superAdmin', placeCode: NASHIK }],
        [kavya, { email: 'sita@example.com', role, placeCode: MULSHI }],
      ] as const;
      const ids = new Map<string, string>();
      for (const [as, body] of asked) {
        await allow(body.email);
        const made = await invite(as, body);
        expect(made.status, body.email).toBe(201);
        expect(made.json['stopped']).toBe(false);
        ids.set(body.email, String(made.json['id']));
        clock.advance(SECOND);
      }
      expect(await waiting(meera)).toEqual([['uma@example.com', false]]);
      expect(await waiting(meera, 'subRoleInvites')).toEqual([]);
      expect(await waiting(kavya)).toEqual([['asha@example.com', false]]);
      expect(await waiting(kavya, 'subRoleInvites')).toEqual([['sita@example.com', false]]);
      expect(await waiting(await asOwner())).toHaveLength(4);

      const pathOf = (email: string) => `/invites/${ids.get(email) ?? ''}`;
      const asha = pathOf('asha@example.com');
      expect((await call('POST', `${asha}/send`, { as: kavya })).status).toBe(200);
      expect((await call('DELETE', asha, { as: kavya })).status).toBe(204);
      for (const email of ['nila@example.com', 'ravi@example.com']) {
        const path = pathOf(email);
        expect(refusal(await call('POST', `${path}/send`, { as: kavya })), email).toEqual(
          NOT_FOUND,
        );
        expect(refusal(await call('DELETE', path, { as: kavya })), email).toEqual(NOT_FOUND);
      }
      // The Admin's is the Super Admin's to send, not the State Admin's.
      const nila = pathOf('nila@example.com');
      expect(refusal(await call('DELETE', nila, { as: meera }))).toEqual(FORBIDDEN);
    });

    test('those of others never crowd out the own ones, nor does the same code at another level', async () => {
      const kavya = await inApp(await superAdmin());
      const asked = [
        { email: 'asha@example.com' },
        { email: 'nila@example.com', placeCode: NIPHAD },
        { email: 'uma@example.com', role: 'superAdmin' as const, placeCode: PUNE },
      ];
      for (const body of asked) {
        await allow(body.email);
        expect((await invite(await asOwner(), body)).status).toBe(201);
      }
      // More of another district than a list has at most, each newer than the own one.
      const nila = await invites().findOne({ emailNorm: 'nila@example.com' });
      await invites().insertMany(
        Array.from({ length: INVITES_MAX }, (_, index) => ({
          ...(nila as NonNullable<typeof nila>),
          _id: new ObjectId(),
          emailNorm: `nila${String(index)}@example.com`,
          codeHash: hashToken(`a code of another district ${String(index)}`),
        })),
      );
      // A district whose code is one of the own sub-districts'.
      await invites().updateOne(
        { emailNorm: 'uma@example.com' },
        { $set: { 'scope.id': String(HAVELI) } },
      );
      expect(await waiting(kavya)).toEqual([['asha@example.com', false]]);
    });

    test('off the allowlist: the message says to ask the Master, and nothing is sent', async () => {
      const as = await inApp(await superAdmin());
      const refused = await invite(as, {});
      expect(refusal(refused)).toEqual([422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', 'email']);
      const issue = (answer: Answer) =>
        (answer.json['error'] as { details: { issues: { message: string }[] } }).details.issues[0]
          ?.message;
      expect(issue(refused)).toBe('This email is not on the allowlist. Ask the Master to add it.');
      expect(issue(await invite(await asOwner(), {}))).toBe(
        'This email is not on the allowlist. Add it on the Access page first.',
      );
      expect(codes).toEqual([]);
      expect(await invites().countDocuments({})).toBe(0);
      // The same when an invite that waits is sent again.
      await allow('asha@example.com');
      const made = await invite(as, {});
      await db().collection('allowlist').deleteMany({ emailNorm: 'asha@example.com' });
      const again = await call('POST', `/invites/${String(made.json['id'])}/send`, { as });
      expect(issue(again)).toBe('This email is not on the allowlist. Ask the Master to add it.');
      expect(codes).toHaveLength(1);
    });

    test('an email in use outside the own area says only that: not where, nor what has it', async () => {
      const as = await inApp(await superAdmin());
      const meera = await inApp(await stateAdmin());
      await member('nila@example.com', 'admin', [NIPHAD]);
      await member('asha@example.com', 'admin', [HAVELI]);
      await member('ravi@example.com', 'admin', []);
      await allow('owner+master@example.com');
      for (const [email, placeCode] of [
        ['uma@example.com', NIPHAD],
        ['sita@example.com', MULSHI],
      ] as const) {
        await allow(email);
        expect((await invite(await asOwner(), { email, placeCode })).status).toBe(201);
      }
      const answers = [];
      const outside = ['nila', 'uma', 'ravi', 'meera', 'owner+master'];
      for (const name of outside) {
        const refused = await invite(as, { email: `${name}@example.com` });
        expect(refusal(refused), name).toEqual(ELSEWHERE);
        answers.push({ ...(refused.json['error'] as object), requestId: '' });
      }
      // An account, an invite, an account with no role, a State Admin and Master are all one answer.
      expect(new Set(answers.map((one) => JSON.stringify(one))).size).toBe(1);
      expect(JSON.stringify(answers[0])).toContain('in use outside your area. Ask the Master');
      // In the own area each says what it is, as it does for Master.
      expect(refusal(await invite(as, { email: 'asha@example.com' }))).toEqual(ELSEWHERE);
      const theirs = async (by: Actor, name: string, more: object = {}) =>
        JSON.stringify((await invite(by, { email: `${name}@example.com`, ...more })).json);
      expect(await theirs(as, 'asha')).not.toContain('outside your area');
      expect(await theirs(as, 'sita')).toContain('IDENTITY_INVITE_EXISTS');
      expect(await theirs(await asOwner(), 'nila')).not.toContain('outside your area');
      expect(await theirs(await asOwner(), 'uma')).toContain('IDENTITY_INVITE_EXISTS');
      // An Admin of the own district is not a State Admin's to see.
      const above = { role: 'superAdmin', placeCode: PUNE };
      expect(await theirs(meera, 'asha', above)).toContain('outside your area');
    });

    test('taken by another at the same moment: the later one hears the same', async () => {
      const as = await inApp(await superAdmin());
      await allow('uma@example.com');
      const body = { email: 'uma@example.com' };
      const both = await Promise.all([invite(as, body), invite(as, body), invite(as, body)]);
      expect(both.map((one) => one.status).sort()).toEqual([201, 409, 409]);
      for (const lost of both.filter((one) => one.status === 409)) {
        expect(refusal(lost)).toEqual([409, 'IDENTITY_INVITE_EXISTS', 'email']);
      }
      // By one of another district: all that the later one hears is to ask the Master.
      const other = await inApp(await superAdmin('ravi@example.com', NASHIK));
      for (const email of ['nila@example.com', 'sita@example.com', 'devi@example.com']) {
        await allow(email);
        const two = await Promise.all([
          invite(as, { email }),
          invite(other, { email, placeCode: NIPHAD }),
        ]);
        const later = two.filter((one) => one.status === 409);
        expect(later).toHaveLength(1);
        for (const lost of later) expect(refusal(lost), email).toEqual(ELSEWHERE);
      }
    });
  });

  describe('the sender’s right, looked at again when the invite is accepted (D-547 rule 4)', () => {
    const start = (token: string, app: App = 'admin') =>
      call('POST', '/setup/authenticator', { body: { token, app } });
    const finish = (token: string, secret: string, app: App = 'admin') =>
      call('POST', '/setup/finish', {
        body: {
          token,
          password: PHRASE,
          code: totpCode(secret, totpStep(clock.now().getTime())),
          app,
        },
      });
    /** An invite that a Super Admin sent to an Admin of the own district. */
    const sentBy = async (sender: AccountRecord, body: object = {}) => {
      await allow('asha@example.com');
      const made = await invite(await inApp(sender), { ...body });
      expect(made.status).toBe(201);
      return { id: String(made.json['id']), token: codes.at(-1)?.code ?? '' };
    };
    const stoppedNow = async () =>
      ((await call('GET', '/invites', { as: await asOwner() })).json['invites'] as Shown[]).map(
        (one) => one['stopped'],
      );
    const noAccount = async () => {
      expect(await service.accounts.byEmail('asha@example.com', 'staff')).toBeUndefined();
    };

    test('AC-MASTER-6: while they still may, the invite makes the account, given by them', async () => {
      const kavya = await superAdmin();
      const { token } = await sentBy(kavya);
      const started = await start(token);
      expect(started.status).toBe(200);
      expect((await finish(token, String(started.json['secret']))).status).toBe(200);
      const asha = await service.accounts.byEmail('asha@example.com', 'staff');
      const [grant] = await grantsOf(String(asha?._id));
      expect(grant).toMatchObject({
        role: 'admin',
        scope: { type: 'subDistrict', id: String(HAVELI) },
        grantedBy: kavya._id.toHexString(),
      });
      // Their own role is as it was: that it was looked at is all that is written on it.
      const [kavyas] = await grantsOf(kavya._id.toHexString());
      expect(kavyas).toMatchObject({ kept: 1, validUntil: new Date('2027-06-30T18:30:00.000Z') });
    });

    test('SR-037: taken away before the code is used, it opens nothing until someone who may sends it again', async () => {
      const kavya = await superAdmin();
      const { id, token } = await sentBy(kavya);
      expect(await stoppedNow()).toEqual([false]);
      expect((await removeFirst(kavya, await asOwner())).status).toBe(204);
      expect(refusal(await start(token))).toEqual(INVALID);
      expect(await stoppedNow()).toEqual([true]);
      // Not even known where the place is: a sender with no role at all may give none.
      down.logistics = true;
      expect(await stoppedNow()).toEqual([true]);
      down.logistics = false;
      const uma = await superAdmin('uma@example.com', PUNE);
      const again = await call('POST', `/invites/${id}/send`, { as: await inApp(uma) });
      expect(again.json).toMatchObject({ stopped: false });
      expect(await stoppedNow()).toEqual([false]);
      const fresh = codes.at(-1)?.code ?? '';
      expect(refusal(await start(token))).toEqual(INVALID);
      const started = await start(fresh);
      expect((await finish(fresh, String(started.json['secret']))).status).toBe(200);
    });

    test('taken away between the two steps, the last one makes nothing', async () => {
      const kavya = await superAdmin();
      const { token } = await sentBy(kavya);
      const secret = String((await start(token)).json['secret']);
      expect((await removeFirst(kavya, await asOwner())).status).toBe(204);
      expect(refusal(await finish(token, secret))).toEqual(INVALID);
      await noAccount();
      expect(await invites().countDocuments({})).toBe(1);
      expect((await audited()).map((one) => one.action)).not.toContain('identity.invite.accepted');
    });

    test('ended by itself, or moved to another district, is the same; another role under it is not enough', async () => {
      const kavya = await superAdmin();
      const { token } = await sentBy(kavya);
      const ofKavya = { accountId: kavya._id.toHexString() };
      const grants = () => db().collection<GrantRecord>(GRANTS);
      const [before] = await grantsOf(ofKavya.accountId);
      const steps = [
        { validUntil: clock.now() },
        { validFrom: new Date(START.getTime() + DAY) },
        { scope: { type: 'district', id: String(NASHIK) } },
        { scope: { type: 'state', id: String(PUNE) } },
        { role: 'stateAdmin' },
        { role: 'admin', scope: { type: 'subDistrict', id: String(HAVELI) } },
      ] as Partial<GrantRecord>[];
      for (const step of steps) {
        await grants().updateOne(ofKavya, { $set: step });
        expect(refusal(await start(token)), JSON.stringify(step)).toEqual(INVALID);
        expect(await stoppedNow(), JSON.stringify(step)).toEqual([true]);
        await grants().replaceOne(ofKavya, before as GrantRecord);
      }
      expect((await start(token)).status).toBe(200);
      expect(await stoppedNow()).toEqual([false]);
    });

    test('a State Admin’s, to a Super Admin, is asked the same', async () => {
      const meera = await stateAdmin();
      const app = 'super-admin';
      const { token } = await sentBy(meera, { role: 'superAdmin', placeCode: PUNE });
      const started = await start(token, app);
      expect(started.status).toBe(200);
      const secret = String(started.json['secret']);
      expect((await removeFirst(meera, await asOwner())).status).toBe(204);
      expect(refusal(await finish(token, secret, app))).toEqual(INVALID);
      await noAccount();
    });

    test('where the place is cannot be read: nothing is made and nothing is lost; Master’s needs no answer', async () => {
      const kavya = await superAdmin();
      const { token } = await sentBy(kavya);
      const secret = String((await start(token)).json['secret']);
      down.logistics = true;
      expect((await start(token)).status).toBeGreaterThanOrEqual(500);
      expect((await finish(token, secret)).status).toBeGreaterThanOrEqual(500);
      await noAccount();
      // The list cannot tell either, and does not say that it stopped.
      expect(await stoppedNow()).toEqual([false]);
      down.logistics = false;
      expect((await finish(token, secret)).status).toBe(200);

      await allow('uma@example.com');
      const made = await invite(await asOwner(), { email: 'uma@example.com', placeCode: MULSHI });
      expect(made.status).toBe(201);
      down.logistics = true;
      const masters = codes.at(-1)?.code ?? '';
      const started = await start(masters);
      expect((await finish(masters, String(started.json['secret']))).status).toBe(200);
    });

    test('taken away at the very moment: the removal waits for the accept, or the accept makes nothing', async () => {
      const kavya = await superAdmin();
      const [grant] = await grantsOf(kavya._id.toHexString());
      const { token } = await sentBy(kavya);
      const secret = String((await start(token)).json['secret']);
      const happened: string[] = [];
      let removal: Promise<unknown> | undefined;
      const nobody = () => undefined;
      const places = createStaffPlaces(clients['logistics'] as LogisticsClient, {
        info: nobody,
        warn: nobody,
        error: nobody,
      });
      const askedFor: (string | undefined)[] = [];
      const outbox = createOutbox({
        service: 'identity',
        subscriptions: IDENTITY_SUBSCRIPTIONS,
        clock,
      });
      const parts: InvitesDeps = {
        client: own,
        db: own.db(dbName),
        clock,
        accounts: service.accounts,
        allowlist: service.allowlist,
        credentials: service.credentials,
        authenticators: service.authenticators,
        places: {
          ...places,
          areaOf: (scope, by) => {
            askedFor.push(by.requestId);
            return places.areaOf(scope, by);
          },
        },
        notify: clients['notify'] as InvitesDeps['notify'],
        subRoles: createSubRoles({
          client: own,
          db: own.db(dbName),
          clock,
          sessions: service.sessions,
          outbox,
        }),
        outbox,
        onNotSent: nobody,
        grants: {
          ...service.grants,
          stillGives: async (given, session) => {
            const may = await service.grants.stillGives(given, session);
            removal ??= db()
              .collection<GrantRecord>(GRANTS)
              .updateOne({ _id: grant?._id as ObjectId }, { $set: { validUntil: clock.now() } })
              .then(() => happened.push('removed'));
            // Time enough for the removal, if nothing held it.
            await new Promise((resolve) => setTimeout(resolve, 300));
            happened.push('asked');
            return may;
          },
        },
      };
      const code = totpCode(secret, totpStep(clock.now().getTime()));
      const accepted = await createInvites(parts).accept({
        codeHash: hashToken(token),
        password: PHRASE,
        code,
        app: 'admin',
        context,
      });
      expect(accepted.recoveryCodes).toHaveLength(10);
      await removal;
      expect(happened).toEqual(['asked', 'removed']);
      // The question to logistics is the request's own, to be followed in the logs.
      expect(askedFor).toEqual([context.requestId]);
    });

    test('the two at once over HTTP leave one of the two stories, never half of one', async () => {
      const kavya = await superAdmin();
      const { token } = await sentBy(kavya);
      const secret = String((await start(token)).json['secret']);
      const master = await asOwner();
      const [accepted, removed] = await Promise.all([
        finish(token, secret),
        removeFirst(kavya, master),
      ]);
      expect([200, 400]).toContain(accepted.status);
      expect(removed.status).toBe(204);
      const asha = await service.accounts.byEmail('asha@example.com', 'staff');
      expect(asha === undefined).toBe(accepted.status === 400);
      expect(await invites().countDocuments({})).toBe(accepted.status === 400 ? 1 : 0);
    });
  });

  describe('who answers for the places (`19` ST-5)', () => {
    const LAST = '2027-06-30';
    const ofState = (as: Actor, code = MAHARASHTRA) =>
      call('GET', `/staff/states/${String(code)}`, { as });
    const ofDistrict = (as: Actor, code = PUNE) =>
      call('GET', `/staff/districts/${String(code)}`, { as });
    const PUNE_NAMED = { code: PUNE, name: 'Pune' };
    const NASHIK_NAMED = { code: NASHIK, name: 'Nashik' };

    test('a district has its Admins by sub-district, by name, from when and until which day', async () => {
      const kavya = await superAdmin();
      await member('asha@example.com', 'admin', [HAVELI, MULSHI]);
      clock.advance(HOUR);
      const ravi = await member('ravi@example.com', 'admin', [HAVELI], '2027-01-15');
      const left = await member('left@example.com', 'admin', [MULSHI]);
      expect((await removeFirst(left, await asOwner())).status).toBe(204);
      const role = await subRole('admin', 'Pincode Admin');
      await member('sub@example.com', role, [HAVELI]);
      await member('nila@example.com', 'admin', [NIPHAD]);
      const answer = await ofDistrict(await inApp(kavya));
      expect(answer.status).toBe(200);
      const since = START.toISOString();
      const asha = { name: 'Test asha', since, lastDay: LAST, endsSoon: false };
      expect(answer.json).toEqual({
        admins: [
          { placeCode: HAVELI, ...asha },
          { placeCode: MULSHI, ...asha },
          {
            placeCode: HAVELI,
            name: 'Test ravi',
            since: new Date(START.getTime() + HOUR).toISOString(),
            lastDay: '2027-01-15',
            endsSoon: true,
          },
        ],
      });
      // One from before names were kept has none.
      await db()
        .collection('accounts')
        .updateOne({ _id: ravi._id }, { $unset: { name: '' } });
      const admins = (await ofDistrict(await inApp(kavya))).json['admins'];
      expect(admins).toContainEqual(expect.objectContaining({ name: null, endsSoon: true }));
    });

    test('SR-033: another area is a 404, and a State Admin and Master have the districts too', async () => {
      const meera = await inApp(await stateAdmin());
      const kavya = await inApp(await superAdmin());
      for (const code of [SURAT, NASHIK, 9999]) {
        expect(refusal(await ofDistrict(kavya, code)), String(code)).toEqual(NOT_FOUND);
      }
      expect(refusal(await ofState(kavya))).toEqual(NOT_FOUND);
      for (const code of [PUNE, NASHIK]) {
        expect((await ofDistrict(meera, code)).status).toBe(200);
      }
      expect(refusal(await ofDistrict(meera, SURAT))).toEqual(NOT_FOUND);
      expect(refusal(await ofState(meera, GUJARAT))).toEqual(NOT_FOUND);
      const master = await inApp(owner);
      expect((await ofDistrict(master, SURAT)).status).toBe(200);
      expect((await ofState(master, GUJARAT)).status).toBe(200);
      // The pages are of the Super Admin app alone.
      expect(refusal(await ofState(await asOwner()))).toEqual(FORBIDDEN);
      expect(refusal(await ofState(meera, 0))).toEqual([
        400,
        'VALIDATION_FAILED',
        'path.stateCode',
      ]);
    });

    test('D-549: notify hears which accounts answer for a place now, of the roles themselves only', async () => {
      const meera = await stateAdmin();
      const kavya = await superAdmin();
      const asha = await member('asha@example.com', 'admin', [HAVELI, MULSHI]);
      const ravi = await member('ravi@example.com', 'admin', [HAVELI], '2027-01-15');
      const left = await member('left@example.com', 'admin', [HAVELI]);
      expect((await removeFirst(left, await asOwner())).status).toBe(204);
      // A sub-role sees the sign on the page, and is not told.
      await member('sub@example.com', await subRole('admin', 'Pincode Admin'), [HAVELI]);
      await member('nila@example.com', 'admin', [NIPHAD]);
      const idOf = (account: { _id: ObjectId }) => account._id.toHexString();
      const binding = service.facades[0];
      const facade = createFacadeClient(
        identityFacade,
        inProcessTransport(binding?.facade ?? identityFacade, binding?.implementation as never),
      );
      const ask = (...places: [number, number | null][]) =>
        facade.areaStaff(
          {
            places: places.map(([districtCode, subDistrictCode]) => ({
              stateCode: MAHARASHTRA,
              districtCode,
              subDistrictCode,
            })),
          },
          { actor: undefined, requestId: 'req-1' },
        );
      const above = { superAdmins: [idOf(kavya)], stateAdmins: [idOf(meera)] };
      // In the order asked, each place its own.
      expect(await ask([PUNE, HAVELI], [PUNE, null], [NASHIK, NIPHAD], [PUNE, MULSHI])).toEqual([
        { admins: [idOf(asha), idOf(ravi)], ...above },
        { admins: [], ...above },
        { admins: [expect.any(String)], superAdmins: [], stateAdmins: [idOf(meera)] },
        { admins: [idOf(asha)], ...above },
      ]);
      // A role past its last day answers for nothing.
      clock.set(new Date('2027-01-16T06:00:00.000Z'));
      expect((await ask([PUNE, HAVELI]))[0]?.admins).toEqual([idOf(asha)]);
      expect(await ask()).toEqual([]);
      await expect(ask([0, HAVELI])).rejects.toThrow();
    });

    test('AC-MASTER-6: a state has its Super Admins, and what to put right, which goes by itself', async () => {
      const meera = await inApp(await stateAdmin());
      const kavya = await superAdmin('kavya@example.com', PUNE);
      switchedOn.add(HAVELI).add(MULSHI).add(RETIRED);
      await member('asha@example.com', 'admin', [HAVELI], '2027-01-20');
      const first = await ofState(meera);
      expect(first.json['superAdmins']).toEqual([
        {
          placeCode: PUNE,
          name: 'Test kavya',
          since: START.toISOString(),
          lastDay: LAST,
          endsSoon: false,
        },
      ]);
      const none = { name: null, lastDay: null };
      // Niphad is off and needs nobody yet, and a retired place takes nobody.
      expect(first.json['escalations']).toEqual([
        {
          kind: 'noSuperAdmin',
          role: 'superAdmin',
          district: NASHIK_NAMED,
          subDistrict: null,
          ...none,
        },
        {
          kind: 'noAdmin',
          role: 'admin',
          district: PUNE_NAMED,
          subDistrict: { code: MULSHI, name: 'Mulshi' },
          ...none,
        },
        {
          kind: 'endsSoon',
          role: 'admin',
          district: PUNE_NAMED,
          subDistrict: { code: HAVELI, name: 'Haveli' },
          name: 'Test asha',
          lastDay: '2027-01-20',
        },
      ]);

      // Each put right, and a Super Admin whose role ends soon in their place.
      await member('nila@example.com', 'admin', [MULSHI]);
      await superAdmin('uma@example.com', NASHIK);
      const [ashas] = await db()
        .collection<GrantRecord>(GRANTS)
        .find({ 'scope.id': String(HAVELI) })
        .toArray();
      const at = `/staff/${String(ashas?.accountId)}/grants/${String(ashas?._id)}`;
      const as = await inApp(kavya);
      expect((await call('PUT', at, { as, body: { lastDay: LAST } })).status).toBe(200);
      expect((await ofState(meera)).json['escalations']).toEqual([]);
      const [kavyas] = await grantsOf(kavya._id.toHexString());
      await db()
        .collection<GrantRecord>(GRANTS)
        .updateOne(
          { _id: kavyas?._id as ObjectId },
          { $set: { validUntil: new Date('2027-01-09T18:30:00.000Z') } },
        );
      expect((await ofState(meera)).json['escalations']).toEqual([
        {
          kind: 'endsSoon',
          role: 'superAdmin',
          district: PUNE_NAMED,
          subDistrict: null,
          name: 'Test kavya',
          lastDay: '2027-01-09',
        },
      ]);
    });

    test('a sub-role answers for no place, and with no answer from logistics there is none here', async () => {
      const meera = await inApp(await stateAdmin());
      switchedOn.add(HAVELI);
      const keeper = await subRole('superAdmin', 'Warehouse keeper');
      const pincodes = await subRole('admin', 'Pincode Admin');
      await member('ravi@example.com', keeper, [PUNE]);
      await member('sub@example.com', pincodes, [HAVELI]);
      const { superAdmins, escalations } = (await ofState(meera)).json as {
        superAdmins: unknown[];
        escalations: { kind: string; district: { code: number } }[];
      };
      expect(superAdmins).toEqual([]);
      expect(escalations.map(({ kind, district }) => [kind, district.code])).toEqual([
        ['noSuperAdmin', NASHIK],
        ['noSuperAdmin', PUNE],
        ['noAdmin', PUNE],
      ]);
      down.logistics = true;
      expect((await ofState(meera)).status).toBeGreaterThanOrEqual(500);
      expect((await ofDistrict(meera)).status).toBeGreaterThanOrEqual(500);
      // No page of half an answer: what failed is logged, and the page can be asked for again.
      expect(logged.map(({ level }) => level)).toEqual(['error', 'error']);
    });
  });
});
