import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { parseKeyring } from '@beautinique/backend-crypto';
import { OUTBOX_COLLECTION } from '@beautinique/backend-events';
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
import { identityAuditActions, type App } from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach } from 'vitest';

import type { AccountRecord } from '../../src/accounts.ts';
import { CODE_COUNTS } from '../../src/codes.ts';
import {
  GRANTS,
  NATIONAL_GRANTS,
  ROLES,
  SELLER_GRANTS,
  STORE_GRANTS,
  STORE_LIMITS,
  SUB_ROLE_GRANTS,
  type GivenRole,
  type GrantRecord,
} from '../../src/grant-records.ts';
import { MASTER_ROLE } from '../../src/grants.ts';
import {
  INVITES,
  NATIONAL_INVITES,
  STORE_INVITES,
  SUB_ROLE_INVITES,
  type InviteRecord,
} from '../../src/invite-records.ts';
import { createIdentityService, type IdentityService } from '../../src/service.ts';
import { SESSIONS } from '../../src/sessions.ts';
import { holdTtls, MONGO_URI } from './containers.ts';
import { memoryValkey } from './memory-valkey.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './service-options.ts';

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 9).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
// 11:30 on 26 December in India.
export const START = new Date('2026-12-26T06:00:00.000Z');
export const SECOND = 1000;
export const HOUR = 3600 * SECOND;
export const DAY = 24 * HOUR;
export const HOME = '203.0.113.30';
// A phrase the fake leak check lets through, never a real one.
export const PHRASE = 'amber kettle orchard sky';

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
export const MAHARASHTRA = 27;
export const PUNE = 490;
export const HAVELI = 4185;
export const MULSHI = 4186;
export const GUJARAT = 24;
export const SURAT = 459;
export const CHORYASI = 3990;
export const NASHIK = 487;
export const NIPHAD = 4160;
export const RETIRED = 4999;
const PLACES = [
  place('state', MAHARASHTRA, 'Maharashtra', '', []),
  place('state', GUJARAT, 'Gujarat', '', []),
  place('district', PUNE, 'Pune', 'Maharashtra', [MAHARASHTRA]),
  place('district', NASHIK, 'Nashik', 'Maharashtra', [MAHARASHTRA]),
  place('subDistrict', NIPHAD, 'Niphad', 'Nashik, Maharashtra', [MAHARASHTRA, NASHIK]),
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
export interface Answer {
  status: number;
  json: Record<string, unknown>;
  cookies: Map<string, string>;
}

/** What an audit entry shows of the fields that changed: from `before` to `after`, by their name. */
export const shown = (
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

/**
 * Identity over its own database with the owner's account alone, asked over HTTP as the bundle asks
 * it: what the tests of the staff and of the sub-roles share. Called inside a `describe`, whose
 * hooks it sets.
 */
export function staffBench(name: string) {
  const clock = createFakeClock(START);
  const dbName = `bq_test_${name}_${randomUUID().slice(0, 8)}`;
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
  /** The places whose own switch is on. */
  const switchedOn = new Set<number>();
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
        placesInside: ({
          level,
          within,
        }: {
          level: string;
          within: { level: string; code: number }[];
        }) => {
          if (down.logistics) return Promise.reject(new Error('logistics does not answer'));
          return Promise.resolve(
            PLACES.filter(
              ({ level: its, area }) =>
                its === level &&
                within.some(
                  (above) => area[above.level as keyof typeof area] === String(above.code),
                ),
            ).map((one) => ({ ...one, on: switchedOn.has(one.code) })),
          );
        },
        // Catalog's alone.
        states: () => Promise.reject(new Error('identity does not ask for the states')),
      }),
    ),
  };
  const facades = ((facade: { service: string }) =>
    clients[facade.service]) as unknown as FacadeResolver;

  /** What audit keeps of each event since `from`, its own checks included (D-510). */
  const audited = async () => {
    const events = await db()
      .collection<{ type: string; payload: string }>(OUTBOX_COLLECTION)
      .find({ type: identityAuditActions.event.type })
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

  /** An account of the staff, on the allowlist, with a role in each of the places; `null` is all of India. */
  async function member(
    email: string,
    role: GivenRole,
    places: (number | null)[],
    lastDay = '2027-06-30',
  ) {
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
    placeCode: number | null,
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
      holdKey: TEST_HOLD_KEY,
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
      delivery: {
        subscribers: TEST_SUBSCRIBERS,
        deliver: () => Promise.resolve('delivered'),
      },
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
    Object.assign(down, { codes: false, security: false, alerts: false, logistics: false });
    for (const list of [codes, emails, alerts, logged, asked, requestIds]) list.length = 0;
    meanwhile = undefined;
    switchedOn.clear();
    actors.clear();
    clock.set(START);
    for (const each of [
      'accounts',
      'allowlist',
      GRANTS,
      SUB_ROLE_GRANTS,
      NATIONAL_GRANTS,
      SELLER_GRANTS,
      INVITES,
      SUB_ROLE_INVITES,
      NATIONAL_INVITES,
      STORE_GRANTS,
      STORE_LIMITS,
      STORE_INVITES,
      CODE_COUNTS,
      SESSIONS,
      OUTBOX_COLLECTION,
    ]) {
      await db().collection(each).deleteMany({});
    }
    await db().collection(ROLES).deleteMany({ system: false });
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

  return {
    clock,
    codes,
    emails,
    alerts,
    logged,
    asked,
    requestIds,
    down,
    switchedOn,
    clients,
    dbName,
    context,
    db,
    grantsOf,
    invites,
    audited,
    call,
    refusal,
    messageOf,
    member,
    actorOf,
    asOwner,
    give,
    invite,
    allow,
    openSession,
    /** What is new with each test: read in its `beforeEach`. */
    now: () => ({ service, owner, own }),
    /** Happens the next time logistics is asked: after a change was read, and before its write. */
    meanwhile: (happens: () => Promise<unknown>) => {
      meanwhile = happens;
    },
  };
}
