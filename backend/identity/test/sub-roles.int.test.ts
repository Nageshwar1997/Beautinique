import { totpCode, totpStep } from '@beautinique/backend-crypto';
import { createOutbox } from '@beautinique/backend-events';
import type { Actor } from '@beautinique/backend-server-kit';
import {
  SESSION_COOKIES,
  type App,
  type AreaRole,
  type SubRoleId,
} from '@beautinique/shared-contracts';
import { MongoServerError, type Collection, type MongoClient } from 'mongodb';
import { beforeEach, describe, expect, test, vi, type MockInstance } from 'vitest';

import type { AccountRecord } from '../src/accounts.ts';
import {
  GRANTS,
  ROLES,
  SUB_ROLE_GRANTS,
  type GrantRecord,
  type SubRoleRecord,
} from '../src/grant-records.ts';
import { createGrants, MASTER_PERMISSIONS, SUB_ROLE_CHOICES, SYSTEM_ROLES } from '../src/grants.ts';
import { INVITES, SUB_ROLE_INVITES, type InviteRecord } from '../src/invite-records.ts';
import { IDENTITY_SUBSCRIPTIONS, type IdentityService } from '../src/service.ts';
import { SESSIONS } from '../src/sessions.ts';
import { createSubRoles } from '../src/sub-roles.ts';
import { integrationRuns, MONGO_PORT } from './utils/containers.ts';
import {
  CHORYASI,
  DAY,
  HAVELI,
  HOUR,
  MAHARASHTRA,
  MULSHI,
  PHRASE,
  PUNE,
  SECOND,
  shown,
  staffBench,
  START,
  SURAT,
  type Answer,
} from './utils/staff-bench.ts';

const runs = await integrationRuns('sub-roles.int.test.ts', [MONGO_PORT]);

const LOOK = 'logistics.pincode.look';
const HUB = 'logistics.hub.manage';
const NONE = 'admin0123456789abcdef01234567';

interface SubRole {
  id: SubRoleId;
  name: string;
  base: AreaRole;
  permissions: string[];
  people: number;
  peopleBefore: number;
  invites: number;
  updatedAt: string;
}

