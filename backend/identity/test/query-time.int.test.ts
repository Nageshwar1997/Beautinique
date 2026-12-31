import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { parseKeyring, totpCode, totpStep } from '@beautinique/backend-crypto';
import { createMongoClient, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import {
  CLIENT_IP_HEADER,
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  CONTRACT_ROUTES,
  DATA_NOTICE_VERSIONS,
  SELLER_NOTICE_VERSION,
  SESSION_COOKIES,
  type SubRoleId,
  type App,
} from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type CommandStartedEvent, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { identityFacade } from '../src/facade.ts';
import { ACCOUNT_OWNER_ROLE, SELLER_GRANTS, type SellerGrantRecord } from '../src/grant-records.ts';
import { runMasterOn } from '../src/master.ts';
import { createIdentityService, type IdentityService } from '../src/service.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';
import { readTimesOf, watchedClient } from './utils/watched.ts';

const runs = await integrationRuns('query-time.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 9).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
const START = new Date('2026-12-04T06:00:00.000Z');
const EMAIL = 'owner+master@example.com';
// Phrases the fake leak check knows nothing of, never real ones.
const PHRASE = 'amber kettle orchard sky';
const NEW_PHRASE = 'silver lantern meadow tide';

const ROUTES = new Map<string, (typeof CONTRACT_ROUTES)[number]>(
  CONTRACT_ROUTES.filter((route) => route.id.startsWith('identity.')).map((route) => [
    route.id,
    route,
  ]),
);

interface Ask {
  body?: unknown;
  params?: Record<string, string>;
  status?: number;
}

describe.skipIf(!runs)(
  'docs/ARCHITECTURE.md §10.2 rule 3: the time of the reads of a request',
  () => {
    const clock = createFakeClock(START);
    const dbName = `bq_test_identity_time_${randomUUID().slice(0, 8)}`;
    const jar = new Map<string, string>();
    const called = new Set<string>();
    /** The app of the test's session, as the routes see it. */
    let actsIn: App = 'master';
    // The app of the session that the browser holds.
    let signedInto: App = 'master';
    let emailCode = '';
    let admin: MongoClient;
    /** The service's own client: what runs in a transaction of its own needs its session. */
    let own: MongoClient;
    let started: CommandStartedEvent[];
    let service: IdentityService;
    let server: Server;
    let base: string;

    const facades = ((facade: { service: string }) =>
      ({
        notify: {
          sendCode: ({ code }: { code: string }) => {
            emailCode = code;
            return Promise.resolve(null);
          },
          sendSecurity: () => Promise.resolve(null),
          raiseAlert: () => Promise.resolve(null),
          forgetPush: () => Promise.resolve(null),
        },
        audit: { recordSecurity: () => Promise.resolve(null) },
        logistics: {
          placesOf: ({ places }: { places: { level: string; code: number }[] }) =>
            Promise.resolve(
              places.map(({ level, code }) => ({
                level,
                code,
                name: `Place ${String(code)}`,
                within: '',
                retired: false,
                area: { state: '27', district: '490', subDistrict: String(code) },
              })),
            ),
          placesInside: ({ level }: { level: string }) =>
            Promise.resolve(
              (level === 'district' ? [490] : [4185, 4186]).map((code) => ({
                level,
                code,
                name: `Place ${String(code)}`,
                within: '',
                retired: false,
                area: { state: '27', district: '490', subDistrict: String(code) },
                on: true,
              })),
            ),
        },
      })[facade.service]) as unknown as FacadeResolver;

    /** Looks at every read of an act: each has its time on the server, but in a transaction. */
    async function timed<T>(name: string, act: () => Promise<T>): Promise<T> {
      started.length = 0;
      const result = await act();
      const reads = readTimesOf(started);
      expect({ name, reads }).toEqual({
        name,
        reads: reads.map((read) => read.replace(/\S+$/, String(QUERY_MAX_TIME_MS))),
      });
      return result;
    }

    /** Calls a route as the browser of the test: its cookies go with it, and it keeps the new ones. */
    async function call(routeId: string, { body, params = {}, status = 200 }: Ask = {}) {
      const route = ROUTES.get(routeId);
      if (route === undefined) throw new Error(`No route ${routeId}.`);
      const path = route.path.replace(/:(\w+)/g, (_: string, name: string) => params[name] ?? '');
      return timed(routeId, async () => {
        const answer = await fetch(`${base}${path}`, {
          method: route.method,
          headers: {
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36',
            [CLIENT_IP_HEADER]: '203.0.113.30',
            cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const text = await answer.text();
        expect({ routeId, status: answer.status, text }).toEqual({ routeId, status, text });
        for (const line of answer.headers.getSetCookie()) {
          const [name = '', value = ''] = (line.split(';')[0] ?? '').split('=');
          jar.set(name, value);
        }
        called.add(routeId);
        return (text === '' ? {} : JSON.parse(text)) as Record<string, unknown>;
      });
    }

    beforeAll(async () => {
      admin = createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-identity-time',
        maxPoolSize: 3,
      });
      const watched = watchedClient('identity-query-time');
      started = watched.started;
      own = watched.client;
      service = createIdentityService({
        client: watched.client,
        releaseClient: createMongoClient({
          uri: MONGO_URI,
          appName: 'bq-test-identity-release',
          maxPoolSize: 1,
        }),
        dbName,
        blindKeys: KEYS,
        fieldKeys: TEST_FIELD_KEYS,
        holdKey: TEST_HOLD_KEY,
        ...QUIET_TICKER,
        leakCheck: { name: 'fake', check: () => Promise.resolve('unknown') },
        clock,
        logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
        // The gateway's check: the access cookie's session, with its grants.
        actorOf: async (request): Promise<Actor | undefined> => {
          const cookie = request.get('cookie') ?? '';
          const token = new RegExp(`${SESSION_COOKIES.access}=([^;]+)`).exec(cookie)?.[1];
          if (token === undefined) return undefined;
          const input = { token, app: signedInto, background: false };
          const checked = await service.sessions.authenticate(input);
          return 'actor' in checked ? { ...checked.actor, app: actsIn } : undefined;
        },
        facades,
        delivery: {
          subscribers: TEST_SUBSCRIBERS,
          deliver: () => Promise.resolve('delivered'),
        },
        sleep: () => Promise.resolve(),
        instance: `test-${randomUUID().slice(0, 8)}`,
      });
      await service.start();
      await holdTtls(admin.db(dbName));
      const app = express();
      if (service.router !== undefined) app.use(service.router);
      server = await new Promise<Server>((resolve) => {
        const listening = app.listen(0, '127.0.0.1', () => {
          resolve(listening);
        });
      });
      base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
    });

    afterAll(async () => {
      await new Promise((resolve) => server.close(resolve));
      await service.stop();
      await admin.db(dbName).dropDatabase();
      await admin.close();
    });

    test('every route: each read outside a transaction ends on the server after 2 seconds', async () => {
      const app = 'master';
      let secret = '';
      // A code of a step that has not worked yet.
      const codeNow = () => {
        clock.advance(30_000);
        return totpCode(secret, totpStep(clock.now().getTime()));
      };

      // The first Master's setup, from the laptop's command to the authenticator.
      const lines = await runMasterOn(
        admin,
        admin.db(dbName),
        { kind: 'setup', email: EMAIL },
        { clock, owner: 'query-time' },
      );
      const token = /^Setup code[^:]*: (\S+)/m.exec(lines.join('\n'))?.[1] ?? '';
      secret = String(
        (await call('identity.setup.authenticator', { body: { token, app } }))['secret'],
      );
      await call('identity.setup.finish', {
        body: { token, password: PHRASE, code: codeNow(), app },
      });

      // A wrong password, a password reset, and two sign-ins on one browser: the second ends the first.
      const signIn = (password: string, status?: number) =>
        call('identity.sign_in.password', {
          body: { email: EMAIL, password, app },
          ...(status === undefined ? {} : { status }),
        });
      await signIn(NEW_PHRASE, 401);
      const { challengeId } = await call('identity.password_reset.code', {
        body: { email: EMAIL, app },
      });
      await call('identity.password_reset.finish', {
        body: { challengeId, emailCode, password: NEW_PHRASE, app, code: codeNow() },
        status: 204,
      });
      const enter = async () => {
        const ticket = await signIn(NEW_PHRASE);
        await call('identity.sign_in.authenticator', {
          body: { challengeId: ticket['challengeId'], app, code: codeNow() },
        });
      };
      await enter();
      await enter();

      // The session's own routes.
      const { accountId } = await call('identity.session.current');
      await call('identity.authenticator.step_up', { body: { code: codeNow() } });
      await call('identity.authenticator.recovery_codes', { body: { code: codeNow() } });
      await call('identity.session.refresh', { status: 204 });
      const listed = await call('identity.sessions.list');
      const [mine] = listed['sessions'] as { id: string }[];
      await call('identity.sessions.end', {
        params: { sessionId: new ObjectId().toHexString() },
        status: 404,
      });
      await call('identity.sessions.end_others');
      await call('identity.sessions.end_all');

      // Master's: the allowlist, and another account's authenticator.
      await call('identity.allowlist.list');
      const entry = await call('identity.allowlist.add', {
        body: { email: 'asha@example.com' },
        status: 201,
      });
      await call('identity.allowlist.remove', {
        params: { entryId: String(entry['id']) },
        status: 204,
      });
      const other = await service.accounts.create({
        family: 'staff',
        emailNorm: 'ravi@example.com',
        personId: new ObjectId(),
      });
      await call('identity.authenticator.reset', {
        params: { accountId: other._id.toHexString() },
        status: 200,
      });

      // The staff (D-545): invites sent, sent again, cancelled and accepted, and roles in places.
      const invite = (name: string) =>
        call('identity.invites.create', {
          body: {
            name,
            email: 'staff@example.com',
            role: 'admin',
            placeCode: 4185,
            lastDay: '2027-06-30',
          },
          status: 201,
        });
      await call('identity.allowlist.add', { body: { email: 'staff@example.com' }, status: 201 });
      const first = await invite('First Try');
      await call('identity.invites.send_again', { params: { inviteId: String(first['id']) } });
      await call('identity.invites.list');
      await call('identity.invites.cancel', {
        params: { inviteId: String(first['id']) },
        status: 204,
      });
      await invite('Second Try');
      const accept = { token: emailCode, app: 'admin' };
      const theirs = await call('identity.setup.authenticator', { body: accept });
      await call('identity.setup.finish', {
        body: {
          ...accept,
          password: PHRASE,
          code: totpCode(String(theirs['secret']), totpStep(clock.now().getTime())),
        },
      });
      const found = await call('identity.staff.list');
      const [member] = found['staff'] as { accountId: string }[];
      const at = { accountId: String(member?.accountId) };
      const role = await call('identity.staff.give_role', {
        params: at,
        body: { placeCode: 4186, lastDay: '2027-06-30' },
        status: 201,
      });
      const held = { ...at, grantId: String(role['id']) };
      await call('identity.staff.change_role', {
        params: held,
        body: { lastDay: '2027-05-31' },
      });
      await call('identity.staff.remove_role', { params: held, status: 204 });
      await call('identity.staff.list', {});

      // Who answers for the places of a state and a district (D-547), with one Admin there now.
      await call('identity.staff.give_role', {
        params: at,
        body: { placeCode: 4186, lastDay: '2027-06-30' },
        status: 201,
      });
      await call('identity.staff.roles');
      actsIn = 'super-admin';
      const ofState = await call('identity.staff.of_state', { params: { stateCode: '27' } });
      expect(ofState['escalations']).toHaveLength(1);
      const inDistrict = { params: { districtCode: '490' } };
      expect((await call('identity.staff.of_district', inDistrict))['admins']).toHaveLength(2);
      actsIn = 'master';

      // A sub-role (D-546): made, offered, given, changed, and deleted with nobody in it.
      const subRole = await call('identity.sub_roles.create', {
        body: { name: 'Pincode Admin', base: 'admin', permissions: ['logistics.pincode.look'] },
        status: 201,
      });
      const subRoleId = String(subRole['id']);
      const ravis = other._id.toHexString();
      const giving = own.startSession();
      await giving.withTransaction(() =>
        service.grants.give(
          {
            accountId: ravis,
            role: subRoleId as SubRoleId,
            code: 4185,
            validUntil: new Date('2027-06-30T18:30:00.000Z'),
            grantedBy: String(accountId),
          },
          giving,
        ),
      );
      await giving.endSession();
      await timed('grantsOfSubRole', () => service.grants.of(ravis));
      await call('identity.staff.list', {});
      const params = { subRoleId };
      const changed = await call('identity.sub_roles.change', {
        params,
        body: { name: 'Looks', permissions: [], seen: String(subRole['updatedAt']) },
      });
      expect(changed).toMatchObject({ people: 1 });
      const [grant] = await service.grants.ofAccounts([ravis]);
      await call('identity.staff.remove_role', {
        params: { accountId: ravis, grantId: String(grant?._id) },
        status: 204,
      });
      await call('identity.sub_roles.list');
      await call('identity.sub_roles.remove', { params, status: 204 });
      await timed('grantsEndingSoon', () => service.grants.endingSoon());

      // What the other services and the gateway ask of it.
      await timed('emailOf', () => service.accounts.emailOf(String(accountId)));
      await timed('liveSessions', () => service.sessions.liveOf([mine?.id ?? '']));

      // A seller's sign-up (D-551), and Master's list of the sellers.
      await call('identity.allowlist.add', { body: { email: 'shop@example.com' }, status: 201 });
      const seller = { app: 'seller' };
      await call('identity.sign_up.state');
      const signUp = await call('identity.sign_up.code', {
        body: {
          ...seller,
          name: 'Asha Rao',
          email: 'shop@example.com',
          adult: true,
          noticeVersion: DATA_NOTICE_VERSIONS.seller,
        },
      });
      const its = { ...seller, challengeId: signUp['challengeId'] };
      const newOne = await call('identity.sign_up.email', { body: { ...its, emailCode } });
      await call('identity.sign_up.finish', {
        body: {
          ...its,
          password: PHRASE,
          code: totpCode(String(newOne['secret']), totpStep(clock.now().getTime())),
        },
      });
      expect((await call('identity.sellers.list'))['sellers']).toHaveLength(1);

      await call('identity.session.sign_out', { status: 204 });

      // The seller reads the agreement, signs in and agrees to it and to the notice (D-552); the
      // second time each finds the first. Then what catalog asks.
      const ofPolicy = { params: { policy: 'sellerAgreement' } };
      const { version } = await call('identity.policy.get', ofPolicy);
      const ticket = await call('identity.sign_in.password', {
        body: { ...seller, email: 'shop@example.com', password: PHRASE },
      });
      clock.advance(30_000);
      await call('identity.sign_in.authenticator', {
        body: {
          ...seller,
          challengeId: ticket['challengeId'],
          code: totpCode(String(newOne['secret']), totpStep(clock.now().getTime())),
        },
      });
      signedInto = 'seller';
      actsIn = 'seller';
      for (let time = 0; time < 2; time += 1) {
        await call('identity.policy.agree', {
          ...ofPolicy,
          body: { version, agreed: true, undertaking: true },
          status: 204,
        });
        await call('identity.seller_notice.agree', {
          body: { version: SELLER_NOTICE_VERSION, agreed: true },
          status: 204,
        });
      }
      const [account] = await admin
        .db(dbName)
        .collection('accounts')
        .find({ family: 'seller' })
        .toArray();
      const consents = createFacadeClient(
        identityFacade,
        inProcessTransport(
          identityFacade,
          service.facades.find((one) => one.facade === identityFacade)?.implementation as never,
        ),
      );
      const asked = { actor: undefined, requestId: 'catalog-1' };
      expect(
        await timed('sellerConsents', () =>
          consents.sellerConsents({ accountId: String(account?._id) }, asked),
        ),
      ).toMatchObject({ agreement: { agreed: { version } }, noticeAgreed: true });

      // The store's owner and one of its people (D-554): an invite sent, sent again and cancelled, then
      // one accepted; the sign-in with the email's code, and the authenticator that the role asks for.
      const sellerId = new ObjectId().toHexString();
      const ownerId = String(account?._id);
      await admin.db(dbName).collection<SellerGrantRecord>(SELLER_GRANTS).insertOne({
        _id: new ObjectId(),
        accountId: ownerId,
        role: ACCOUNT_OWNER_ROLE,
        sellerId,
        validFrom: clock.now(),
        createdAt: clock.now(),
      });
      await service.sessions.forgetAccounts([ownerId]);
      const ownersCode = () => {
        clock.advance(30_000);
        return totpCode(String(newOne['secret']), totpStep(clock.now().getTime()));
      };
      await call('identity.authenticator.step_up', { body: { code: ownersCode() } });
      const inviteToStore = (email: string) =>
        call('identity.store_staff.invite', {
          body: { name: 'Mohan Rao', email, role: 'catalogManager', lastDay: '2027-06-30' },
          status: 201,
        });
      for (const emailNorm of ['mohan@example.com', 'lata@example.com']) {
        await service.allowlist.add(
          { emailNorm, kind: 'exact', note: null },
          { actor: null, requestId: 'test-store', ip: null, browser: null },
        );
      }
      const waits = {
        params: { inviteId: String((await inviteToStore('lata@example.com'))['id']) },
      };
      await call('identity.store_staff.send_again', waits);
      await call('identity.store_staff.cancel', { ...waits, status: 204 });
      await inviteToStore('mohan@example.com');
      const joins = { ...seller, token: emailCode };
      await call('identity.setup.authenticator', { body: joins });
      await call('identity.setup.finish', {
        body: {
          ...joins,
          password: PHRASE,
          adult: true,
          noticeVersion: DATA_NOTICE_VERSIONS.seller,
        },
      });
      const people = await call('identity.store_staff.list');
      const [mohan] = people['people'] as { accountId: string; updatedAt: string }[];
      const his = { params: { accountId: String(mohan?.accountId) } };
      const lastDay = '2027-06-30';
      await call('identity.store_staff.remove', { ...his, status: 204 });
      const again = await call('identity.store_staff.give_again', {
        ...his,
        body: { role: 'catalogManager', lastDay },
        status: 201,
      });
      await timed('storeRolesEnding', () => service.storeStaff.endingSoon());
      await timed('isStoreStaff', () => service.storeStaff.isStaff(new ObjectId().toHexString()));

      // In a browser of his own; the owner's is kept for the change of his role.
      const ownersJar = new Map(jar);
      jar.clear();
      const enterStore = () =>
        call('identity.sign_in.password', {
          body: { ...seller, email: 'mohan@example.com', password: PHRASE },
        });
      const asksCode = { ...seller, challengeId: (await enterStore())['challengeId'] };
      await call('identity.sign_in.send_code', { body: asksCode, status: 204 });
      await call('identity.sign_in.email', { body: { ...asksCode, emailCode } });
      expect((await enterStore())['next']).toBe('done');
      const chosen = await call('identity.authenticator.start', { body: { password: PHRASE } });
      const hisJar = new Map(jar);

      jar.clear();
      for (const [name, value] of ownersJar) jar.set(name, value);
      await call('identity.store_staff.change', {
        ...his,
        body: { role: 'sellerFinance', lastDay, seen: String(again['updatedAt']) },
      });
      jar.clear();
      for (const [name, value] of hisJar) jar.set(name, value);
      const asksNew = { ...seller, challengeId: (await enterStore())['challengeId'] };
      const step = await call('identity.sign_in.email', { body: { ...asksNew, emailCode } });
      const { secret: hisSecret } = step['authenticator'] as { secret: string };
      await call('identity.sign_in.enroll', {
        body: { ...asksNew, code: totpCode(hisSecret, totpStep(clock.now().getTime())) },
      });
      // His own choice came too late: there is one already.
      const late = await call('identity.authenticator.add', {
        body: { challengeId: chosen['challengeId'], code: '000000' },
        status: 400,
      });
      expect(late).toMatchObject({ error: { code: 'IDENTITY_CHALLENGE_EXPIRED' } });

      // The store closes with its people (D-554 rules 9, 12 and 13), and their last email's address.
      const { closing } = service;
      const from = { system: 'laptop', requestId: 'close-1' } as const;
      expect(await timed('storesOf', () => closing.storesOf(ownerId))).toEqual([sellerId]);
      expect(await timed('roleOf', () => closing.roleOf(his.params.accountId))).toBeDefined();
      await timed('invitesOf', () => closing.invitesOf([sellerId]));
      expect(await timed('closeEnded', () => closing.closeEnded('daily-1'))).toBe(0);
      const owner = { _id: ObjectId.createFromHexString(ownerId) };
      expect(await timed('closeWithStore', () => closing.closeWithStore(owner, from))).toEqual({
        closed: true,
        staff: 1,
      });
      expect(
        await timed('closedEmail', () => consents.emailOf({ accountId: ownerId }, asked)),
      ).toBe('shop@example.com');

      // A route that is added is called here too.
      expect([...called].sort()).toEqual([...ROUTES.keys()].sort());
    });
  },
);
