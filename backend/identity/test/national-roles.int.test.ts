import { totpCode, totpStep } from '@beautinique/backend-crypto';
import { sellerStatusChangedEvent } from '@beautinique/shared-contracts';
import { beforeEach, describe, expect, test } from 'vitest';

import type { AccountRecord } from '../src/accounts.ts';
import {
  NATIONAL_GRANTS,
  SELLER_GRANTS,
  type GrantRecord,
  type SellerGrantRecord,
} from '../src/grant-records.ts';
import { NATIONAL_INVITES, type InviteRecord } from '../src/invite-records.ts';
import type { IdentityService } from '../src/service.ts';
import { integrationRuns, MONGO_PORT } from './utils/containers.ts';
import {
  DAY,
  HAVELI,
  HOUR,
  MAHARASHTRA,
  PHRASE,
  PUNE,
  SECOND,
  shown,
  staffBench,
  START,
} from './utils/staff-bench.ts';

const runs = await integrationRuns('national-roles.int.test.ts', [MONGO_PORT]);
const EXECUTIVE = 'sellerOpsExecutive';
const LEAD = 'sellerOpsLead';
const NO_PLACE = 'This role is for all of India, so it has no place.';
const WHICH_PLACE = 'Choose the place.';

describe.skipIf(!runs)('the roles for all of India, and the Account Owner’s (D-553)', () => {
  const bench = staffBench('national');
  const { clock, codes, alerts, asked, db, audited, call, refusal, messageOf } = bench;
  const { member, actorOf, asOwner, give, invite, allow, openSession, down } = bench;
  let service: IdentityService;
  let owner: AccountRecord;
  beforeEach(() => {
    ({ service, owner } = bench.now());
  });

  const nationalOf = (accountId: string) =>
    db().collection<GrantRecord>(NATIONAL_GRANTS).find({ accountId }).toArray();
  const waiting = () => db().collection<InviteRecord>(NATIONAL_INVITES);
  const inviteTo = async (role: string, body: Record<string, unknown> = {}) =>
    invite(await asOwner(), { role, placeCode: null, ...body });
  const accept = async (token: string, app = 'admin') => {
    const started = await call('POST', '/setup/authenticator', { body: { token, app } });
    if (started.status !== 200) return started;
    const code = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
    return call('POST', '/setup/finish', { body: { token, password: PHRASE, code, app } });
  };

  describe('Seller Ops', () => {
    test('invited with no place, the person has the role for all of India, in the Admin app', async () => {
      await allow('asha@example.com');
      const invited = await inviteTo(EXECUTIVE);
      expect(invited.status).toBe(201);
      expect(invited.json).toMatchObject({ role: EXECUTIVE, subRole: null, place: null });
      const record = await waiting().findOne({});
      expect(record).toMatchObject({ role: EXECUTIVE, scope: { type: 'national' } });
      expect(codes).toEqual([
        expect.objectContaining({ app: 'admin', purpose: 'invite', validMinutes: 72 * 60 }),
      ]);
      // Logistics has no place to name.
      expect(asked).toEqual([]);

      expect((await accept(codes[0]?.code ?? '')).status).toBe(200);
      const account = await service.accounts.byEmail('asha@example.com', 'staff');
      const id = String(account?._id);
      const [grant] = await nationalOf(id);
      expect(grant).toMatchObject({
        role: EXECUTIVE,
        scope: { type: 'national' },
        validUntil: new Date('2027-06-30T18:30:00.000Z'),
        grantedBy: owner._id.toHexString(),
      });
      const grants = await service.grants.of(id);
      const scopeOf = (permission: string) =>
        grants.filter((one) => one.permission === permission).map((one) => one.scope);
      expect(scopeOf('catalog.seller.decide')).toEqual([{ type: 'national' }]);
      expect(scopeOf('identity.session.read')).toEqual([{ type: 'self' }]);
      expect(scopeOf('catalog.appeal.answer')).toEqual([]);
      expect(scopeOf('logistics.area.read')).toEqual([]);
      expect(await waiting().countDocuments({})).toBe(0);
      expect(alerts).toEqual([
        expect.objectContaining({ kind: 'identity.grant.given', key: String(grant?._id) }),
      ]);
      const entries = await audited();
      const accepted = entries.find((entry) => entry.action === 'identity.invite.accepted');
      expect(accepted?.changes).toEqual(
        shown(null, { role: EXECUTIVE, place: 'national', lastDay: '2027-06-30' }),
      );
    });

    test('the staff list says all of India, and an invite that waits is there, sent again and cancelled', async () => {
      const lead = await member('lata@example.com', LEAD, [null]);
      await allow('asha@example.com');
      const made = await inviteTo(EXECUTIVE);
      const staff = await call('GET', `/staff?role=${LEAD}`, { as: await asOwner() });
      expect(staff.json['staff']).toEqual([
        expect.objectContaining({
          accountId: lead._id.toHexString(),
          role: LEAD,
          grants: [expect.objectContaining({ place: null })],
        }),
      ]);
      const listed = async () =>
        (await call('GET', '/invites', { as: await asOwner() })).json as {
          invites: unknown[];
          subRoleInvites: unknown[];
        };
      expect(await listed()).toEqual({ invites: [made.json], subRoleInvites: [] });
      const path = `/invites/${String(made.json['id'])}`;
      clock.advance(HOUR);
      const again = await call('POST', `${path}/send`, { as: await asOwner() });
      expect(again.status).toBe(200);
      expect(codes).toHaveLength(2);
      // The code before it opens nothing any more.
      expect((await accept(codes[0]?.code ?? '')).status).toBe(400);
      expect((await call('DELETE', path, { as: await asOwner() })).status).toBe(204);
      expect(await listed()).toEqual({ invites: [], subRoleInvites: [] });
      expect((await accept(codes[1]?.code ?? '')).status).toBe(400);
    });

    test('a role of a place asks for its place, and one of all of India takes none', async () => {
      await allow('asha@example.com');
      const withPlace = await inviteTo(LEAD, { placeCode: HAVELI });
      expect(refusal(withPlace)).toEqual([400, 'VALIDATION_FAILED', 'placeCode']);
      expect(JSON.stringify(withPlace.json)).toContain(NO_PLACE);
      const without = await inviteTo('admin');
      expect(refusal(without)).toEqual([400, 'VALIDATION_FAILED', 'placeCode']);
      expect(JSON.stringify(without.json)).toContain(WHICH_PLACE);
      const lata = await member('lata@example.com', LEAD, [null]);
      const by = await asOwner();
      expect(refusal(await give(by, lata, PUNE))).toEqual([400, 'VALIDATION_FAILED', 'placeCode']);
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      expect(refusal(await give(by, kavya, null))).toEqual([400, 'VALIDATION_FAILED', 'placeCode']);
      expect(codes).toEqual([]);
    });

    test('given once: it is changed, taken away, and given again only after that', async () => {
      const lata = await member('lata@example.com', LEAD, [null], '2027-01-10');
      const id = lata._id.toHexString();
      const by = await asOwner();
      const twice = await give(by, lata, null);
      expect(refusal(twice)).toEqual([409, 'IDENTITY_GRANT_EXISTS']);
      expect(messageOf(twice)).toBe('This account has its role already.');
      const [grant] = await nationalOf(id);
      const path = `/staff/${id}/grants/${String(grant?._id)}`;
      const longer = await call('PUT', path, { as: by, body: { lastDay: '2027-06-30' } });
      expect(longer.status).toBe(200);
      const session = await openSession(lata, 'admin');
      const signedIn = async () =>
        'actor' in
        (await service.sessions.authenticate({
          token: session.access.token,
          app: 'admin',
          background: false,
        }));
      expect(await signedIn()).toBe(true);
      expect((await call('DELETE', path, { as: by })).status).toBe(204);
      // The last role: the session is over at once.
      expect(await signedIn()).toBe(false);
      expect(await service.grants.of(id)).toEqual([]);
      clock.advance(SECOND);
      expect((await give(await asOwner(), lata, null)).status).toBe(201);
      expect(await nationalOf(id)).toHaveLength(1);
      expect(await service.grants.of(id)).not.toEqual([]);
    });

    test('SR-037: Master alone gives it; a State Admin and the Lead do not, and a State Admin sees none of them', async () => {
      const meera = await member('meera@example.com', 'stateAdmin', [MAHARASHTRA]);
      const lata = await member('lata@example.com', LEAD, [null]);
      const ravi = await member('ravi@example.com', EXECUTIVE, [null]);
      await allow('asha@example.com');
      const body = { role: EXECUTIVE, placeCode: null };
      const statewide = await actorOf(meera, { app: 'super-admin' });
      expect(refusal(await invite(statewide, body))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await give(statewide, ravi, null))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await invite(await actorOf(lata, { app: 'admin' }), body))).toEqual([
        403,
        'FORBIDDEN',
      ]);
      const [grant] = await nationalOf(ravi._id.toHexString());
      const path = `/staff/${ravi._id.toHexString()}/grants/${String(grant?._id)}`;
      expect(refusal(await call('DELETE', path, { as: statewide }))).toEqual([404, 'NOT_FOUND']);
      const seen = await call('GET', '/staff', { as: statewide });
      expect(JSON.stringify(seen.json)).not.toContain(EXECUTIVE);
      expect((await inviteTo(EXECUTIVE)).status).toBe(201);
      const invites = await call('GET', '/invites', { as: statewide });
      expect(invites.json).toEqual({ invites: [], subRoleInvites: [] });
    });

    test('the invites that wait are one list, the newest first, whatever their role is of', async () => {
      const made: unknown[] = [];
      for (const [email, body] of [
        ['asha@example.com', { role: EXECUTIVE, placeCode: null }],
        ['bela@example.com', { role: 'admin', placeCode: HAVELI }],
        ['chitra@example.com', { role: LEAD, placeCode: null }],
      ] as const) {
        await allow(email);
        const invited = await invite(await asOwner(), { email, ...body });
        expect(invited.status, email).toBe(201);
        made.unshift(invited.json['id']);
      }
      const listed = await call('GET', '/invites', { as: await asOwner() });
      expect((listed.json['invites'] as { id: string }[]).map(({ id }) => id)).toEqual(made);
    });

    test('one email has one invite, whatever the role is of', async () => {
      await allow('asha@example.com');
      expect((await inviteTo(EXECUTIVE)).status).toBe(201);
      const other = await invite(await asOwner(), {});
      expect(other.status).toBe(409);
      expect(codes).toHaveLength(1);
    });

    test('an invite works while its sender may still give the role, and logistics is not needed', async () => {
      await allow('asha@example.com');
      expect((await inviteTo(LEAD)).status).toBe(201);
      down.logistics = true;
      await db()
        .collection<GrantRecord>('grants')
        .updateOne({ accountId: owner._id.toHexString() }, { $set: { validUntil: clock.now() } });
      expect((await accept(codes[0]?.code ?? '')).status).toBe(400);
      await db()
        .collection<GrantRecord>('grants')
        .updateOne(
          { accountId: owner._id.toHexString() },
          { $set: { validUntil: new Date(START.getTime() + 300 * DAY) } },
        );
      expect((await accept(codes[0]?.code ?? '')).status).toBe(200);
    });

    test('30 days before its end the person and Master are told, with all of India for the place', async () => {
      await member('lata@example.com', LEAD, [null], '2027-01-20');
      const [soon] = await service.grants.endingSoon();
      expect(soon).toMatchObject({ role: LEAD, scope: { type: 'national' } });
      if (soon === undefined) return;
      await service.grants.reminded(soon);
      expect(await service.grants.endingSoon()).toEqual([]);
    });
  });

  describe('the Account Owner', () => {
    const SELLER = 'd'.repeat(24);
    const events = () => {
      const [inbox] = service.inboxes ?? [];
      if (inbox === undefined) throw new Error('identity has no inbox');
      return inbox;
    };
    const news = (accountId: string, status: string, sellerId: string | null, eventId: string) => ({
      subscriber: 'identity',
      payload: JSON.stringify(
        sellerStatusChangedEvent.schema.parse({
          eventId,
          type: sellerStatusChangedEvent.type,
          version: sellerStatusChangedEvent.version,
          occurredAt: clock.now().toISOString(),
          producer: 'catalog',
          correlationId: 'req-approve',
          causationId: 'req-approve',
          actor: { type: 'account', id: 'c'.repeat(24) },
          aggregate: { type: 'seller', id: 'f'.repeat(24), version: 3 },
          data: {
            applicationId: 'f'.repeat(24),
            accountId,
            status,
            sellerId,
            sections: [],
            byAppeal: false,
          },
        }),
      ),
      attempt: 1,
      maxAttempts: 10,
    });
    const seller = async () =>
      service.accounts.create({
        family: 'seller',
        emailNorm: 'shop@example.com',
        personId: owner.personId,
        name: 'Asha Rao',
      });
    const kept = () => db().collection<SellerGrantRecord>(SELLER_GRANTS).find({}).toArray();

    test('D-553 rule 7: an approved application gives the role in the store once, with its audit', async () => {
      const account = await seller();
      const id = account._id.toHexString();
      const first = news(id, 'approved', SELLER, '018f3b1c-0000-7000-8000-000000000001');
      expect(await events().receive(first)).toBe('delivered');
      expect(await audited()).toHaveLength(1);
      expect(await events().receive(first)).toBe('delivered');
      // The same said again by another event is no second role.
      const other = news(id, 'approved', SELLER, '018f3b1c-0000-7000-8000-000000000002');
      expect(await events().receive(other)).toBe('delivered');
      expect(await kept()).toEqual([
        expect.objectContaining({ accountId: id, role: 'accountOwner', sellerId: SELLER }),
      ]);
      expect(await service.grants.ofSeller(id)).toEqual(
        expect.arrayContaining(
          [
            'catalog.store.read',
            'catalog.store_state.add',
            'catalog.store_contacts.change',
            'identity.store_staff.read',
            'identity.store_staff.manage',
          ].map((permission) => ({
            role: 'accountOwner',
            permission,
            scope: { type: 'seller', id: SELLER },
            validFrom: START.getTime(),
          })),
        ),
      );
      const inStore = async (accountId: string) =>
        (await service.grants.ofSeller(accountId)).filter(({ scope }) => scope.type === 'seller');
      expect(await inStore(id)).toHaveLength(5);
      // The store is its owner's alone.
      expect(await inStore(owner._id.toHexString())).toEqual([]);
      const [entry, ...rest] = await audited();
      expect(rest).toEqual([]);
      expect(entry).toMatchObject({
        action: 'identity.grant.given',
        target: { type: 'account', id },
        actor: null,
        requestId: 'req-approve',
      });
      expect(entry?.changes).toEqual(
        shown(null, { role: 'accountOwner', place: `seller:${SELLER}` }),
      );
      // It is a role of the seller's account, and none of the staff's.
      expect(await service.grants.of(id)).toEqual([]);
    });

    test('the other states of an application give nothing', async () => {
      const account = await seller();
      const id = account._id.toHexString();
      for (const [index, status] of ['submitted', 'rejected', 'draft'].entries()) {
        const said = news(id, status, null, `018f3b1c-0000-7000-8000-00000000001${String(index)}`);
        expect(await events().receive(said)).toBe('delivered');
      }
      expect(await kept()).toEqual([]);
      expect(await audited()).toEqual([]);
    });
  });
});
