import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { hashToken, parseKeyring, totpCode, totpStep } from '@beautinique/backend-crypto';
import { createOutbox, OUTBOX_COLLECTION, type Outbox } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  CLIENT_IP_HEADER,
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type CallContext,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { auditFacade, entryOfEvent } from '@beautinique/service-audit';
import { logisticsFacade } from '@beautinique/service-logistics/facade';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  identityAuditActions,
  SESSION_COOKIES,
  type App,
  type AreaRole,
} from '@beautinique/shared-contracts';
import express from 'express';
import { MongoServerError, ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import type { AccountRecord } from '../src/accounts.ts';
import { GRANTS, ROLES, type AreaGrantRecord, type GrantRecord } from '../src/grant-records.ts';
import { endingId, MASTER_ROLE } from '../src/grants.ts';
import { INVITES, type InviteRecord } from '../src/invite-records.ts';
import { createInvites, INVITES_MAX, type InvitesDeps } from '../src/invites.ts';
import {
  createIdentityService,
  IDENTITY_SUBSCRIPTIONS,
  type IdentityService,
} from '../src/service.ts';
import { SESSIONS, type SessionRecord } from '../src/sessions.ts';
import { createStaffPlaces, type LogisticsClient } from '../src/staff-places.ts';
import { createStaff, STAFF_PAGE, type Appointer } from '../src/staff.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { memoryValkey } from './utils/memory-valkey.ts';
import { QUIET_TICKER, TEST_FIELD_KEYS } from './utils/service-options.ts';

const runs = await integrationRuns('staff.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 9).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
// 11:30 on 26 December in India.
const START = new Date('2026-12-26T06:00:00.000Z');
const SECOND = 1000;
const HOUR = 3600 * SECOND;
const DAY = 24 * HOUR;
const HOME = '203.0.113.30';
// A phrase the fake leak check lets through, never a real one.
const PHRASE = 'amber kettle orchard sky';

type Level = 'state' | 'district' | 'subDistrict';
const place = (level: Level, code: number, name: string, within: string, above: number[]) => {
  const [state, district] = [...above, code].map(String);
  return {
    level,
    code,
    name,
    within,
    retired: false,
    area: {
      state: String(state),
      ...(level === 'state' ? {} : { district: String(district) }),
      ...(level === 'subDistrict' ? { subDistrict: String(code) } : {}),
    },
  };
};
const MAHARASHTRA = 27;
const PUNE = 490;
const HAVELI = 4185;
const MULSHI = 4186;
const GUJARAT = 24;
const SURAT = 459;
const CHORYASI = 3990;
const RETIRED = 4999;
const PLACES = [
  place('state', MAHARASHTRA, 'Maharashtra', '', []),
  place('state', GUJARAT, 'Gujarat', '', []),
  place('district', PUNE, 'Pune', 'Maharashtra', [MAHARASHTRA]),
  place('district', SURAT, 'Surat', 'Gujarat', [GUJARAT]),
  place('subDistrict', HAVELI, 'Haveli', 'Pune, Maharashtra', [MAHARASHTRA, PUNE]),
  place('subDistrict', MULSHI, 'Mulshi', 'Pune, Maharashtra', [MAHARASHTRA, PUNE]),
  place('subDistrict', CHORYASI, 'Choryasi', 'Surat, Gujarat', [GUJARAT, SURAT]),
  {
    ...place('subDistrict', RETIRED, 'Old Haveli', 'Pune, Maharashtra', [MAHARASHTRA, PUNE]),
    retired: true,
  },
];

interface Sent {
  to: string;
  app: string;
  purpose: string;
  code: string;
  validMinutes: number;
}
interface Raised {
  kind: string;
  key: string;
  details: Record<string, unknown>;
}
interface Answer {
  status: number;
  json: Record<string, unknown>;
  cookies: Map<string, string>;
}

/** What an audit entry shows of the fields that changed: from `before` to `after`, by their name. */
const shown = (
  before: Record<string, string> | null,
  after: Record<string, string> | null,
): unknown[] =>
  Object.keys({ ...before, ...after })
    .sort()
    .map((field) => ({
      field,
      before: before?.[field] ?? null,
      after: after?.[field] ?? null,
      shown: true,
    }));

/** The audit entry of `member`, which puts its email on the allowlist first. */
const ALLOWLISTED = { action: 'identity.allowlist.added' };

describe.skipIf(!runs)('the staff, their roles in places and their invites (D-545)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_staff_${randomUUID().slice(0, 8)}`;
  const codes: Sent[] = [];
  const emails: Record<string, unknown>[] = [];
  const alerts: Raised[] = [];
  const logged: { level: 'warn' | 'error'; fields: Record<string, unknown> }[] = [];
  const asked: { level: string; code: number }[][] = [];
  /** The request id that notify was given with each code and each alert. */
  const requestIds: string[] = [];
  /** What happens the next time logistics is asked: after a change was read, and before its write. */
  let meanwhile: (() => Promise<unknown>) | undefined;
  /** What does not answer now. */
  const down = { codes: false, security: false, alerts: false, logistics: false };
  const actors = new Map<string, Actor>();
  let admin: MongoClient;
  /** The service's own client: a transaction of its parts is a session of it. */
  let own: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;
  let owner: AccountRecord;

  const db = () => admin.db(dbName);
  const grantsOf = (accountId: string) =>
    db().collection<GrantRecord>(GRANTS).find({ accountId }).sort({ _id: 1 }).toArray();
  const invites = () => db().collection<InviteRecord>(INVITES);
  const context = { actor: null, requestId: 'test-staff', ip: null, browser: null };

  const nothing = () => Promise.resolve(null);
  // Each facade as the bundle has it: what identity sends is checked by the other's own contract.
  const clients: Record<string, unknown> = {
    notify: createFacadeClient(
      notifyFacade,
      inProcessTransport(notifyFacade, {
        sendCode: (input: Sent, { requestId }: CallContext) => {
          if (down.codes) return Promise.reject(new Error('notify does not answer'));
          requestIds.push(requestId);
          codes.push(input);
          return nothing();
        },
        sendSecurity: (input: Record<string, unknown>) => {
          if (down.security) return Promise.reject(new Error('notify does not answer'));
          emails.push(input);
          return nothing();
        },
        raiseAlert: (input: Raised, { requestId }: CallContext) => {
          if (down.alerts) return Promise.reject(new Error('notify does not answer'));
          requestIds.push(requestId);
          alerts.push(input);
          return nothing();
        },
        forgetPush: nothing,
      } as never),
    ),
    audit: createFacadeClient(
      auditFacade,
      inProcessTransport(auditFacade, { recordSecurity: nothing } as never),
    ),
    logistics: createFacadeClient(
      logisticsFacade,
      inProcessTransport(logisticsFacade, {
        placesOf: async ({ places }: { places: { level: string; code: number }[] }) => {
          if (down.logistics) throw new Error('logistics does not answer');
          asked.push(places);
          const happens = meanwhile;
          meanwhile = undefined;
          await happens?.();
          return PLACES.filter((one) =>
            places.some(({ level, code }) => one.level === level && one.code === code),
          );
        },
      }),
    ),
  };
  const facades = ((facade: { service: string }) =>
    clients[facade.service]) as unknown as FacadeResolver;

  /** What audit keeps of each event since `from`, its own checks included (D-510). */
  const audited = async () => {
    const events = await db()
      .collection<{ payload: string }>(OUTBOX_COLLECTION)
      .find({})
      .sort({ _id: 1 })
      .toArray();
    return events.map((event) =>
      entryOfEvent(identityAuditActions.event.schema.parse(JSON.parse(event.payload)), clock.now()),
    );
  };

  async function call(
    method: string,
    path: string,
    {
      as,
      body,
      cookies = {},
    }: { as?: Actor; body?: unknown; cookies?: Record<string, string> } = {},
  ): Promise<Answer> {
    if (as !== undefined) actors.set(as.sessionId, as);
    const answer = await fetch(`${base}/api/v1/identity${path}`, {
      method,
      headers: {
        [CLIENT_IP_HEADER]: HOME,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36',
        cookie: Object.entries(cookies)
          .map(([name, value]) => `${name}=${value}`)
          .join('; '),
        ...(as === undefined ? {} : { 'x-test-actor': as.sessionId }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await answer.text();
    return {
      status: answer.status,
      json: text === '' ? {} : (JSON.parse(text) as Record<string, unknown>),
      cookies: new Map(
        answer.headers.getSetCookie().map((line) => {
          const [name = '', value = ''] = (line.split(';')[0] ?? '').split('=');
          return [name, value] as const;
        }),
      ),
    };
  }
  const refusal = (answer: Answer) => {
    const error = answer.json['error'] as
      { code: string; message: string; details?: { issues?: { path: string }[] } } | undefined;
    return [answer.status, error?.code, ...(error?.details?.issues ?? []).map(({ path }) => path)];
  };
  const messageOf = (answer: Answer) => (answer.json['error'] as { message: string }).message;

  /** An account of the staff, on the allowlist, with a role in each of the places. */
  async function member(email: string, role: AreaRole, places: number[], lastDay = '2027-06-30') {
    await service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, context);
    const account = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
      name: `Test ${email.split('@')[0] ?? ''}`,
    });
    const session = own.startSession();
    try {
      await session.withTransaction(async () => {
        for (const code of places) {
          await service.grants.give(
            {
              accountId: account._id.toHexString(),
              role,
              code,
              validUntil: new Date(`${lastDay}T18:30:00.000Z`),
              grantedBy: owner._id.toHexString(),
            },
            session,
          );
        }
      });
    } finally {
      await session.endSession();
    }
    return account;
  }

  /** The account as it asks with a session of an app, its last code still fresh. */
  async function actorOf(account: AccountRecord, extra: Partial<Actor> = {}): Promise<Actor> {
    return {
      accountId: account._id.toHexString(),
      personId: account.personId.toHexString(),
      app: 'master',
      sessionId: new ObjectId().toHexString(),
      deviceId: 'dev-test',
      authenticator: true,
      stepUpUntil: clock.now().getTime() + 5 * 60 * SECOND,
      grants: await service.grants.of(account._id.toHexString()),
      ...extra,
    };
  }
  const asOwner = () => actorOf(owner);
  const give = async (
    as: Actor,
    account: AccountRecord,
    placeCode: number,
    lastDay = '2027-06-30',
  ) =>
    call('POST', `/staff/${account._id.toHexString()}/grants`, {
      as,
      body: { placeCode, lastDay },
    });
  const invite = async (as: Actor, body: Record<string, unknown>) =>
    call('POST', '/invites', {
      as,
      body: {
        name: 'Asha Rao',
        email: 'asha@example.com',
        role: 'admin',
        placeCode: HAVELI,
        lastDay: '2027-06-30',
        ...body,
      },
    });
  const allow = (emailNorm: string) =>
    service.allowlist.add({ emailNorm, kind: 'exact', note: null }, context);
  const openSession = async (account: AccountRecord, app: App) => {
    const device = await service.devices.ensure(undefined, app);
    return service.sessions.open({
      owner: {
        accountId: account._id.toHexString(),
        personId: account.personId.toHexString(),
        family: 'staff',
      },
      app,
      deviceId: device.deviceId,
      browser: 'Chrome on Windows',
      network: HOME,
      authenticator: true,
    });
  };

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-staff', maxPoolSize: 3 });
    own = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-identity', maxPoolSize: 5 });
    service = createIdentityService({
      client: own,
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-identity-release',
        maxPoolSize: 1,
      }),
      dbName,
      blindKeys: KEYS,
      fieldKeys: TEST_FIELD_KEYS,
      ...QUIET_TICKER,
      leakCheck: { name: 'fake', check: () => Promise.resolve('clean') },
      clock,
      cacheClient: memoryValkey(clock).client,
      logger: {
        error: (fields) => {
          logged.push({ level: 'error', fields });
        },
        warn: (fields) => {
          logged.push({ level: 'warn', fields });
        },
        info: () => undefined,
      },
      actorOf: (request) => actors.get(request.get('x-test-actor') ?? ''),
      facades,
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
      sleep: () => Promise.resolve(),
      instance: `test-${randomUUID().slice(0, 8)}`,
    });
    await service.start();
    await holdTtls(db());
    const app = express();
    if (service.router !== undefined) app.use(service.router);
    server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await service.stop();
    await db().dropDatabase();
    await admin.close();
  });

  // Each test has the owner's account and nothing else.
  beforeEach(async () => {
    Object.assign(down, { codes: false, security: false, logistics: false });
    for (const list of [codes, emails, alerts, logged, asked, requestIds]) list.length = 0;
    meanwhile = undefined;
    actors.clear();
    clock.set(START);
    for (const name of ['accounts', 'allowlist', GRANTS, INVITES, SESSIONS, OUTBOX_COLLECTION]) {
      await db().collection(name).deleteMany({});
    }
    // As the live one is: made before names were kept.
    owner = await service.accounts.create({
      family: 'staff',
      emailNorm: 'owner+master@example.com',
      personId: new ObjectId(),
    });
    await db()
      .collection<GrantRecord>(GRANTS)
      .insertOne({
        _id: new ObjectId(),
        accountId: owner._id.toHexString(),
        role: MASTER_ROLE,
        scope: { type: 'global' },
        validFrom: new Date(START.getTime() - 30 * DAY),
        validUntil: new Date(START.getTime() + 300 * DAY),
        grantedBy: null,
        createdAt: new Date(START.getTime() - 30 * DAY),
      });
  });

  test('the release writes the roles of an area beside Master', async () => {
    const roles = await db().collection(ROLES).find({}).toArray();
    expect(roles.map((role) => String(role._id)).sort()).toEqual([
      'admin',
      MASTER_ROLE,
      'stateAdmin',
      'superAdmin',
    ]);
  });

  test('D-545: a role in a place reaches that place only, and what is the account’s own', async () => {
    const asha = await member('asha@example.com', 'admin', [HAVELI]);
    const grants = await service.grants.of(asha._id.toHexString());
    const scopeOf = (permission: string) =>
      grants.filter((grant) => grant.permission === permission).map((grant) => grant.scope);
    expect(scopeOf('logistics.area.read')).toEqual([{ type: 'subDistrict', id: String(HAVELI) }]);
    // Its own sessions and inbox are no place's: a grant of a place would never reach them.
    expect(scopeOf('identity.session.read')).toEqual([{ type: 'self' }]);
    expect(scopeOf('notify.inbox.read')).toEqual([{ type: 'self' }]);
    // Master's own stay as they were.
    const masters = await service.grants.of(owner._id.toHexString());
    expect(new Set(masters.map((grant) => grant.scope.type))).toEqual(new Set(['global']));
    // A role that a later version gave opens nothing here (a rollback).
    await db()
      .collection<GrantRecord>(GRANTS)
      .updateOne({ accountId: asha._id.toHexString() }, { $set: { role: 'zoneAdmin' } });
    expect(await service.grants.of(asha._id.toHexString())).toEqual([]);
  });

  describe('who may ask', () => {
    test('no session is a 401; another app, no permission and no fresh code are each a 403', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const body = { placeCode: MULSHI, lastDay: '2027-06-30' };
      const path = `/staff/${id}/grants`;
      expect(refusal(await call('POST', path, { body }))).toEqual([401, 'UNAUTHENTICATED']);
      expect(refusal(await call('GET', '/staff'))).toEqual([401, 'UNAUTHENTICATED']);
      const other = await actorOf(owner, { app: 'super-admin' });
      expect(refusal(await call('POST', path, { as: other, body }))).toEqual([403, 'FORBIDDEN']);
      // An Admin appoints nobody, and does not read the staff.
      const ashas = await actorOf(asha);
      expect(refusal(await call('POST', path, { as: ashas, body }))).toEqual([403, 'FORBIDDEN']);
      expect(refusal(await call('GET', '/staff', { as: ashas }))).toEqual([403, 'FORBIDDEN']);
      expect(refusal(await call('GET', '/invites', { as: ashas }))).toEqual([403, 'FORBIDDEN']);
      expect(refusal(await invite(ashas, {}))).toEqual([403, 'FORBIDDEN']);
      // Master with an old code, and Master with no authenticator.
      const old = await actorOf(owner, { stepUpUntil: clock.now().getTime() });
      expect(refusal(await call('POST', path, { as: old, body }))).toEqual([
        403,
        'STEP_UP_REQUIRED',
      ]);
      const bare = await actorOf(owner, { authenticator: false });
      expect(refusal(await call('GET', '/staff', { as: bare }))).toEqual([403, 'FORBIDDEN']);
      expect(await grantsOf(id)).toHaveLength(1);
    });

    test('AC-MASTER-6, SR-037: a Super Admin appoints Admins in the own district only: outside it a 404, another role a 403', async () => {
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const ravi = await member('ravi@example.com', 'superAdmin', [SURAT]);
      const by = await actorOf(kavya);
      expect((await give(by, asha, MULSHI)).status).toBe(201);
      expect(refusal(await give(by, asha, CHORYASI))).toEqual([404, 'NOT_FOUND']);
      // The same role as their own, in their own district.
      expect(refusal(await give(by, ravi, PUNE))).toEqual([403, 'FORBIDDEN']);
      // Another district's role is as if it were not there, to change and to take away.
      const [ravis] = await grantsOf(ravi._id.toHexString());
      const path = `/staff/${ravi._id.toHexString()}/grants/${String(ravis?._id)}`;
      expect(refusal(await call('PUT', path, { as: by, body: { lastDay: '2027-07-01' } }))).toEqual(
        [404, 'NOT_FOUND'],
      );
      expect(refusal(await call('DELETE', path, { as: by }))).toEqual([404, 'NOT_FOUND']);
      // Audit has the grant that let them: the district's.
      const entries = await audited();
      const given = entries.filter((entry) => entry.action === 'identity.grant.given');
      expect(given).toHaveLength(1);
      expect(given[0]).toMatchObject({
        actor: { accountId: kavya._id.toHexString(), role: 'superAdmin' },
        scope: { type: 'district', id: String(PUNE) },
        target: { type: 'account', id: asha._id.toHexString() },
      });
    });

    test('AC-MASTER-6: a State Admin appoints Super Admins of the own state, and not its Admins', async () => {
      const meera = await member('meera@example.com', 'stateAdmin', [MAHARASHTRA]);
      const kavya = await member('kavya@example.com', 'superAdmin', [SURAT]);
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const by = await actorOf(meera);
      expect((await give(by, kavya, PUNE)).status).toBe(201);
      expect(refusal(await give(by, asha, MULSHI))).toEqual([403, 'FORBIDDEN']);
      // An invite asks the same: the place first, and then the role.
      expect(refusal(await invite(by, { role: 'superAdmin', placeCode: SURAT }))).toEqual([
        404,
        'NOT_FOUND',
      ]);
      expect(refusal(await invite(by, { role: 'stateAdmin', placeCode: MAHARASHTRA }))).toEqual([
        403,
        'FORBIDDEN',
      ]);
      expect(refusal(await invite(by, { role: 'admin' }))).toEqual([403, 'FORBIDDEN']);
    });

    test('AC-MASTER-6, SR-037: nobody appoints themself, even with a role that may', async () => {
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      const id = kavya._id.toHexString();
      // As if the account had Master's role too: the only one that appoints a Super Admin here.
      const both = await actorOf(kavya, { grants: (await asOwner()).grants });
      const [own] = await grantsOf(id);
      const path = `/staff/${id}/grants/${String(own?._id)}`;
      expect(refusal(await give(both, kavya, SURAT))).toEqual([403, 'FORBIDDEN']);
      expect(
        refusal(await call('PUT', path, { as: both, body: { lastDay: '2027-07-01' } })),
      ).toEqual([403, 'FORBIDDEN']);
      expect(refusal(await call('DELETE', path, { as: both }))).toEqual([403, 'FORBIDDEN']);
      expect(await grantsOf(id)).toEqual([own]);
    });
  });

  describe('a role in a place', () => {
    test('given: the account has it at once, its session too, with audit and an alert to Master', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const session = await openSession(asha, 'admin');
      const reach = async () => {
        const input = { token: session.access.token, app: 'admin', background: false } as const;
        const checked = await service.sessions.authenticate(input);
        if (!('actor' in checked)) return undefined;
        return checked.actor.grants
          .filter((grant) => grant.permission === 'logistics.hub.manage')
          .map((grant) => grant.scope.id);
      };
      expect(await reach()).toEqual([String(HAVELI)]);
      const answer = await give(await asOwner(), asha, MULSHI, '2027-01-25');
      expect(answer.status).toBe(201);
      const record = (await grantsOf(id))[1];
      expect(record).toEqual({
        _id: expect.any(ObjectId) as unknown,
        accountId: id,
        role: 'admin',
        scope: { type: 'subDistrict', id: String(MULSHI) },
        validFrom: START,
        validUntil: new Date('2027-01-25T18:30:00.000Z'),
        grantedBy: owner._id.toHexString(),
        createdAt: START,
      });
      expect(answer.json).toEqual({
        id: String(record?._id),
        place: { level: 'subDistrict', code: MULSHI, name: 'Mulshi', within: 'Pune, Maharashtra' },
        since: START.toISOString(),
        lastDay: '2027-01-25',
        endsSoon: true,
      });
      // The session cache is told: the next call has it.
      expect(await reach()).toEqual([String(HAVELI), String(MULSHI)]);
      expect(alerts).toEqual([
        expect.objectContaining({
          kind: 'identity.grant.given',
          key: String(record?._id),
          details: {
            accountId: id,
            role: 'admin',
            place: `subDistrict:${String(MULSHI)}`,
            lastDay: '2027-01-25',
          },
        }),
      ]);
      expect(requestIds).toEqual([expect.any(String)]);
      const [entry] = (await audited()).filter((one) => one.action === 'identity.grant.given');
      expect(entry).toMatchObject({
        actor: { accountId: owner._id.toHexString(), role: 'master' },
        scope: { type: 'global' },
        target: { type: 'account', id },
        ip: HOME,
      });
      expect(entry?.changes).toEqual(
        shown(null, {
          role: 'admin',
          place: `subDistrict:${String(MULSHI)}`,
          lastDay: '2027-01-25',
        }),
      );
    });

    test('there already is a 409; after its end it is given again in the same record, from now', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI, MULSHI]);
      const id = asha._id.toHexString();
      const as = await asOwner();
      const twice = await give(as, asha, MULSHI);
      expect(refusal(twice)).toEqual([409, 'IDENTITY_GRANT_EXISTS', 'placeCode']);
      const [, mulshi] = await grantsOf(id);
      await db()
        .collection<GrantRecord>(GRANTS)
        .updateOne({ _id: mulshi?._id as ObjectId }, { $set: { remindedAt: START } });
      const path = `/staff/${id}/grants/${String(mulshi?._id)}`;
      expect((await call('DELETE', path, { as })).status).toBe(204);
      // One that came to its end by itself was told of; given again, its new end is news.
      await db()
        .collection<GrantRecord>(GRANTS)
        .updateOne({ _id: mulshi?._id as ObjectId }, { $set: { remindedAt: START } });
      clock.advance(HOUR);
      const again = await give(await asOwner(), asha, MULSHI, '2027-03-31');
      expect(again.status).toBe(201);
      expect(again.json['since']).toBe(new Date(START.getTime() + HOUR).toISOString());
      const now = await grantsOf(id);
      expect(now).toHaveLength(2);
      expect(now[1]).toEqual({
        ...mulshi,
        validFrom: new Date(START.getTime() + HOUR),
        validUntil: new Date('2027-03-31T18:30:00.000Z'),
      });
      // Two at once: one of them gives it, and the other hears that it is there.
      const both = await Promise.all([0, 1].map(async () => give(await asOwner(), owner, HAVELI)));
      expect(both.map((one) => one.status)).toEqual([403, 403]);
      const surat = await member('kavya@example.com', 'superAdmin', [SURAT]);
      const race = await Promise.all([1, 2, 3].map(async () => give(await asOwner(), surat, PUNE)));
      expect(race.map((one) => one.status).sort()).toEqual([201, 409, 409]);
      expect(await grantsOf(surat._id.toHexString())).toHaveLength(2);
    });

    test('a place that is not of the role’s level, or no longer there, is a 422 of that field', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const as = await asOwner();
      for (const code of [PUNE, RETIRED, 7]) {
        expect(refusal(await give(as, asha, code))).toEqual([
          422,
          'IDENTITY_PLACE_NOT_FOUND',
          'placeCode',
        ]);
      }
      // Logistics is asked for the level of the role.
      expect(asked.at(-1)).toEqual([{ level: 'subDistrict', code: 7 }]);
      // With no answer from logistics nothing is given: which area it is in is not known.
      down.logistics = true;
      expect((await give(as, asha, MULSHI)).status).toBeGreaterThanOrEqual(500);
      expect(await grantsOf(asha._id.toHexString())).toHaveLength(1);
    });

    test('nobody without a role gets one here: not Master, a customer, or an account with none', async () => {
      const as = await asOwner();
      const another = await member('second@example.com', 'admin', []);
      expect(refusal(await give(as, another, HAVELI))).toEqual([404, 'NOT_FOUND']);
      const customer = await service.accounts.create({
        family: 'customer',
        emailNorm: 'buyer@example.com',
        personId: new ObjectId(),
      });
      expect(refusal(await give(as, customer, HAVELI))).toEqual([404, 'NOT_FOUND']);
      const nobody = { ...customer, _id: new ObjectId() };
      expect(refusal(await give(as, nobody, HAVELI))).toEqual([404, 'NOT_FOUND']);
      const disabled = await member('left@example.com', 'admin', [HAVELI]);
      await db()
        .collection('accounts')
        .updateOne({ _id: disabled._id }, { $set: { status: 'disabled' } });
      expect(refusal(await give(as, disabled, MULSHI))).toEqual([404, 'NOT_FOUND']);
      // Master's role is given on the laptop alone (D-488).
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      expect(refusal(await give(await actorOf(kavya), owner, HAVELI))).toEqual([403, 'FORBIDDEN']);
    });

    test('its last day moves; the same day changes nothing; a day out of range is a 400', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const [before] = await grantsOf(id);
      const path = `/staff/${id}/grants/${String(before?._id)}`;
      const as = await asOwner();
      const change = (lastDay: string) => call('PUT', path, { as, body: { lastDay } });
      await db()
        .collection<GrantRecord>(GRANTS)
        .updateOne({ accountId: id }, { $set: { remindedAt: START } });
      expect((await change('2027-06-30')).json).toMatchObject({ lastDay: '2027-06-30' });
      expect((await audited()).map((entry) => entry.action)).not.toContain(
        'identity.grant.changed',
      );
      expect((await grantsOf(id))[0]).toEqual({ ...before, remindedAt: START });

      const moved = await change('2027-12-26');
      expect(moved.status).toBe(200);
      expect(moved.json).toMatchObject({
        id: String(before?._id),
        lastDay: '2027-12-26',
        endsSoon: false,
        place: { name: 'Haveli' },
      });
      // Its news goes again, before the new end.
      expect((await grantsOf(id))[0]).toEqual({
        ...before,
        validUntil: new Date('2027-12-26T18:30:00.000Z'),
      });
      const entry = (await audited()).find((one) => one.action === 'identity.grant.changed');
      expect(entry?.changes).toEqual(shown({ lastDay: '2027-06-30' }, { lastDay: '2027-12-26' }));
      for (const day of ['2027-12-27', '2026-12-25']) {
        expect(refusal(await change(day))).toEqual([400, 'VALIDATION_FAILED', 'lastDay']);
        expect(refusal(await give(as, asha, MULSHI, day))).toEqual([
          400,
          'VALIDATION_FAILED',
          'lastDay',
        ]);
      }
      expect(alerts).toEqual([]);
    });

    test('its session has the new end at once', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const session = await openSession(asha, 'admin');
      const ends = async () => {
        const input = { token: session.access.token, app: 'admin', background: false } as const;
        const checked = await service.sessions.authenticate(input);
        if (!('actor' in checked)) return undefined;
        return [...new Set(checked.actor.grants.map((grant) => grant.validUntil))];
      };
      expect(await ends()).toEqual([Date.parse('2027-06-30T18:30:00.000Z')]);
      const [grant] = await grantsOf(id);
      const path = `/staff/${id}/grants/${String(grant?._id)}`;
      const body = { lastDay: '2027-01-10' };
      expect((await call('PUT', path, { as: await asOwner(), body })).status).toBe(200);
      expect(await ends()).toEqual([Date.parse('2027-01-10T18:30:00.000Z')]);
    });

    test('changed by another since it was read, a change or a removal is a 409 and writes nothing', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const [grant] = await grantsOf(id);
      const path = `/staff/${id}/grants/${String(grant?._id)}`;
      const as = await asOwner();
      const moved = new Date('2027-05-31T18:30:00.000Z');
      const move = (validUntil: Date) => () =>
        db()
          .collection<GrantRecord>(GRANTS)
          .updateOne({ _id: grant?._id as ObjectId }, { $set: { validUntil } });
      meanwhile = move(moved);
      expect(refusal(await call('PUT', path, { as, body: { lastDay: '2027-07-01' } }))).toEqual([
        409,
        'CONFLICT',
      ]);
      expect((await grantsOf(id))[0]).toEqual({ ...grant, validUntil: moved });
      const later = new Date('2027-08-31T18:30:00.000Z');
      meanwhile = move(later);
      expect(refusal(await call('DELETE', path, { as }))).toEqual([409, 'CONFLICT']);
      expect((await grantsOf(id))[0]).toEqual({ ...grant, validUntil: later });
      expect(await audited()).toEqual([expect.objectContaining(ALLOWLISTED)]);
    });

    test('two changes of one role at once: one wins, and the other is a 409', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const id = asha._id.toHexString();
      const [before] = await grantsOf(id);
      const as = await asOwner();
      const days = ['2027-02-01', '2027-03-01', '2027-04-01'];
      const answers = await Promise.all(
        days.map((lastDay) =>
          call('PUT', `/staff/${id}/grants/${String(before?._id)}`, { as, body: { lastDay } }),
        ),
      );
      const won = answers.filter((answer) => answer.status === 200);
      const lost = answers.filter((answer) => answer.status === 409);
      // Each that lost read the role before the winner wrote; one that read it after may win too.
      expect(won.length).toBeGreaterThanOrEqual(1);
      expect(won.length + lost.length).toBe(3);
      const changes = (await audited()).filter((one) => one.action === 'identity.grant.changed');
      expect(changes).toHaveLength(won.length);
    });

    test('taken away: it ends at once, and with the last one the sessions end', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI, MULSHI]);
      const id = asha._id.toHexString();
      const session = await openSession(asha, 'admin');
      const authenticated = async () =>
        'actor' in
        (await service.sessions.authenticate({
          token: session.access.token,
          app: 'admin',
          background: false,
        }));
      expect(await authenticated()).toBe(true);
      const [haveli, mulshi] = await grantsOf(id);
      const as = await asOwner();
      const remove = (grant: GrantRecord | undefined) =>
        call('DELETE', `/staff/${id}/grants/${String(grant?._id)}`, { as });
      expect((await remove(haveli)).status).toBe(204);
      expect((await grantsOf(id))[0]).toEqual({ ...haveli, validUntil: START });
      expect(await authenticated()).toBe(true);
      expect(refusal(await remove(haveli))).toEqual([404, 'NOT_FOUND']);

      // The names cannot be read: the owner still takes the last one away.
      down.logistics = true;
      expect((await remove(mulshi)).status).toBe(204);
      expect(await authenticated()).toBe(false);
      const ended = await db().collection<SessionRecord>(SESSIONS).findOne({ accountId: id });
      expect(ended).toMatchObject({ endReason: 'role', endedAt: START });
      const removed = (await audited()).filter((one) => one.action === 'identity.grant.removed');
      expect(removed.map((one) => one.changes)).toEqual(
        [HAVELI, MULSHI].map((code) =>
          shown(
            { role: 'admin', place: `subDistrict:${String(code)}`, lastDay: '2027-06-30' },
            null,
          ),
        ),
      );
    });

    test('the last two places taken away at the same moment: the sessions end with them', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI, MULSHI]);
      const id = asha._id.toHexString();
      const as = await asOwner();
      const live = () =>
        db().collection<SessionRecord>(SESSIONS).countDocuments({ accountId: id, endedAt: null });
      for (let round = 0; round < 5; round += 1) {
        await openSession(asha, 'admin');
        expect(await live()).toBe(1);
        const answers = await Promise.all(
          (await grantsOf(id)).map((grant) =>
            call('DELETE', `/staff/${id}/grants/${String(grant._id)}`, { as }),
          ),
        );
        expect(answers.map(({ status }) => status)).toEqual([204, 204]);
        expect(await live(), String(round)).toBe(0);
        clock.advance(SECOND);
        for (const code of [HAVELI, MULSHI]) {
          expect((await give(as, asha, code)).status).toBe(201);
        }
      }
    });

    test('SR-012: the email of a reset names the app that the account signs in to', async () => {
      const as = await asOwner();
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      const ravi = await member('ravi@example.com', 'admin', []);
      const reset = async (account: AccountRecord) => {
        const path = `/accounts/${account._id.toHexString()}/authenticator/reset`;
        expect((await call('POST', path, { as })).status).toBe(200);
        return emails.at(-1);
      };
      expect(await reset(asha)).toMatchObject({ kind: 'authenticatorReset', app: 'admin' });
      expect(await reset(kavya)).toMatchObject({ kind: 'authenticatorReset', app: 'super-admin' });
      // With no place left its role is still its own; one that never had a role is Master's.
      const [grant] = await grantsOf(asha._id.toHexString());
      const path = `/staff/${asha._id.toHexString()}/grants/${String(grant?._id)}`;
      expect((await call('DELETE', path, { as })).status).toBe(204);
      expect(await reset(asha)).toMatchObject({ kind: 'authenticatorReset', app: 'admin' });
      expect(await reset(ravi)).toMatchObject({ kind: 'authenticatorReset', app: 'master' });
    });

    test('a role of another account, or Master’s, is not one to change here', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const ravi = await member('ravi@example.com', 'admin', [MULSHI]);
      const as = await asOwner();
      const [ashas] = await grantsOf(asha._id.toHexString());
      const [masters] = await grantsOf(owner._id.toHexString());
      for (const path of [
        `/staff/${ravi._id.toHexString()}/grants/${String(ashas?._id)}`,
        `/staff/${owner._id.toHexString()}/grants/${String(masters?._id)}`,
        `/staff/${asha._id.toHexString()}/grants/${new ObjectId().toHexString()}`,
      ]) {
        expect(refusal(await call('DELETE', path, { as }))).toEqual([404, 'NOT_FOUND']);
      }
      expect(await grantsOf(owner._id.toHexString())).toEqual([masters]);
    });
  });

  describe('the staff list', () => {
    const list = async (query = '') => {
      const answer = await call('GET', `/staff${query}`, { as: await asOwner() });
      expect(answer.status).toBe(200);
      return answer.json as { staff: Record<string, unknown>[]; next: string | null };
    };

    test('D-545: each account with its role and its places now, the newest first', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI, MULSHI], '2027-01-20');
      const kavya = await member('kavya@example.com', 'superAdmin', [PUNE]);
      await service.accounts.create({
        family: 'customer',
        emailNorm: 'buyer@example.com',
        personId: new ObjectId(),
      });
      const [haveli, mulshi] = await grantsOf(asha._id.toHexString());
      await call('DELETE', `/staff/${asha._id.toHexString()}/grants/${String(haveli?._id)}`, {
        as: await asOwner(),
      });
      asked.length = 0;
      const { staff, next } = await list();
      expect(next).toBeNull();
      expect(staff.map((one) => one['email'])).toEqual([
        'kavya@example.com',
        'asha@example.com',
        'owner+master@example.com',
      ]);
      expect(staff[1]).toEqual({
        accountId: asha._id.toHexString(),
        name: 'Test asha',
        email: 'asha@example.com',
        role: 'admin',
        you: false,
        joinedAt: START.toISOString(),
        grants: [
          {
            id: String(mulshi?._id),
            place: {
              level: 'subDistrict',
              code: MULSHI,
              name: 'Mulshi',
              within: 'Pune, Maharashtra',
            },
            since: START.toISOString(),
            lastDay: '2027-01-20',
            endsSoon: true,
          },
        ],
      });
      // The owner's own, from before names were kept: all of India, and no place.
      expect(staff[2]).toMatchObject({ name: null, role: 'master', you: true });
      expect(staff[2]?.['grants']).toEqual([expect.objectContaining({ place: null })]);
      expect(staff[0]).toMatchObject({ accountId: kavya._id.toHexString(), role: 'superAdmin' });
      // The names of a page are one question.
      expect(asked).toEqual([
        [
          { level: 'subDistrict', code: MULSHI },
          { level: 'district', code: PUNE },
        ],
      ]);
      // A role that is not in force yet is no place now either.
      const { insertedId } = await db()
        .collection<GrantRecord>(GRANTS)
        .insertOne({
          ...(mulshi as GrantRecord),
          _id: new ObjectId(),
          scope: { type: 'subDistrict', id: String(CHORYASI) },
          validFrom: new Date(START.getTime() + DAY),
        });
      expect((await list('?find=asha')).staff[0]?.['grants']).toEqual([
        expect.objectContaining({ id: String(mulshi?._id) }),
      ]);
      await db().collection<GrantRecord>(GRANTS).deleteOne({ _id: insertedId });
      // One that never had a role has none.
      await member('ravi@example.com', 'admin', []);
      expect((await list('?find=ravi')).staff).toEqual([
        expect.objectContaining({ role: null, grants: [] }),
      ]);
      // An account whose roles have all ended keeps its role, with no place (D-017).
      await call('DELETE', `/staff/${asha._id.toHexString()}/grants/${String(mulshi?._id)}`, {
        as: await asOwner(),
      });
      expect((await list('?find=asha')).staff).toEqual([
        expect.objectContaining({ role: 'admin', grants: [] }),
      ]);
    });

    test('found by a part of the name or the email, in any case, and by role', async () => {
      await member('asha.rao@example.com', 'admin', [HAVELI]);
      await member('kavya@example.com', 'superAdmin', [PUNE]);
      const emailsOf = async (query: string) =>
        (await list(query)).staff.map((one) => one['email']);
      expect(await emailsOf('?find=KAVYA')).toEqual(['kavya@example.com']);
      expect(await emailsOf('?find=test%20asha')).toEqual(['asha.rao@example.com']);
      expect(await emailsOf('?role=admin')).toEqual(['asha.rao@example.com']);
      expect(await emailsOf('?role=master')).toEqual(['owner+master@example.com']);
      expect(await emailsOf('?role=stateAdmin')).toEqual([]);
      expect(await emailsOf('?role=admin&find=kavya')).toEqual([]);
      // A sign of a pattern is only itself.
      expect(await emailsOf('?find=asha%2Erao')).toEqual(['asha.rao@example.com']);
      expect(await emailsOf('?find=k.vya')).toEqual([]);
      expect(await emailsOf('?find=owner%2Bmaster')).toEqual(['owner+master@example.com']);
    });

    test('a page at a time: each account once, and no more after the last', async () => {
      const at = START.getTime();
      await db()
        .collection('accounts')
        .insertMany(
          Array.from({ length: STAFF_PAGE }, (_, index) => ({
            _id: new ObjectId(),
            family: 'staff',
            emailNorm: `staff-${String(index)}@example.com`,
            personId: new ObjectId(),
            status: 'active',
            createdAt: new Date(at),
          })),
        );
      const first = await list();
      expect(first.staff).toHaveLength(STAFF_PAGE);
      expect(first.next).toBe(first.staff.at(-1)?.['accountId']);
      const second = await list(`?cursor=${String(first.next)}`);
      expect(second.staff.map((one) => one['email'])).toEqual(['owner+master@example.com']);
      expect(second.next).toBeNull();
      expect(new Set([...first.staff, ...second.staff].map((one) => one['accountId'])).size).toBe(
        STAFF_PAGE + 1,
      );
      // One full page and nothing after it.
      expect((await list('?find=staff-')).next).toBeNull();
    });

    test('with no answer from logistics it still shows, each place by its code', async () => {
      await member('asha@example.com', 'admin', [HAVELI]);
      down.logistics = true;
      const { staff } = await list('?role=admin');
      expect(staff[0]?.['grants']).toEqual([
        expect.objectContaining({
          place: { level: 'subDistrict', code: HAVELI, name: String(HAVELI), within: '' },
        }),
      ]);
      expect(logged).toEqual([
        {
          level: 'warn',
          fields: expect.objectContaining({ requestId: expect.any(String) as unknown }) as unknown,
        },
      ]);
    });
  });

  describe('an invite', () => {
    test('AC-IDENTITY-10, SR-025: the code goes by email only, works for 72 hours, and makes the account with its role', async () => {
      await allow('asha@example.com');
      // The same inbox has a customer's account already: one person, two accounts (SR-092).
      const buyer = await service.accounts.create({
        family: 'customer',
        emailNorm: 'asha@example.com',
        personId: new ObjectId(),
      });
      const made = await invite(await asOwner(), { email: ' Asha@Example.com ' });
      expect(made.status).toBe(201);
      const [record] = await invites().find({}).toArray();
      expect(made.json).toEqual({
        id: String(record?._id),
        name: 'Asha Rao',
        email: 'asha@example.com',
        role: 'admin',
        place: { level: 'subDistrict', code: HAVELI, name: 'Haveli', within: 'Pune, Maharashtra' },
        lastDay: '2027-06-30',
        sentAt: START.toISOString(),
        expiresAt: new Date(START.getTime() + 72 * HOUR).toISOString(),
        expired: false,
      });
      expect(codes).toEqual([
        expect.objectContaining({
          to: 'asha@example.com',
          app: 'admin',
          purpose: 'invite',
          validMinutes: 72 * 60,
        }),
      ]);
      const code = codes[0]?.code ?? '';
      expect(code).toMatch(/^[\w-]{43}$/);
      expect(record?.codeHash).toBe(hashToken(code));
      expect(JSON.stringify(record)).not.toContain(code);
      expect(await grantsOf(String(record?._id))).toEqual([]);

      // The last minute of the 72 hours.
      clock.advance(72 * HOUR - 60 * SECOND);
      const started = await call('POST', '/setup/authenticator', {
        body: { token: code, app: 'admin' },
      });
      expect(started.status).toBe(200);
      expect(started.json['email']).toBe('asha@example.com');
      const secret = String(started.json['secret']);
      const now = () => totpCode(secret, totpStep(clock.now().getTime()));
      const done = await call('POST', '/setup/finish', {
        body: { token: code, password: PHRASE, code: now(), app: 'admin' },
      });
      expect(done.status).toBe(200);
      expect(done.json['recoveryCodes']).toHaveLength(10);

      const account = await service.accounts.byEmail('asha@example.com', 'staff');
      expect(account).toMatchObject({ name: 'Asha Rao', family: 'staff', status: 'active' });
      expect(account?.personId).toEqual(buyer.personId);
      const id = String(account?._id);
      const [grant] = await grantsOf(id);
      expect(grant).toMatchObject({
        role: 'admin',
        scope: { type: 'subDistrict', id: String(HAVELI) },
        validFrom: clock.now(),
        validUntil: new Date('2027-06-30T18:30:00.000Z'),
        grantedBy: owner._id.toHexString(),
      });
      expect(await invites().countDocuments({})).toBe(0);
      expect(alerts).toEqual([
        expect.objectContaining({ kind: 'identity.grant.given', key: String(grant?._id) }),
      ]);
      // The code's email and the alert each say of which request they are.
      expect(requestIds).toEqual([expect.any(String), expect.any(String)]);
      const entries = await audited();
      expect(entries.map((entry) => entry.action)).toEqual([
        'identity.allowlist.added',
        'identity.invite.created',
        'identity.invite.accepted',
        'identity.authenticator.enrolled',
      ]);
      expect(entries[1]).toMatchObject({
        target: { type: 'invite', id: String(record?._id) },
        actor: { accountId: owner._id.toHexString() },
        scope: { type: 'global' },
      });
      expect(entries[2]).toMatchObject({ target: { type: 'account', id }, actor: null });
      expect(entries[3]?.changes).toEqual(shown(null, { purpose: 'invite' }));
      for (const entry of [entries[1], entries[2]]) {
        expect(entry?.changes).toEqual(
          shown(null, {
            role: 'admin',
            place: `subDistrict:${String(HAVELI)}`,
            lastDay: '2027-06-30',
          }),
        );
        // The email and the name are for the lists, never for audit (D-545 rule 6).
        expect(JSON.stringify(entry)).not.toMatch(/asha/i);
      }

      // The code is spent.
      const again = await call('POST', '/setup/authenticator', { body: { token: code } });
      expect(refusal(again)).toEqual([400, 'IDENTITY_SETUP_INVALID']);

      // It signs in to its own app, and in no other after the same two right steps (D-545 rule 5).
      const recoveryCodes = done.json['recoveryCodes'] as string[];
      const enter = async (app: App, recoveryCode?: string) => {
        clock.advance(30 * SECOND);
        const first = await call('POST', '/sign-in', {
          body: { email: 'asha@example.com', password: PHRASE, app },
        });
        expect(first.status).toBe(200);
        const device = first.cookies.get(SESSION_COOKIES.device) ?? '';
        return call('POST', '/sign-in/authenticator', {
          body: {
            challengeId: first.json['challengeId'],
            app,
            ...(recoveryCode === undefined ? { code: now() } : { recoveryCode }),
          },
          cookies: { [SESSION_COOKIES.device]: device },
        });
      };
      expect((await enter('admin')).status).toBe(200);
      for (const app of ['super-admin', 'master'] as const) {
        const refused = await enter(app);
        expect(refusal(refused)).toEqual([403, 'IDENTITY_NO_ROLE_HERE']);
        expect(messageOf(refused)).toBe('This account has no role in this app.');
        expect(refused.cookies.has(SESSION_COOKIES.access)).toBe(false);
      }
      // A recovery code is used up there all the same, so its email goes (D-491).
      const used = () => emails.filter(({ kind }) => kind === 'recoveryCodeUsed');
      expect(used()).toEqual([]);
      expect(refusal(await enter('master', recoveryCodes[0]))).toEqual([
        403,
        'IDENTITY_NO_ROLE_HERE',
      ]);
      expect(used()).toEqual([expect.objectContaining({ accountId: id, app: 'master' })]);
      expect(refusal(await enter('admin', recoveryCodes[0]))).toEqual([400, 'IDENTITY_CODE_WRONG']);
      expect(used()).toHaveLength(1);
      const sessions = db().collection<SessionRecord>(SESSIONS);
      expect((await sessions.find({ accountId: id }).toArray()).map(({ app }) => app)).toEqual([
        'admin',
      ]);
      // With its role taken away, its own app too.
      expect(
        (await call('DELETE', `/staff/${id}/grants/${String(grant?._id)}`, { as: await asOwner() }))
          .status,
      ).toBe(204);
      expect(refusal(await enter('admin'))).toEqual([403, 'IDENTITY_NO_ROLE_HERE']);
    });

    test('for an email off the allowlist, with an account, or with an invite already is refused at its field', async () => {
      const as = await asOwner();
      expect(refusal(await invite(as, {}))).toEqual([
        422,
        'IDENTITY_INVITE_NOT_ALLOWLISTED',
        'email',
      ]);
      await member('kavya@example.com', 'superAdmin', [PUNE]);
      expect(refusal(await invite(as, { email: 'kavya@example.com' }))).toEqual([
        409,
        'IDENTITY_STAFF_EXISTS',
        'email',
      ]);
      await allow('asha@example.com');
      expect((await invite(as, {})).status).toBe(201);
      expect(refusal(await invite(as, { role: 'superAdmin', placeCode: PUNE }))).toEqual([
        409,
        'IDENTITY_INVITE_EXISTS',
        'email',
      ]);
      expect(refusal(await invite(as, { placeCode: RETIRED }))).toEqual([
        422,
        'IDENTITY_PLACE_NOT_FOUND',
        'placeCode',
      ]);
      expect(refusal(await invite(as, { lastDay: '2027-12-27' }))).toEqual([
        400,
        'VALIDATION_FAILED',
        'lastDay',
      ]);
      expect(codes).toHaveLength(1);
      expect(await invites().countDocuments({})).toBe(1);
    });

    test('an email that does not go leaves the invite, which is sent again with a new code', async () => {
      await allow('asha@example.com');
      down.codes = true;
      const made = await invite(await asOwner(), {});
      expect(made.status).toBe(201);
      expect(made.json['sentAt']).toBeNull();
      expect(logged).toEqual([
        {
          level: 'error',
          fields: {
            requestId: expect.any(String) as unknown,
            error: expect.any(String) as unknown,
          },
        },
      ]);
      const list = async () =>
        (await call('GET', '/invites', { as: await asOwner() })).json['invites'] as Record<
          string,
          unknown
        >[];
      expect(await list()).toEqual([made.json]);

      down.codes = false;
      clock.advance(73 * HOUR);
      expect((await list())[0]).toMatchObject({ expired: true, sentAt: null });
      const resend = async () =>
        call('POST', `/invites/${String(made.json['id'])}/send`, { as: await asOwner() });
      const sent = await resend();
      expect(sent.status).toBe(200);
      expect(sent.json).toMatchObject({
        id: made.json['id'],
        sentAt: clock.now().toISOString(),
        expiresAt: new Date(clock.now().getTime() + 72 * HOUR).toISOString(),
        expired: false,
      });
      const first = codes[0]?.code ?? '';
      await resend();
      const second = codes[1]?.code ?? '';
      expect(second).not.toBe(first);
      const start = (token: string) =>
        call('POST', '/setup/authenticator', { body: { token, app: 'admin' } });
      expect(refusal(await start(first))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await start(second)).status).toBe(200);
      const again = (await audited()).filter((one) => one.action === 'identity.invite.sentAgain');
      const asked = { role: 'admin', place: `subDistrict:${String(HAVELI)}` };
      expect(again.map((one) => one.changes)).toEqual([shown(null, asked), shown(null, asked)]);

      // Off the allowlist, or past the role's last day, it is not sent.
      const entry = (await service.allowlist.list()).find(
        ({ emailNorm }) => emailNorm === 'asha@example.com',
      );
      await db()
        .collection('allowlist')
        .deleteOne({ _id: entry?._id as ObjectId });
      expect(refusal(await resend())).toEqual([422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', 'email']);
      expect(refusal(await start(second))).toEqual([403, 'IDENTITY_NOT_ALLOWLISTED']);
      await allow('asha@example.com');
      await invites().updateOne({}, { $set: { lastDay: '2026-12-28' } });
      const past = await resend();
      expect(refusal(past)).toEqual([400, 'VALIDATION_FAILED', 'lastDay']);
      expect(past.json['error']).toMatchObject({
        details: {
          issues: [
            {
              message:
                'The last day of this role has passed. Cancel the invite and make a new one.',
            },
          ],
        },
      });
      expect(refusal(await start(second))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      expect((await list())[0]).toMatchObject({ expired: true });
      expect(codes).toHaveLength(2);
    });

    test('AC-IDENTITY-10, SR-025: its code in another app says which one, and takes no try', async () => {
      await allow('kavya@example.com');
      await invite(await asOwner(), {
        email: 'kavya@example.com',
        role: 'superAdmin',
        placeCode: PUNE,
      });
      const token = codes[0]?.code ?? '';
      const elsewhere = await call('POST', '/setup/authenticator', {
        body: { token, app: 'admin' },
      });
      expect(refusal(elsewhere)).toEqual([400, 'IDENTITY_INVITE_OTHER_APP']);
      expect(messageOf(elsewhere)).toContain('for the Super Admin app');
      // A page of before this release does not say where it is: its last step does.
      const started = await call('POST', '/setup/authenticator', { body: { token } });
      const code = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
      const finish = (app: App) =>
        call('POST', '/setup/finish', { body: { token, password: PHRASE, code, app } });
      expect(refusal(await finish('master'))).toEqual([400, 'IDENTITY_INVITE_OTHER_APP']);
      expect((await invites().findOne({}))?.attempts).toBe(0);
      expect((await finish('super-admin')).status).toBe(200);

      await allow('asha@example.com');
      await invite(await asOwner(), {});
      const admins = await call('POST', '/setup/authenticator', {
        body: { token: codes[1]?.code ?? '', app: 'super-admin' },
      });
      expect(messageOf(admins)).toContain('for the Admin app');
    });

    test('its 72 hours end on the minute, and its role’s last day is a day of it', async () => {
      await allow('asha@example.com');
      const today = await invite(await asOwner(), { lastDay: '2026-12-26' });
      expect(today.json).toMatchObject({ lastDay: '2026-12-26', expired: false });
      const path = `/invites/${String(today.json['id'])}`;
      expect((await call('POST', `${path}/send`, { as: await asOwner() })).status).toBe(200);
      expect((await call('DELETE', path, { as: await asOwner() })).status).toBe(204);
      await invite(await asOwner(), {});
      const expired = async () => {
        const answer = await call('GET', '/invites', { as: await asOwner() });
        return (answer.json['invites'] as { expired: boolean }[]).map((one) => one.expired);
      };
      clock.advance(72 * HOUR - 1);
      expect(await expired()).toEqual([false]);
      clock.advance(1);
      expect(await expired()).toEqual([true]);
    });

    test('one of several: the list has the newest first, and a change is of that one alone', async () => {
      const as = await asOwner();
      const all = [
        { email: 'asha@example.com', role: 'admin', placeCode: HAVELI },
        { email: 'kavya@example.com', role: 'superAdmin', placeCode: PUNE },
        { email: 'meera@example.com', role: 'stateAdmin', placeCode: MAHARASHTRA },
      ];
      const ids: string[] = [];
      for (const one of all) {
        await allow(one.email);
        ids.push(String((await invite(as, one)).json['id']));
        clock.advance(SECOND);
      }
      const list = async () =>
        (await call('GET', '/invites', { as })).json['invites'] as Record<string, unknown>[];
      const sentAt = (seconds: number) =>
        new Date(START.getTime() + seconds * SECOND).toISOString();
      expect((await list()).map((one) => [one['email'], one['sentAt']])).toEqual([
        ['meera@example.com', sentAt(2)],
        ['kavya@example.com', sentAt(1)],
        ['asha@example.com', sentAt(0)],
      ]);
      const recordOf = (id: string | undefined) => invites().findOne({ _id: new ObjectId(id) });
      const [asha, kavya, meera] = await Promise.all(ids.map(recordOf));

      expect((await call('POST', `/invites/${String(ids[1])}/send`, { as })).status).toBe(200);
      const again = await recordOf(ids[1]);
      expect(again).toMatchObject({ emailNorm: 'kavya@example.com', sentAt: clock.now() });
      expect(again?.codeHash).not.toBe(kavya?.codeHash);
      expect(await recordOf(ids[2])).toEqual(meera);

      expect((await call('DELETE', `/invites/${String(ids[2])}`, { as })).status).toBe(204);
      expect(await recordOf(ids[2])).toBeNull();

      const token = codes.at(-1)?.code ?? '';
      const app = 'super-admin';
      const started = await call('POST', '/setup/authenticator', { body: { token, app } });
      const code = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
      const done = await call('POST', '/setup/finish', {
        body: { token, password: PHRASE, code, app },
      });
      expect(done.status).toBe(200);
      expect(await invites().find({}).toArray()).toEqual([asha]);
    });

    test('the list has 500 of them at most', async () => {
      const now = clock.now();
      await invites().insertMany(
        Array.from({ length: INVITES_MAX + 1 }, (_, index) => ({
          _id: new ObjectId(),
          emailNorm: `staff-${String(index)}@example.com`,
          name: 'Test staff',
          role: 'admin',
          scope: { type: 'subDistrict', id: String(HAVELI) },
          lastDay: '2027-06-30',
          invitedBy: owner._id.toHexString(),
          createdAt: now,
          codeHash: hashToken(`test-token-of-one-of-many-${String(index)}`),
          pendingSecret: null,
          attempts: 0,
          sentAt: now,
          expiresAt: new Date(now.getTime() + 72 * HOUR),
        })),
      );
      const listed = await call('GET', '/invites', { as: await asOwner() });
      expect(listed.json['invites']).toHaveLength(500);
    });

    test('AC-IDENTITY-1: five wrong first codes spend it; a finish before a start, or off the allowlist, makes nothing', async () => {
      await allow('asha@example.com');
      await invite(await asOwner(), {});
      const token = codes[0]?.code ?? '';
      const finish = (code: string, password = PHRASE) =>
        call('POST', '/setup/finish', { body: { token, password, code, app: 'admin' } });
      expect(refusal(await finish('000000'))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      const started = await call('POST', '/setup/authenticator', { body: { token, app: 'admin' } });
      const right = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
      const wrong = right === '000000' ? '111111' : '000000';
      // A password that is refused takes no try.
      expect((await finish(right, 'short')).status).toBe(400);
      expect((await invites().findOne({}))?.attempts).toBe(0);
      await db().collection('allowlist').deleteMany({});
      expect(refusal(await finish(right))).toEqual([403, 'IDENTITY_NOT_ALLOWLISTED']);
      await allow('asha@example.com');
      for (let tries = 0; tries < 5; tries += 1) {
        expect(refusal(await finish(wrong))).toEqual([400, 'IDENTITY_CODE_WRONG']);
      }
      expect(refusal(await finish(right))).toEqual([400, 'IDENTITY_SETUP_INVALID']);
      const listed = await call('GET', '/invites', { as: await asOwner() });
      expect(listed.json['invites']).toEqual([expect.objectContaining({ expired: true })]);
      expect(await service.accounts.byEmail('asha@example.com', 'staff')).toBeUndefined();
    });

    test('accepted twice at once, it makes one account', async () => {
      await allow('asha@example.com');
      await invite(await asOwner(), {});
      const token = codes[0]?.code ?? '';
      const started = await call('POST', '/setup/authenticator', { body: { token, app: 'admin' } });
      const code = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
      const answers = await Promise.all(
        [1, 2].map(() =>
          call('POST', '/setup/finish', { body: { token, password: PHRASE, code, app: 'admin' } }),
        ),
      );
      expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
      expect(await db().collection('accounts').countDocuments({ family: 'staff' })).toBe(2);
      expect(alerts).toHaveLength(1);
    });

    test('cancelled, its code stops working; a second cancel is a 404, and another area’s is one too', async () => {
      await allow('asha@example.com');
      const made = await invite(await asOwner(), {});
      const path = `/invites/${String(made.json['id'])}`;
      const far = await actorOf(await member('ravi@example.com', 'superAdmin', [SURAT]));
      expect(refusal(await call('DELETE', path, { as: far }))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await call('POST', `${path}/send`, { as: far }))).toEqual([404, 'NOT_FOUND']);
      const above = await actorOf(await member('meera@example.com', 'stateAdmin', [MAHARASHTRA]));
      expect(refusal(await call('DELETE', path, { as: above }))).toEqual([403, 'FORBIDDEN']);
      // The district's own Super Admin may, and audit says by which district.
      const near = await actorOf(await member('kavya@example.com', 'superAdmin', [PUNE]));
      expect((await call('DELETE', path, { as: near })).status).toBe(204);
      expect(refusal(await call('DELETE', path, { as: near }))).toEqual([404, 'NOT_FOUND']);
      expect(refusal(await call('POST', `${path}/send`, { as: near }))).toEqual([404, 'NOT_FOUND']);
      const token = codes[0]?.code ?? '';
      expect(refusal(await call('POST', '/setup/authenticator', { body: { token } }))).toEqual([
        400,
        'IDENTITY_SETUP_INVALID',
      ]);
      const entry = (await audited()).find((one) => one.action === 'identity.invite.cancelled');
      expect(entry).toMatchObject({ scope: { type: 'district', id: String(PUNE) } });
      expect(entry?.changes).toEqual(
        shown({ role: 'admin', place: `subDistrict:${String(HAVELI)}` }, null),
      );
    });

    test('gone since it was read, it is a 404: nothing is sent, and audit has nothing of it', async () => {
      await allow('asha@example.com');
      const as = await asOwner();
      for (const [method, end] of [
        ['POST', '/send'],
        ['DELETE', ''],
      ] as const) {
        const made = await invite(as, {});
        codes.length = 0;
        meanwhile = () => invites().deleteMany({});
        const path = `/invites/${String(made.json['id'])}${end}`;
        expect(refusal(await call(method, path, { as }))).toEqual([404, 'NOT_FOUND']);
        expect(codes).toEqual([]);
      }
      expect((await audited()).map((one) => one.action)).toEqual([
        'identity.allowlist.added',
        'identity.invite.created',
        'identity.invite.created',
      ]);
    });
  });

  // The same code over the same data, with one of its parts replaced.
  describe('a change that cannot be finished', () => {
    const NO_ROOM = 121;
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: IDENTITY_SUBSCRIPTIONS,
      clock,
    });
    /** The change is written, and then its audit event is refused. */
    const broken: Outbox = {
      ...outbox,
      append: () =>
        Promise.reject(new MongoServerError({ message: 'refused by the database', code: NO_ROOM })),
    };
    const refused = { code: NO_ROOM };
    const by = async (): Promise<Appointer> => {
      const grants = await service.grants.of(owner._id.toHexString());
      return {
        accountId: owner._id.toHexString(),
        reach: () => grants,
        contextWith: () => context,
        call: { actor: undefined, requestId: 'test-staff' },
      };
    };
    const parts = () => ({
      client: own,
      db: own.db(dbName),
      clock,
      accounts: service.accounts,
      grants: service.grants,
      places: createStaffPlaces(clients['logistics'] as LogisticsClient, {
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      }),
      notify: clients['notify'] as InvitesDeps['notify'],
      outbox,
    });
    const invitesWith = (replaced: Partial<InvitesDeps>) =>
      createInvites({
        ...parts(),
        allowlist: service.allowlist,
        credentials: service.credentials,
        authenticators: service.authenticators,
        onNotSent: () => undefined,
        ...replaced,
      });
    const accepting = async (token: string) => {
      const started = await call('POST', '/setup/authenticator', { body: { token, app: 'admin' } });
      const code = totpCode(String(started.json['secret']), totpStep(clock.now().getTime()));
      return { codeHash: hashToken(token), password: PHRASE, code, app: 'admin', context } as const;
    };

    test('a role given is not kept without its audit', async () => {
      const asha = await member('asha@example.com', 'admin', [HAVELI]);
      const accountId = asha._id.toHexString();
      const before = await grantsOf(accountId);
      const staff = createStaff({ ...parts(), sessions: service.sessions, outbox: broken });
      const asked = { accountId, placeCode: MULSHI, lastDay: '2027-06-30' };
      await expect(staff.give(asked, await by())).rejects.toMatchObject(refused);
      expect(await grantsOf(accountId)).toEqual(before);
      expect(alerts).toEqual([]);
    });

    test('an invite is not made, sent again, cancelled or accepted without its audit', async () => {
      await allow('asha@example.com');
      const failing = invitesWith({ outbox: broken });
      const asked = {
        name: 'Asha Rao',
        email: 'asha@example.com',
        role: 'admin',
        placeCode: HAVELI,
        lastDay: '2027-06-30',
      } as const;
      await expect(failing.create(asked, await by())).rejects.toMatchObject(refused);
      expect(await invites().countDocuments({})).toBe(0);
      expect(codes).toEqual([]);

      const made = await invite(await asOwner(), {});
      const id = String(made.json['id']);
      const accept = await accepting(codes[0]?.code ?? '');
      const before = await invites().find({}).toArray();
      await expect(failing.sendAgain(id, await by())).rejects.toMatchObject(refused);
      await expect(failing.cancel(id, await by())).rejects.toMatchObject(refused);
      await expect(failing.accept(accept)).rejects.toMatchObject(refused);
      expect(await invites().find({}).toArray()).toEqual(before);
      expect(codes).toHaveLength(1);
      expect(await service.accounts.byEmail('asha@example.com', 'staff')).toBeUndefined();
    });

    test('an accept that gets no role makes no account, and its code still works', async () => {
      await allow('asha@example.com');
      await invite(await asOwner(), {});
      const accept = await accepting(codes[0]?.code ?? '');
      const without = invitesWith({
        grants: { ...service.grants, give: () => Promise.resolve(undefined) },
      });
      const invalid = { code: 'IDENTITY_SETUP_INVALID' };
      await expect(without.accept(accept)).rejects.toMatchObject(invalid);
      expect(await service.accounts.byEmail('asha@example.com', 'staff')).toBeUndefined();
      expect((await invitesWith({}).accept(accept)).recoveryCodes).toHaveLength(10);
    });

    test('an invite cancelled as its code is used gives no secret', async () => {
      await allow('asha@example.com');
      await invite(await asOwner(), {});
      const late = invitesWith({
        allowlist: {
          ...service.allowlist,
          isAllowed: async () => {
            await invites().deleteMany({});
            return true;
          },
        },
      });
      await expect(late.start(hashToken(codes[0]?.code ?? ''), 'admin')).rejects.toMatchObject({
        code: 'IDENTITY_SETUP_INVALID',
      });
    });
  });

  describe('30 days before the end (D-545 rule 4)', () => {
    /** Runs the daily jobs of the day: 9:00 in India. */
    const nextMorning = async () => {
      const now = clock.now().getTime();
      const nine = Math.ceil((now - 3.5 * HOUR) / DAY) * DAY + 3.5 * HOUR;
      clock.set(new Date(Math.max(nine, now) + 60 * SECOND));
      await service.tick();
    };

    test('its account gets one email and Master one alert; what did not go goes the next day', async () => {
      await nextMorning();
      emails.length = 0;
      alerts.length = 0;
      const soon = await member('asha@example.com', 'admin', [HAVELI], '2027-01-15');
      await member('ravi@example.com', 'admin', [MULSHI], '2027-06-30');
      const [grant] = await grantsOf(soon._id.toHexString());
      down.security = true;
      await nextMorning();
      expect(emails).toEqual([]);
      expect((await grantsOf(soon._id.toHexString()))[0]?.remindedAt).toBeUndefined();
      down.security = false;
      // The email went and the alert did not: the email is asked for again with the same id, by which
      // notify keeps it one.
      down.alerts = true;
      await nextMorning();
      expect((await grantsOf(soon._id.toHexString()))[0]?.remindedAt).toBeUndefined();
      down.alerts = false;
      await nextMorning();
      const email = {
        // The job of the 27th, whose try failed, tells it each time it runs again.
        id: endingId(grant as AreaGrantRecord, '2026-12-27'),
        accountId: soon._id.toHexString(),
        app: 'admin',
        kind: 'roleEnding',
        at: '2027-01-15T18:30:00.000Z',
        place: 'Haveli, Pune, Maharashtra',
      };
      expect(emails).toEqual([email, email]);
      expect(alerts.filter(({ kind }) => kind === 'identity.grant.ending')).toEqual([
        expect.objectContaining({
          key: String(grant?._id),
          details: {
            accountId: soon._id.toHexString(),
            role: 'admin',
            place: `subDistrict:${String(HAVELI)}`,
            lastDay: '2027-01-15',
          },
        }),
      ]);
      expect((await grantsOf(soon._id.toHexString()))[0]?.remindedAt).toEqual(clock.now());
      await nextMorning();
      expect(emails).toHaveLength(2);

      // Moved away and back: the last news may be of the other end, so this one is news again.
      const path = `/staff/${soon._id.toHexString()}/grants/${String(grant?._id)}`;
      const as = await asOwner();
      for (const lastDay of ['2027-01-20', '2027-01-15']) {
        expect((await call('PUT', path, { as, body: { lastDay } })).status).toBe(200);
      }
      await nextMorning();
      expect(emails).toHaveLength(3);
      expect(emails[2]).toEqual({ ...email, id: expect.any(String) as string });
      expect(emails[2]?.['id']).not.toBe(email.id);
    });
  });
});