describe.skipIf(!runs)('AC-MASTER-6: the sub-roles that Master makes (D-017, D-546)', () => {
  const bench = staffBench('sub_roles');
  const { clock, codes, emails, alerts, context, db, dbName, audited, call, refusal } = bench;
  const { messageOf, member, actorOf, asOwner, give, invite, allow, openSession, meanwhile } =
    bench;
  let service: IdentityService;
  let owner: AccountRecord;
  let own: MongoClient;
  beforeEach(() => {
    ({ service, owner, own } = bench.now());
  });

  const roles = () => db().collection<SubRoleRecord>(ROLES);
  const subGrants = (accountId: string) =>
    db().collection<GrantRecord>(SUB_ROLE_GRANTS).find({ accountId }).sort({ _id: 1 }).toArray();
  const subInvites = () => db().collection<InviteRecord>(SUB_ROLE_INVITES);

  const create = async (body: Record<string, unknown> = {}, as?: Actor) =>
    call('POST', '/sub-roles', {
      as: as ?? (await asOwner()),
      body: { name: 'Pincode Admin', base: 'admin', permissions: [LOOK], ...body },
    });
  /** One that is there, made a second before now, so that its change has a time of its own. */
  const made = async (body: Record<string, unknown> = {}): Promise<SubRole> => {
    const answer = await create(body);
    expect(answer.status).toBe(201);
    clock.advance(SECOND);
    return answer.json as unknown as SubRole;
  };
  const change = async (of: SubRole, body: Record<string, unknown>, as?: Actor) =>
    call('PUT', `/sub-roles/${of.id}`, {
      as: as ?? (await asOwner()),
      body: { name: of.name, permissions: of.permissions, seen: of.updatedAt, ...body },
    });
  const remove = async (id: string, as?: Actor) =>
    call('DELETE', `/sub-roles/${id}`, { as: as ?? (await asOwner()) });
  const list = async () => {
    const answer = await call('GET', '/sub-roles', { as: await asOwner() });
    expect(answer.status).toBe(200);
    return answer.json as unknown as { subRoles: SubRole[]; choices: Record<AreaRole, string[]> };
  };
  const staffOf = async (query: string) =>
    (await call('GET', `/staff${query}`, { as: await asOwner() })).json['staff'] as Record<
      string,
      unknown
    >[];
  /** The permissions of the account's session in its app, as its next request has them. */
  const sessionOf = async (account: AccountRecord, app: App) => {
    const session = await openSession(account, app);
    return async () => {
      const input = { token: session.access.token, app, background: false } as const;
      const checked = await service.sessions.authenticate(input);
      return 'actor' in checked ? checked.actor.grants.map((grant) => grant.permission) : undefined;
    };
  };

  /** The database, of which one collection's reads are watched or changed. */
  const dbWith = (name: string, change: (collection: Collection) => void) => {
    const changed = own.db(dbName);
    const collection = changed.collection.bind(changed);
    vi.spyOn(changed, 'collection').mockImplementation((asked) => {
      const found = collection(asked);
      if (asked === name) change(found);
      return found;
    });
    return changed;
  };
  /** The part of the service over such a database. */
  const partsWith = (
    name: string,
    change: (collection: Collection) => void,
    sessions: Pick<IdentityService['sessions'], 'forgetAccounts'> = service.sessions,
  ) => {
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: IDENTITY_SUBSCRIPTIONS,
      clock,
    });
    return createSubRoles({ client: own, db: dbWith(name, change), clock, sessions, outbox });
  };

  describe('making one', () => {
    test('it has a name, the role above it and the permissions chosen, with its audit', async () => {
      const answer = await create({ name: '  Pincode Admin ' });
      expect(answer.status).toBe(201);
      const { id, ...view } = answer.json as unknown as SubRole;
      expect(id).toMatch(/^admin[a-f0-9]{24}$/);
      expect(view).toEqual({
        name: 'Pincode Admin',
        base: 'admin',
        permissions: [LOOK],
        people: 0,
        peopleBefore: 0,
        invites: 0,
        updatedAt: START.toISOString(),
      });
      expect(await roles().findOne({ _id: id })).toEqual({
        _id: id,
        system: false,
        name: 'Pincode Admin',
        nameKey: 'pincodeadmin',
        permissions: [LOOK],
        createdAt: START,
        updatedAt: START,
      });
      const [entry, ...rest] = await audited();
      expect(rest).toEqual([]);
      expect(entry).toMatchObject({
        action: 'identity.subRole.created',
        target: { type: 'role', id },
        actor: { accountId: owner._id.toHexString(), role: 'master' },
        scope: { type: 'global' },
      });
      expect(entry?.changes).toEqual(
        shown(null, { name: 'Pincode Admin', base: 'admin', permissions: LOOK }),
      );
      expect(await list()).toEqual({
        subRoles: [answer.json],
        choices: SUB_ROLE_CHOICES,
      });
    });

    test('one that only looks at its area is a role too; the same permission twice is one', async () => {
      const looks = await made({ name: 'Area viewer', permissions: [] });
      expect(looks.permissions).toEqual([]);
      const [entry] = await audited();
      expect(entry?.changes).toContainEqual(
        expect.objectContaining({ field: 'permissions', after: 'none' }),
      );
      const both = await made({ name: 'Hub keeper', permissions: [LOOK, HUB, LOOK] });
      // In the order of the choices, whatever the form's.
      expect(both.permissions).toEqual([HUB, LOOK]);
      expect((await list()).subRoles.map(({ name }) => name)).toEqual([
        'Area viewer',
        'Hub keeper',
      ]);
    });

    test('SR-037: a permission that it may not have is a 400 straight from the API, and nothing is made', async () => {
      const as = await asOwner();
      for (const base of ['admin', 'superAdmin', 'stateAdmin'] as const) {
        const choices = SUB_ROLE_CHOICES[base];
        const refused = [...MASTER_PERMISSIONS, 'orders.everything'].filter(
          (name) => !choices.includes(name),
        );
        const answers = await Promise.all(
          refused.map((name) =>
            create({ name: 'Too much', base, permissions: [...choices, name] }, as),
          ),
        );
        for (const [index, answer] of answers.entries()) {
          expect(refusal(answer), refused[index]).toEqual([
            400,
            'VALIDATION_FAILED',
            'permissions',
          ]);
        }
      }
      // Neither does a change put one in.
      const role = await made();
      for (const name of ['identity.staff.appoint', 'logistics.warehouse.manage']) {
        expect(refusal(await change(role, { permissions: [LOOK, name] })), name).toEqual([
          400,
          'VALIDATION_FAILED',
          'permissions',
        ]);
      }
      expect((await list()).subRoles).toEqual([role]);
      expect(await audited()).toHaveLength(1);
    });

    test('a name that a role has already is a 409 at its field, also when two come at once', async () => {
      await made();
      for (const name of [
        'pincode-admin',
        'Master',
        'State Admin',
        'super admin',
        'ADMIN',
        'Customer',
      ]) {
        const answer = await create({ name });
        expect(refusal(answer), name).toEqual([409, 'IDENTITY_SUB_ROLE_EXISTS', 'name']);
        expect(messageOf(answer)).toBe('There is a role with this name already. Choose another.');
      }
      const twins = await Promise.all([create({ name: 'Twin' }), create({ name: 'twin' })]);
      expect(twins.map(({ status }) => status).sort()).toEqual([201, 409]);
      const other = await made({ name: 'Other' });
      expect(refusal(await change(other, { name: 'Pincode Admin' }))).toEqual([
        409,
        'IDENTITY_SUB_ROLE_EXISTS',
        'name',
      ]);
      expect(refusal(await change(other, { name: 'Admin' }))).toEqual([
        409,
        'IDENTITY_SUB_ROLE_EXISTS',
        'name',
      ]);
      expect((await list()).subRoles).toHaveLength(3);
    });

    test('the list is by their names, and counts who has a place now', async () => {
      for (const name of ['Gamma', 'alpha', 'Beta']) await made({ name });
      const [alpha] = (await list()).subRoles;
      const account = await member('asha@example.com', alpha?.id as SubRoleId, [HAVELI]);
      const counts = async () =>
        (await list()).subRoles.map(({ name, people, peopleBefore }) => [
          name,
          people,
          peopleBefore,
        ]);
      const byName = [
        ['alpha', 1, 0],
        ['Beta', 0, 0],
        ['Gamma', 0, 0],
      ];
      expect(await counts()).toEqual(byName);
      // The names' index has that order too: without it the list still asks for it.
      const hidden = (yes: boolean) =>
        db().command({ collMod: ROLES, index: { name: 'nameKey_unique', hidden: yes } });
      await hidden(true);
      try {
        expect(await counts()).toEqual(byName);
      } finally {
        await hidden(false);
      }
      // A place that begins tomorrow is not one of now.
      const tomorrow = new Date(clock.now().getTime() + DAY);
      await db()
        .collection(SUB_ROLE_GRANTS)
        .updateOne({ accountId: account._id.toHexString() }, { $set: { validFrom: tomorrow } });
      expect((await counts())[0]).toEqual(['alpha', 0, 1]);
    });

    test('SR-037: only Master, in Master’s app and with a fresh code; who may not gets a 403', async () => {
      const role = await made();
      const asked = [
        ['POST', '/sub-roles', { name: 'More', base: 'admin', permissions: [] }],
        ['PUT', `/sub-roles/${role.id}`, { name: 'More', permissions: [], seen: role.updatedAt }],
        ['DELETE', `/sub-roles/${role.id}`, undefined],
      ] as const;
      const stateAdmin = await member('meera@example.com', 'stateAdmin', [MAHARASHTRA]);
      const holder = await member('asha@example.com', role.id, [HAVELI]);
      for (const [method, path, body] of asked) {
        const as = async (actor: Promise<Actor>) =>
          refusal(await call(method, path, { as: await actor, body }));
        expect(refusal(await call(method, path, { body })), path).toEqual([401, 'UNAUTHENTICATED']);
        expect(await as(actorOf(stateAdmin)), path).toEqual([403, 'FORBIDDEN']);
        expect(await as(actorOf(holder)), path).toEqual([403, 'FORBIDDEN']);
        expect(await as(actorOf(owner, { app: 'super-admin' })), path).toEqual([403, 'FORBIDDEN']);
        const stale = actorOf(owner, { stepUpUntil: clock.now().getTime() });
        expect(await as(stale), path).toEqual([403, 'STEP_UP_REQUIRED']);
      }
      // Its own app does not have the list: it is given the names alone (`/staff/roles`, D-547).
      const inOwnApp = await actorOf(stateAdmin, { app: 'super-admin' });
      expect(refusal(await call('GET', '/sub-roles', { as: inOwnApp }))).toEqual([
        403,
        'FORBIDDEN',
      ]);
      expect(refusal(await call('GET', '/sub-roles', { as: await actorOf(holder) }))).toEqual([
        403,
        'FORBIDDEN',
      ]);
      expect((await list()).subRoles).toEqual([{ ...role, people: 1 }]);
    });
  });

  describe('giving one', () => {
    /** Accepts the last invite sent, as its person does, and gives back the way to sign in. */
    const accept = async (email: string, app: App) => {
      const token = codes.at(-1)?.code ?? '';
      const started = await call('POST', '/setup/authenticator', { body: { token, app } });
      expect(started.status).toBe(200);
      const secret = String(started.json['secret']);
      const code = () => totpCode(secret, totpStep(clock.now().getTime()));
      const done = await call('POST', '/setup/finish', {
        body: { token, password: PHRASE, code: code(), app },
      });
      expect(done.status).toBe(200);
      return async (into: App): Promise<Answer> => {
        clock.advance(30 * SECOND);
        const first = await call('POST', '/sign-in', {
          body: { email, password: PHRASE, app: into },
        });
        return call('POST', '/sign-in/authenticator', {
          body: { challengeId: first.json['challengeId'], app: into, code: code() },
          cookies: { [SESSION_COOKIES.device]: first.cookies.get(SESSION_COOKIES.device) ?? '' },
        });
      };
    };

    test('by an invite to a new account, which does in its place what was chosen and nothing else', async () => {
      const role = await made();
      await allow('asha@example.com');
      const sent = await invite(await asOwner(), { role: role.id });
      expect(sent.status).toBe(201);
      const subRole = { id: role.id, name: 'Pincode Admin', base: 'admin', deleted: false };
      expect(sent.json).toMatchObject({ role: null, subRole, place: { code: HAVELI } });
      expect(codes).toEqual([expect.objectContaining({ to: 'asha@example.com', app: 'admin' })]);
      // Apart from the invites to a role of an area, which an app of before reads alone.
      const waiting = await call('GET', '/invites', { as: await asOwner() });
      expect(waiting.json).toEqual({ invites: [], subRoleInvites: [sent.json] });
      expect((await list()).subRoles).toEqual([{ ...role, invites: 1 }]);
      // In another app its code says which app it is for.
      const token = codes[0]?.code ?? '';
      const elsewhere = await call('POST', '/setup/authenticator', {
        body: { token, app: 'super-admin' },
      });
      expect(refusal(elsewhere)).toEqual([400, 'IDENTITY_INVITE_OTHER_APP']);
      expect(messageOf(elsewhere)).toContain('the Admin app');

      const enter = await accept('asha@example.com', 'admin');
      expect(await subInvites().countDocuments({})).toBe(0);
      const account = (await service.accounts.byEmail(
        'asha@example.com',
        'staff',
      )) as AccountRecord;
      const id = account._id.toHexString();
      expect(await subGrants(id)).toEqual([
        expect.objectContaining({
          role: role.id,
          scope: { type: 'subDistrict', id: String(HAVELI) },
          grantedBy: owner._id.toHexString(),
          validUntil: new Date('2027-06-30T18:30:00.000Z'),
        }),
      ]);
      expect((await enter('admin')).status).toBe(200);
      for (const app of ['super-admin', 'master'] as const) {
        expect(refusal(await enter(app)), app).toEqual([403, 'IDENTITY_NO_ROLE_HERE']);
      }

      const grants = await service.grants.of(id);
      const place = { type: 'subDistrict', id: String(HAVELI) };
      expect(grants.map(({ permission, scope }) => [permission, scope])).toEqual([
        ['identity.session.read', { type: 'self' }],
        ['identity.session.manage', { type: 'self' }],
        ['identity.authenticator.use', { type: 'self' }],
        ['notify.inbox.read', { type: 'self' }],
        ['notify.push.manage', { type: 'self' }],
        ['logistics.area.read', place],
        [LOOK, place],
      ]);
      expect(new Set(grants.map((grant) => grant.role))).toEqual(new Set([role.id]));

      expect(await staffOf('?find=asha')).toEqual([
        expect.objectContaining({
          accountId: id,
          role: null,
          subRole,
          grants: [expect.objectContaining({ lastDay: '2027-06-30' })],
        }),
      ]);
      expect(await staffOf(`?role=${role.id}`)).toHaveLength(1);
      expect(await staffOf('?role=admin')).toEqual([]);
      expect((await list()).subRoles).toEqual([{ ...role, people: 1 }]);
      // The audit and the owner's alert have the role's name.
      const entries = await audited();
      const fields = {
        role: 'Pincode Admin',
        place: `subDistrict:${String(HAVELI)}`,
        lastDay: '2027-06-30',
      };
      for (const action of ['identity.invite.created', 'identity.invite.accepted']) {
        expect(entries.find((entry) => entry.action === action)?.changes, action).toEqual(
          shown(null, fields),
        );
      }
      expect(alerts).toEqual([
        expect.objectContaining({
          kind: 'identity.grant.given',
          details: { accountId: id, ...fields },
        }),
      ]);
    });

    test('its invite is sent again and cancelled as any other, and a wrong code takes a try', async () => {
      const role = await made({ base: 'superAdmin', name: 'Warehouse keeper', permissions: [] });
      await allow('asha@example.com');
      const as = await asOwner();
      const sent = await invite(as, { role: role.id, placeCode: PUNE });
      const path = `/invites/${String(sent.json['id'])}`;
      const first = codes[0]?.code ?? '';
      const again = await call('POST', `${path}/send`, { as });
      expect(again.json).toMatchObject({
        id: sent.json['id'],
        role: null,
        subRole: { id: role.id },
      });
      expect(codes).toHaveLength(2);
      expect(codes[1]).toMatchObject({ app: 'super-admin' });
      const start = (token: string) =>
        call('POST', '/setup/authenticator', { body: { token, app: 'super-admin' } });
      expect(refusal(await start(first))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      const token = codes[1]?.code ?? '';
      expect((await start(token)).status).toBe(200);
      const wrong = await call('POST', '/setup/finish', {
        body: { token, password: PHRASE, code: '000000', app: 'super-admin' },
      });
      expect(refusal(wrong)).toEqual([400, 'IDENTITY_CODE_WRONG']);
      expect((await subInvites().findOne({}))?.attempts).toBe(1);
      expect((await call('DELETE', path, { as })).status).toBe(204);
      expect(await subInvites().countDocuments({})).toBe(0);
      expect(refusal(await call('DELETE', path, { as }))).toEqual([404, 'NOT_FOUND']);
      const actions = (await audited()).map((entry) => entry.action);
      expect(actions.slice(-2)).toEqual(['identity.invite.sentAgain', 'identity.invite.cancelled']);
    });

    test('an email has one invite, whichever role it is to; a role that is not there is a 422', async () => {
      const role = await made();
      const as = await asOwner();
      await allow('asha@example.com');
      await allow('ravi@example.com');
      const exists = [409, 'IDENTITY_INVITE_EXISTS', 'email'];
      expect((await invite(as, { role: role.id })).status).toBe(201);
      expect(refusal(await invite(as, { role: role.id }))).toEqual(exists);
      expect(refusal(await invite(as, {}))).toEqual(exists);
      expect((await invite(as, { email: 'ravi@example.com' })).status).toBe(201);
      expect(refusal(await invite(as, { email: 'ravi@example.com', role: role.id }))).toEqual(
        exists,
      );
      await allow('kavya@example.com');
      const nowhere = await invite(as, { email: 'kavya@example.com', role: NONE });
      expect(refusal(nowhere)).toEqual([422, 'IDENTITY_SUB_ROLE_NOT_FOUND', 'role']);
      expect(messageOf(nowhere)).toBe('There is no such role now. Choose it again.');
      expect(await subInvites().countDocuments({})).toBe(1);
      expect(codes).toHaveLength(2);
    });

    test('never to an account that is there: it has one role for good (D-017)', async () => {
      const role = await made();
      await member('asha@example.com', 'admin', [HAVELI]);
      expect(refusal(await invite(await asOwner(), { role: role.id }))).toEqual([
        409,
        'IDENTITY_STAFF_EXISTS',
        'email',
      ]);
    });

    test('SR-037: a State Admin and a Super Admin give those of the role below, in the own area: outside it a 404, another a 403', async () => {
      const ofAdmin = await made();
      const ofSuperAdmin = await made({ name: 'Warehouse keeper', base: 'superAdmin' });
      const ofStateAdmin = await made({ name: 'Legal keeper', base: 'stateAdmin' });
      const meera = await actorOf(await member('meera@example.com', 'stateAdmin', [MAHARASHTRA]));
      const kavya = await actorOf(await member('kavya@example.com', 'superAdmin', [PUNE]));
      await allow('asha@example.com');
      const asked = async (as: Actor, role: SubRole, placeCode: number) =>
        refusal(await invite(as, { role: role.id, placeCode }));
      expect(await asked(meera, ofSuperAdmin, SURAT)).toEqual([404, 'NOT_FOUND']);
      expect(await asked(meera, ofAdmin, HAVELI)).toEqual([403, 'FORBIDDEN']);
      expect(await asked(meera, ofStateAdmin, MAHARASHTRA)).toEqual([403, 'FORBIDDEN']);
      expect(await asked(kavya, ofAdmin, CHORYASI)).toEqual([404, 'NOT_FOUND']);
      expect(await asked(kavya, ofSuperAdmin, PUNE)).toEqual([403, 'FORBIDDEN']);
      expect(codes).toEqual([]);
      expect((await invite(meera, { role: ofSuperAdmin.id, placeCode: PUNE })).status).toBe(201);
      // One more place for an account that has one asks the same.
      const ravi = await member('ravi@example.com', ofAdmin.id, [HAVELI]);
      expect((await give(kavya, ravi, MULSHI)).status).toBe(201);
      expect(refusal(await give(kavya, ravi, CHORYASI))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await give(meera, ravi, MULSHI))).toEqual([403, 'FORBIDDEN']);
      const given = (await audited()).filter((one) => one.action === 'identity.grant.given');
      expect(given).toEqual([
        expect.objectContaining({ scope: { type: 'district', id: String(PUNE) } }),
      ]);
    });

    test('SR-037: who has one gives nobody a role, not even with the permission in the database', async () => {
      const role = await made({ base: 'superAdmin', name: 'District helper', permissions: [] });
      await roles().updateOne(
        { _id: role.id },
        { $set: { permissions: ['identity.staff.appoint', 'identity.staff.read', LOOK] } },
      );
      const kavya = await member('kavya@example.com', role.id, [PUNE]);
      const names = (await service.grants.of(kavya._id.toHexString())).map((one) => one.permission);
      expect(names).toContain(LOOK);
      expect(names).not.toContain('identity.staff.appoint');
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      expect(refusal(await give(await actorOf(kavya), asha, MULSHI))).toEqual([403, 'FORBIDDEN']);
      // As if the permission had come through all the same: the role itself appoints nobody.
      const [grant] = await service.grants.of(kavya._id.toHexString());
      const scope = { type: 'district' as const, id: String(PUNE) };
      const forged = await actorOf(kavya, {
        grants: [
          { ...(grant as Actor['grants'][number]), permission: 'identity.staff.appoint', scope },
        ],
      });
      expect(refusal(await give(forged, asha, MULSHI))).toEqual([403, 'FORBIDDEN']);
      // Nor themself, with Master's own grants.
      const both = await actorOf(kavya, { grants: (await asOwner()).grants });
      expect(refusal(await give(both, kavya, SURAT))).toEqual([403, 'FORBIDDEN']);
    });

    test('its last day moves and its place is taken away; with the last one its sessions end', async () => {
      const role = await made();
      const asha = await member('asha@example.com', role.id, [HAVELI, MULSHI]);
      const id = asha._id.toHexString();
      const as = await asOwner();
      const permissions = await sessionOf(asha, 'admin');
      expect(await permissions()).toContain(LOOK);
      const [haveli, mulshi] = await subGrants(id);
      const pathOf = (grant: GrantRecord | undefined) =>
        `/staff/${id}/grants/${String(grant?._id)}`;
      const moved = await call('PUT', pathOf(haveli), { as, body: { lastDay: '2027-01-10' } });
      expect(moved.json).toMatchObject({ lastDay: '2027-01-10', endsSoon: true });
      expect((await subGrants(id))[0]?.validUntil).toEqual(new Date('2027-01-10T18:30:00.000Z'));
      const changed = (await audited()).find((one) => one.action === 'identity.grant.changed');
      expect(changed?.changes).toContainEqual({
        field: 'role',
        shown: true,
        before: 'Pincode Admin',
        after: 'Pincode Admin',
      });
      const sessions = () =>
        db().collection(SESSIONS).countDocuments({ accountId: id, endedAt: null });
      expect((await call('DELETE', pathOf(haveli), { as })).status).toBe(204);
      expect(await permissions()).toContain(LOOK);
      expect((await call('DELETE', pathOf(mulshi), { as })).status).toBe(204);
      expect(await permissions()).toBeUndefined();
      expect(await sessions()).toBe(0);
      expect((await list()).subRoles).toEqual([{ ...role, people: 0, peopleBefore: 1 }]);
      // It is the one role it can have again.
      expect((await give(as, asha, HAVELI)).status).toBe(201);
      expect((await list()).subRoles).toEqual([{ ...role, people: 1, peopleBefore: 0 }]);
    });

    test('30 days before its end its person gets the email of its app, and Master its name', async () => {
      const role = await made({ base: 'superAdmin', name: 'Warehouse keeper', permissions: [] });
      const tick = async () => {
        clock.advance(DAY);
        await service.tick();
      };
      await tick();
      emails.length = 0;
      alerts.length = 0;
      const kavya = await member('kavya@example.com', role.id, [PUNE], '2027-01-15');
      await tick();
      expect(emails).toEqual([
        expect.objectContaining({
          accountId: kavya._id.toHexString(),
          app: 'super-admin',
          kind: 'roleEnding',
        }),
      ]);
      const ending = alerts.filter(({ kind }) => kind === 'identity.grant.ending');
      expect(ending.map(({ details }) => details['role'])).toEqual(['Warehouse keeper']);
      await tick();
      expect(emails).toHaveLength(1);
    });
  });

  describe('changing one', () => {
    test('SR-029: everyone who has it does so from their next request, and audit says what changed', async () => {
      const role = await made({ permissions: [HUB, LOOK] });
      const asha = await sessionOf(await member('asha@example.com', role.id, [HAVELI]), 'admin');
      const ravi = await sessionOf(await member('ravi@example.com', role.id, [MULSHI]), 'admin');
      expect(await asha()).toEqual(expect.arrayContaining([HUB, LOOK]));
      expect(await ravi()).toEqual(expect.arrayContaining([HUB, LOOK]));
      const answer = await change(role, { permissions: [LOOK] });
      expect(answer.status).toBe(200);
      expect(answer.json).toEqual({
        ...role,
        permissions: [LOOK],
        people: 2,
        updatedAt: clock.now().toISOString(),
      });
      for (const permissions of [asha, ravi]) {
        expect(await permissions()).toContain(LOOK);
        expect(await permissions()).not.toContain(HUB);
      }
      const entry = (await audited()).at(-1);
      expect(entry).toMatchObject({
        action: 'identity.subRole.changed',
        target: { type: 'role', id: role.id },
      });
      // The name stayed, and the entry says of which role the permissions are.
      expect(entry?.changes).toEqual([
        ...shown({ name: 'Pincode Admin' }, { name: 'Pincode Admin' }),
        ...shown({ permissions: `${HUB}, ${LOOK}` }, { permissions: LOOK }),
      ]);
      // A new name alone.
      const seen = String(answer.json['updatedAt']);
      clock.advance(SECOND);
      expect((await change(role, { name: 'Looks', permissions: [LOOK], seen })).status).toBe(200);
      expect((await audited()).at(-1)?.changes).toEqual(
        shown({ name: 'Pincode Admin' }, { name: 'Looks' }),
      );
      expect((await staffOf('?find=asha'))[0]?.['subRole']).toMatchObject({ name: 'Looks' });
    });

    test('counts and forgets the sessions of those who have it now, and of nobody else', async () => {
      const role = await made();
      const other = await made({ name: 'Other' });
      const asha = await member('asha@example.com', role.id, [HAVELI, MULSHI]);
      await member('ravi@example.com', other.id, [HAVELI]);
      await member('kavya@example.com', role.id, [HAVELI], '2026-12-30');
      clock.advance(10 * DAY);
      let aggregate: MockInstance | undefined;
      const forgetAccounts = vi.fn(() => Promise.resolve());
      const parts = partsWith(
        SUB_ROLE_GRANTS,
        (grants) => {
          aggregate = vi.spyOn(grants, 'aggregate');
        },
        { forgetAccounts },
      );
      const changed = await parts.change(
        role.id,
        { name: 'Looks', permissions: [], seen: role.updatedAt },
        context,
      );
      expect(changed).toMatchObject({ name: 'Looks', people: 1, peopleBefore: 1 });
      expect(forgetAccounts.mock.calls).toEqual([[[asha._id.toHexString()]]]);
      const [stages] = aggregate?.mock.calls[0] as [Record<string, unknown>[]];
      expect(stages[0]).toEqual({ $match: { role: { $in: [role.id] } } });
    });

    test('does not write over a change that its form had not seen; the same again is done', async () => {
      const role = await made();
      const first = await change(role, { permissions: [HUB] });
      expect(first.status).toBe(200);
      clock.advance(SECOND);
      const late = await change(role, { permissions: [HUB, LOOK] });
      expect(refusal(late)).toEqual([409, 'CONFLICT']);
      expect(messageOf(late)).toBe(
        'Someone changed this role after you opened it, so nothing was saved.',
      );
      // An answer that was lost: the same is asked again, and nothing more is written.
      expect((await change(role, { permissions: [HUB] })).json).toEqual(first.json);
      const changes = (await audited()).filter((one) => one.action === 'identity.subRole.changed');
      expect(changes).toHaveLength(1);
      expect(refusal(await change({ ...role, id: NONE as SubRoleId }, { name: 'Gone' }))).toEqual([
        404,
        'NOT_FOUND',
      ]);
    });

    test('a role of the system is no sub-role: it is not changed or deleted here', async () => {
      const body = { name: 'Admins', permissions: [], seen: START.toISOString() };
      const as = await asOwner();
      for (const id of ['admin', 'master', 'customer']) {
        expect(refusal(await call('PUT', `/sub-roles/${id}`, { as, body })), id).toEqual([
          400,
          'VALIDATION_FAILED',
          'path.subRoleId',
        ]);
        expect(refusal(await remove(id, as)), id).toEqual([
          400,
          'VALIDATION_FAILED',
          'path.subRoleId',
        ]);
      }
    });
  });

  describe('deleting one', () => {
    test('only when nobody has it in a place now and no invite is to it, an old one either', async () => {
      const role = await made();
      const as = await asOwner();
      const inUse = [409, 'IDENTITY_SUB_ROLE_IN_USE'];
      await allow('ravi@example.com');
      const sent = await invite(as, { email: 'ravi@example.com', role: role.id });
      expect(refusal(await remove(role.id))).toEqual(inUse);
      // Its code has ended, and it can still be sent again.
      clock.advance(73 * HOUR);
      expect(refusal(await remove(role.id))).toEqual(inUse);
      await call('DELETE', `/invites/${String(sent.json['id'])}`, { as: await asOwner() });
      const asha = await member('asha@example.com', role.id, [HAVELI]);
      const refused = await remove(role.id);
      expect(refusal(refused)).toEqual(inUse);
      expect(messageOf(refused)).toMatch(/^Someone has this role now, or an invite to it waits\./);
      const id = asha._id.toHexString();
      const [grant] = await subGrants(id);
      await call('DELETE', `/staff/${id}/grants/${String(grant?._id)}`, { as: await asOwner() });

      expect((await remove(role.id)).status).toBe(204);
      expect((await list()).subRoles).toEqual([]);
      expect((await audited()).at(-1)).toMatchObject({
        action: 'identity.subRole.deleted',
        target: { type: 'role', id: role.id },
        changes: shown({ name: 'Pincode Admin', base: 'admin', permissions: LOOK }, null),
      });
      expect(refusal(await remove(role.id))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await change(role, { name: 'Again' }))).toEqual([404, 'NOT_FOUND']);
      // Who had it keeps its name, and gets no other place: the way on is another email.
      expect((await staffOf('?find=asha'))[0]).toMatchObject({
        role: null,
        subRole: { id: role.id, name: 'Pincode Admin', base: 'admin', deleted: true },
        grants: [],
      });
      const more = await give(await asOwner(), asha, HAVELI);
      expect(refusal(more)).toEqual([422, 'IDENTITY_SUB_ROLE_NOT_FOUND']);
      expect(messageOf(more)).toContain('Invite the person on another email.');
      const late = await invite(await asOwner(), { email: 'ravi@example.com', role: role.id });
      expect(refusal(late)).toEqual([422, 'IDENTITY_SUB_ROLE_NOT_FOUND', 'role']);
      expect(await subGrants(id)).toEqual([expect.objectContaining({ _id: grant?._id })]);
      // Its name is free again, for another role.
      const next = await made();
      expect(next.id).not.toBe(role.id);
      expect(next.peopleBefore).toBe(0);
    });

    test('an invite to another one does not keep it', async () => {
      const role = await made();
      const other = await made({ name: 'Other' });
      await allow('ravi@example.com');
      await invite(await asOwner(), { email: 'ravi@example.com', role: other.id });
      expect(refusal(await remove(other.id))).toEqual([409, 'IDENTITY_SUB_ROLE_IN_USE']);
      expect((await remove(role.id)).status).toBe(204);
    });

    test('its last place ended and it was deleted as the last day was moved: the place stays ended', async () => {
      const role = await made();
      const asha = await member('asha@example.com', role.id, [HAVELI], '2027-01-15');
      const id = asha._id.toHexString();
      const [grant] = await subGrants(id);
      clock.set(new Date('2027-01-15T18:29:59.000Z'));
      const as = await asOwner();
      meanwhile(async () => {
        clock.advance(2 * SECOND);
        expect((await remove(role.id, as)).status).toBe(204);
      });
      const path = `/staff/${id}/grants/${String(grant?._id)}`;
      const late = await call('PUT', path, { as, body: { lastDay: '2027-02-15' } });
      expect(refusal(late)).toEqual([409, 'CONFLICT']);
      expect(await subGrants(id)).toEqual([grant]);
    });

    test('a deleted one opens nothing, though a grant of it were in force', async () => {
      const role = await made();
      const asha = await member('asha@example.com', role.id, [HAVELI]);
      await roles().updateOne({ _id: role.id }, { $set: { deletedAt: clock.now() } });
      expect(await service.grants.of(asha._id.toHexString())).toEqual([]);
    });

    test('one deleted as it is given or offered: one of the two happens, never both', async () => {
      const as = await asOwner();
      await allow('ravi@example.com');
      for (let round = 0; round < 6; round += 1) {
        const role = await made({ name: `Round ${String(round)}` });
        const account = await member(`asha${String(round)}@example.com`, role.id, [HAVELI]);
        const id = account._id.toHexString();
        const [grant] = await subGrants(id);
        await call('DELETE', `/staff/${id}/grants/${String(grant?._id)}`, { as });
        const offer = round % 2 === 0;
        const [gone, other] = await Promise.all([
          remove(role.id, as),
          offer
            ? invite(as, { email: 'ravi@example.com', role: role.id })
            : give(as, account, MULSHI),
        ]);
        expect(['204 422', '409 201']).toContain([gone.status, other.status].join(' '));
        await subInvites().deleteMany({});
      }
    });

    test('one given between the deletion’s look and its write is not deleted', async () => {
      const role = await made();
      const account = await member('asha@example.com', role.id, []);
      const id = account._id.toHexString();
      const session = own.startSession();
      let looks = 0;
      const parts = partsWith(SUB_ROLE_INVITES, (waiting) => {
        const findOne: (...input: never[]) => Promise<unknown> = waiting.findOne.bind(waiting);
        vi.spyOn(waiting, 'findOne').mockImplementation(async (...input: unknown[]) => {
          const found = await findOne(...(input as never[]));
          looks += 1;
          // The deletion has seen nobody with it: the role is given now, before it writes.
          if (looks === 1) await session.commitTransaction();
          return found;
        });
      });
      try {
        session.startTransaction();
        expect(await parts.hold(role.id, session)).toBe(true);
        await service.grants.give(
          {
            accountId: id,
            role: role.id,
            code: HAVELI,
            validUntil: new Date('2027-06-30T18:30:00.000Z'),
            grantedBy: owner._id.toHexString(),
          },
          session,
        );
        await expect(parts.remove(role.id, context)).rejects.toMatchObject({
          code: 'IDENTITY_SUB_ROLE_IN_USE',
        });
      } finally {
        await session.endSession();
      }
      // Its write met the other one, so it looked again, and found the role given.
      expect(looks).toBe(2);
      expect((await roles().findOne({ _id: role.id }))?.deletedAt).toBeUndefined();
      expect(await subGrants(id)).toHaveLength(1);
    });
  });

  test('who has none costs no read of the roles, and of the others only theirs are read', async () => {
    const role = await made();
    await made({ name: 'Other' });
    let find: MockInstance | undefined;
    const watch = (watched: Collection) => {
      find = vi.spyOn(watched, 'find');
    };
    const asha = await member('asha@example.com', role.id, [HAVELI]);
    const grants = createGrants(dbWith(ROLES, watch), clock);
    expect(await grants.of(owner._id.toHexString())).not.toEqual([]);
    expect(find).not.toHaveBeenCalled();
    expect(await grants.of(asha._id.toHexString())).not.toEqual([]);
    expect(find?.mock.calls.map(([filter]) => filter as unknown)).toEqual([
      { _id: { $in: [role.id] }, deletedAt: { $exists: false } },
    ]);

    const parts = partsWith(ROLES, watch);
    expect((await parts.among(['admin', 'master']))('admin')).toBeNull();
    expect(find).not.toHaveBeenCalled();
    const known = await parts.among([role.id, 'admin', role.id]);
    expect(known(role.id)).toEqual({
      id: role.id,
      name: 'Pincode Admin',
      base: 'admin',
      deleted: false,
    });
    expect(find?.mock.calls.map(([filter]) => filter as unknown)).toEqual([
      { _id: { $in: [role.id] } },
    ]);
  });

  test('a change that has no audit is not made', async () => {
    const NO_ROOM = 121;
    const role = await made();
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: IDENTITY_SUBSCRIPTIONS,
      clock,
    });
    const failing = createSubRoles({
      client: own,
      db: own.db(dbName),
      clock,
      sessions: service.sessions,
      outbox: {
        ...outbox,
        append: () => Promise.reject(new MongoServerError({ message: 'refused', code: NO_ROOM })),
      },
    });
    const before = await roles().find({}).toArray();
    const input = { name: 'Other', permissions: [] };
    const refused = { code: NO_ROOM };
    await expect(failing.create({ ...input, base: 'admin' }, context)).rejects.toMatchObject(
      refused,
    );
    await expect(
      failing.change(role.id, { ...input, seen: role.updatedAt }, context),
    ).rejects.toMatchObject(refused);
    await expect(failing.remove(role.id, context)).rejects.toMatchObject(refused);
    expect(await roles().find({}).toArray()).toEqual(before);
  });

  test('a change is not kept when who has it cannot be read: a taken permission never stays open', async () => {
    const role = await made({ permissions: [HUB, LOOK] });
    await member('asha@example.com', role.id, [HAVELI]);
    const parts = partsWith(SUB_ROLE_GRANTS, (grants) => {
      vi.spyOn(grants, 'distinct').mockRejectedValue(new Error('no answer'));
    });
    const before = await roles().findOne({ _id: role.id });
    await expect(
      parts.change(
        role.id,
        { name: role.name, permissions: [LOOK], seen: role.updatedAt },
        context,
      ),
    ).rejects.toThrow('no answer');
    expect(await roles().findOne({ _id: role.id })).toEqual(before);
  });

  test('a rollback: what the release before reads has none of them, and its roles are as they were', async () => {
    const role = await made();
    const asha = await member('asha@example.com', role.id, [HAVELI]);
    await allow('ravi@example.com');
    await invite(await asOwner(), { email: 'ravi@example.com', role: role.id });
    // That release knows the grants and the invites of its own roles, each by these two.
    expect(
      await db().collection(GRANTS).countDocuments({ accountId: asha._id.toHexString() }),
    ).toBe(0);
    expect(await db().collection(GRANTS).countDocuments({})).toBe(1);
    expect(await db().collection(INVITES).countDocuments({})).toBe(0);
    const system = await db().collection<{ _id: string }>(ROLES).find({ system: true }).toArray();
    expect(new Map(system.map(({ _id, ...record }) => [_id, record]))).toEqual(
      new Map(
        Object.entries(SYSTEM_ROLES).map(([name, permissions]) => [
          name,
          { system: true, permissions: [...permissions] },
        ]),
      ),
    );
  });
});
