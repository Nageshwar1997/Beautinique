import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { hashToken, parseKeyring } from '@beautinique/backend-crypto';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  CLIENT_IP_HEADER,
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type FacadeResolver,
  type Grant,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  identityPermissions,
  SESSION_COOKIES,
  type App,
  type PermissionDefinition,
} from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { ACCOUNTS, type AccountFamily } from '../src/accounts.ts';
import { AUTHENTICATORS } from '../src/authenticators.ts';
import { CODES } from '../src/codes.ts';
import { identityCollections } from '../src/collections.ts';
import { CONSENTS } from '../src/consents.ts';
import { CREDENTIALS, type CredentialRecord } from '../src/credentials.ts';
import { DEVICES } from '../src/devices.ts';
import { identityFacade } from '../src/facade.ts';
import {
  GRANTS,
  NATIONAL_GRANTS,
  SELLER_GRANTS,
  STORE_GRANTS,
  SUB_ROLE_GRANTS,
} from '../src/grant-records.ts';
import { KNOWN_BROWSERS } from '../src/known-browsers.ts';
import type { LeakCheck, LeakResult } from '../src/leak-check.ts';
import { SIGN_IN_FAILURES, SIGN_IN_LOCKS } from '../src/lockout.ts';
import { UNIFORM_MIN_MS } from '../src/pace.ts';
import { createIdentityService, type IdentityService } from '../src/service.ts';
import {
  REFRESH_GRACE_MS,
  SESSIONS,
  SIGN_IN_TICKETS,
  type SessionRecord,
} from '../src/sessions.ts';
import { SETUP_TOKENS } from '../src/setup.ts';
import { TICKET_VALID_MS, type SignInTicketRecord } from '../src/sign-in.ts';
import {
  HELD_TTL_SECONDS,
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  MONGO_URI,
} from './utils/containers.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';

const runs = await integrationRuns('sessions.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 7).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
const START = new Date('2026-12-04T06:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
const HOME = '203.0.113.20';
// A phrase that the leak check is told about in each test, never a real one.
const PHRASE = 'quiet river stone lamp';

const grant = (permission: PermissionDefinition): Grant => ({
  role: 'owner',
  permission: permission.name,
  scope: { type: 'global' },
});

interface Calls {
  security: { kind: string; accountId: string | null; sessionId: string | null }[];
  emails: { accountId: string; app: string; kind: string; browser: string }[];
  alerts: { kind: string; service: string; key?: string; details?: Record<string, unknown> }[];
  /** The sessions whose browser's push notify was told to take away; `true`: it does not answer. */
  forgotten: string[];
  notifyDown: boolean;
  /** Audit does not answer: no security event is kept. */
  auditDown: boolean;
  /** What the service logged as an error. */
  errors: Readonly<Record<string, unknown>>[];
}

function fakeFacades(calls: Calls): FacadeResolver {
  const clients: Record<string, unknown> = {
    notify: {
      sendCode: () => Promise.resolve(null),
      sendSecurity: (input: Calls['emails'][number]) => {
        if (calls.notifyDown) return Promise.reject(new Error('notify does not answer'));
        calls.emails.push(input);
        return Promise.resolve(null);
      },
      raiseAlert: (input: Calls['alerts'][number]) => {
        if (calls.notifyDown) return Promise.reject(new Error('notify does not answer'));
        calls.alerts.push(input);
        return Promise.resolve(null);
      },
      forgetPush: ({ sessionId }: { sessionId: string }) => {
        if (calls.notifyDown) return Promise.reject(new Error('notify does not answer'));
        calls.forgotten.push(sessionId);
        return Promise.resolve(null);
      },
    },
    audit: {
      recordSecurity: (input: Calls['security'][number]) => {
        if (calls.auditDown) return Promise.reject(new Error('audit does not answer'));
        calls.security.push(input);
        return Promise.resolve(null);
      },
    },
  };
  return ((facade: { service: string }) => clients[facade.service]) as unknown as FacadeResolver;
}

interface Answer {
  status: number;
  json: Record<string, unknown> | undefined;
  /** The cookies the answer set, by name: the value and the whole line. */
  set: Map<string, { value: string; line: string }>;
}

interface Ask {
  body?: unknown;
  cookies?: Record<string, string>;
  /** The client's IP as the gateway gives it; `null` sends none (a call that skips the gateway). */
  ip?: string | null;
  /** The browser's `User-Agent`; Chrome on Windows unless given. */
  agent?: string;
  /** Who asks, as the gateway has checked: the signed-in Master, or a session's own actor. */
  who?: 'owner' | Actor;
}

describe.skipIf(!runs)('sign-in, sessions and their cookies on the real MongoDB (D-489)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_sessions_${randomUUID().slice(0, 8)}`;
  const calls: Calls = {
    security: [],
    emails: [],
    alerts: [],
    forgotten: [],
    notifyDown: false,
    auditDown: false,
    errors: [],
  };
  const waits: number[] = [];
  let leak: LeakResult = 'clean';
  const leakCheck: LeakCheck = { name: 'fake', check: () => Promise.resolve(leak) };
  let admin: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;
  let releasedTtls: Record<string, number> = {};

  const owner: Actor = {
    accountId: new ObjectId().toHexString(),
    personId: new ObjectId().toHexString(),
    app: 'master',
    sessionId: 'ses-owner',
    deviceId: 'dev-owner',
    authenticator: true,
    stepUpUntil: START.getTime() + 365 * DAY,
    grants: [
      grant(identityPermissions.allowlistRead),
      grant(identityPermissions.allowlistChange),
      grant(identityPermissions.sessionsEndAll),
    ],
  };

  /** The actors of the sessions that ask in these tests, by their session's id. */
  const actors = new Map<string, Actor>();

  const db = () => admin.db(dbName);
  const sessionOf = (sessionId: string) =>
    db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ _id: new ObjectId(sessionId) });
  const ticketsOf = (accountId: ObjectId) =>
    db().collection(SIGN_IN_TICKETS).countDocuments({ accountId: accountId.toHexString() });
  const laptop = { actor: null, requestId: 'laptop-1', ip: null, browser: null };

  async function call(method: string, path: string, ask: Ask = {}): Promise<Answer> {
    const headers: Record<string, string> = { 'user-agent': ask.agent ?? CHROME };
    if (ask.ip !== null) headers[CLIENT_IP_HEADER] = ask.ip ?? HOME;
    if (ask.cookies !== undefined) {
      headers['cookie'] = Object.entries(ask.cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
    }
    if (ask.who === 'owner') headers['x-test-actor'] = 'owner';
    else if (ask.who !== undefined) {
      actors.set(ask.who.sessionId, ask.who);
      headers['x-test-actor'] = ask.who.sessionId;
    }
    if (ask.body !== undefined) headers['content-type'] = 'application/json';
    const answer = await fetch(`${base}/api/v1/identity${path}`, {
      method,
      headers,
      ...(ask.body === undefined ? {} : { body: JSON.stringify(ask.body) }),
    });
    const text = await answer.text();
    const set = new Map(
      answer.headers.getSetCookie().map((line) => {
        const pair = line.split(';')[0] ?? '';
        const at = pair.indexOf('=');
        return [pair.slice(0, at), { value: pair.slice(at + 1), line }] as const;
      }),
    );
    return {
      status: answer.status,
      json: text === '' ? undefined : (JSON.parse(text) as Record<string, unknown>),
      set,
    };
  }

  /** A staff account on the allowlist, with its password set while the leak check answered `answer`. */
  async function staff(email: string, answer: LeakResult = 'clean') {
    await service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, laptop);
    const account = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
    });
    leak = answer;
    await service.credentials.set(account._id.toHexString(), PHRASE);
    leak = 'clean';
    return account;
  }

  /** A session as the sign-in's last step (ST-4) opens it, with its device's cookie. */
  async function signedIn(family: AccountFamily = 'staff', app: 'master' | 'customer' = 'master') {
    const account = await service.accounts.create({
      family,
      emailNorm: `${randomUUID().slice(0, 8)}@example.com`,
      personId: new ObjectId(),
    });
    return signedInAs(account, family, app);
  }

  /** The same for an account there already: on a new browser, or on the one of `cookie`. */
  async function signedInAs(
    account: { _id: ObjectId; personId: ObjectId },
    family: AccountFamily,
    app: App,
    { browser = 'Chrome on Windows', cookie }: { browser?: string; cookie?: string } = {},
  ) {
    const device = await service.devices.ensure(cookie, app);
    const deviceCookie = device.cookie;
    const tokens = await service.sessions.open({
      owner: {
        accountId: account._id.toHexString(),
        personId: account.personId.toHexString(),
        family,
      },
      app,
      deviceId: device.deviceId,
      browser,
      network: HOME,
      authenticator: family === 'staff',
    });
    return {
      account,
      tokens,
      device: deviceCookie,
      deviceId: device.deviceId,
      cookies: (refresh: string) => ({
        [SESSION_COOKIES.refresh]: refresh,
        [SESSION_COOKIES.device]: deviceCookie,
      }),
      /** Its actor, with the permissions of "My devices" (every role holds them). */
      actor: {
        accountId: account._id.toHexString(),
        personId: account.personId.toHexString(),
        app,
        sessionId: tokens.sessionId,
        deviceId: device.deviceId,
        authenticator: family === 'staff',
        grants: [identityPermissions.sessionRead, identityPermissions.sessionManage].map(
          (permission): Grant => ({
            role: 'admin',
            permission: permission.name,
            scope: { type: 'self' },
          }),
        ),
      } satisfies Actor,
    };
  }

  /** The audit events of one action, the oldest first. */
  const auditOf = async (action: string) =>
    (
      await db()
        .collection<{ type: string; payload: string }>('outbox')
        .find({ type: 'identity.audit.recorded' }, { sort: { _id: 1 } })
        .toArray()
    )
      .map((event) => JSON.parse(event.payload) as { data: Record<string, unknown> })
      .filter((event) => event.data['action'] === action)
      .map((event) => event.data);

  const refreshOf = (answer: Answer) => answer.set.get(SESSION_COOKIES.refresh)?.value ?? '';
  const accessOf = (answer: Answer) => answer.set.get(SESSION_COOKIES.access)?.value ?? '';
  const authenticate = (token: string, app: 'master' | 'customer' = 'master', background = false) =>
    service.sessions.authenticate({ token, app, background });

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-sessions', maxPoolSize: 3 });
    service = createIdentityService({
      client: createMongoClient({ uri: MONGO_URI, appName: 'bq-test-identity', maxPoolSize: 5 }),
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
      leakCheck,
      clock,
      logger: {
        error: (fields) => {
          calls.errors.push(fields);
        },
        warn: () => undefined,
        info: () => undefined,
      },
      actorOf: (request) => {
        const who = request.get('x-test-actor') ?? '';
        return who === 'owner' ? owner : actors.get(who);
      },
      facades: fakeFacades(calls),
      delivery: {
        subscribers: TEST_SUBSCRIBERS,
        deliver: () => Promise.resolve('delivered'),
      },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      instance: `test-${randomUUID().slice(0, 8)}`,
    });
    await service.start();
    // The signed-in Master's own account: what the allowlist never locks out (D-521).
    const own = await service.accounts.create({
      family: 'staff',
      emailNorm: 'master@example.com',
      personId: new ObjectId(owner.personId),
    });
    Object.assign(owner, { accountId: own._id.toHexString() });
    // A ticket, a session and a device end at the fake clock's time, already past by the wall clock:
    // only a test takes them (the start released the schema).
    releasedTtls = await holdTtls(admin.db(dbName));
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
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  test('the release makes the sessions, the devices and the tickets, each with its TTL', async () => {
    const indexes = async (name: string) =>
      Object.fromEntries(
        (await db().collection(name).indexes()).map((index) => [index.name ?? '', index] as const),
      );
    const sessions = await indexes(SESSIONS);
    expect(sessions['accountId_1']).toBeDefined();
    expect(sessions['deviceId_1']?.key).toEqual({ deviceId: 1 });
    expect(sessions['maxUntil_ttl']?.expireAfterSeconds).toBe(HELD_TTL_SECONDS);
    expect(releasedTtls[`${SESSIONS}.maxUntil_ttl`]).toBe(0);
    const devices = await indexes(DEVICES);
    expect(devices['tokenHash_unique']?.unique).toBe(true);
    expect(devices['lastSeenAt_ttl']?.expireAfterSeconds).toBe(HELD_TTL_SECONDS);
    expect(releasedTtls[`${DEVICES}.lastSeenAt_ttl`]).toBe(400 * 24 * 60 * 60);
    expect((await indexes(SIGN_IN_TICKETS))['expiresAt_ttl']?.expireAfterSeconds).toBe(
      HELD_TTL_SECONDS,
    );
    expect(releasedTtls[`${SIGN_IN_TICKETS}.expiresAt_ttl`]).toBe(0);
  });

  test('Q-413: a right password gives a ticket for the authenticator, and a device cookie', async () => {
    const account = await staff('asha@example.com');
    waits.length = 0;
    const answer = await call('POST', '/sign-in', {
      body: { email: 'Asha@Example.com', password: PHRASE, app: 'master' },
    });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({
      challengeId: expect.any(String) as string,
      next: 'authenticator',
    });
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeLessThanOrEqual(UNIFORM_MIN_MS);

    const device = answer.set.get(SESSION_COOKIES.device);
    expect(device?.line).toBe(
      `${SESSION_COOKIES.device}=${device?.value ?? ''}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
    );
    expect(answer.set.has(SESSION_COOKIES.access)).toBe(false);

    const challengeId = answer.json?.['challengeId'] as string;
    const ticket = await db()
      .collection<SignInTicketRecord>(SIGN_IN_TICKETS)
      .findOne({ _id: hashToken(challengeId) });
    expect(ticket).toMatchObject({
      accountId: account._id.toHexString(),
      app: 'master',
      usedAt: null,
      expiresAt: new Date(START.getTime() + TICKET_VALID_MS),
    });

    // The same browser keeps its device: the cookie it sends goes out again, for a year from now, so
    // it never ends before the session it holds.
    const again = await call('POST', '/sign-in', {
      body: { email: 'asha@example.com', password: PHRASE, app: 'admin' },
      cookies: { [SESSION_COOKIES.device]: device?.value ?? '' },
    });
    expect(again.status).toBe(200);
    expect([...again.set.keys()]).toEqual([SESSION_COOKIES.device]);
    expect(again.set.get(SESSION_COOKIES.device)?.line).toBe(device?.line);
    const second = await db()
      .collection<SignInTicketRecord>(SIGN_IN_TICKETS)
      .findOne({ _id: hashToken(again.json?.['challengeId'] as string) });
    expect(second?.deviceId).toBe(ticket?.deviceId);
  });

  test('D-489 rule 8: a wrong password, no account, a disabled one: one 401, as late, no device', async () => {
    await staff('bina@example.com');
    await service.allowlist.add(
      { emailNorm: 'nobody@example.com', kind: 'exact', note: null },
      laptop,
    );
    const disabled = await staff('chitra@example.com');
    await db()
      .collection('accounts')
      .updateOne({ _id: disabled._id }, { $set: { status: 'disabled' } });

    const answers = [];
    for (const email of ['bina@example.com', 'nobody@example.com', 'chitra@example.com']) {
      waits.length = 0;
      const password = email === 'bina@example.com' ? 'not the right phrase' : PHRASE;
      const answer = await call('POST', '/sign-in', {
        body: { email, password, app: 'master' },
        ip: '198.51.100.30',
      });
      expect(waits, email).toHaveLength(1);
      expect(answer.set.size, email).toBe(0);
      const error = answer.json?.['error'] as { code: string; message: string } | undefined;
      answers.push({ status: answer.status, code: error?.code, message: error?.message });
    }
    expect(answers[0]).toEqual({
      status: 401,
      code: 'IDENTITY_SIGN_IN_FAILED',
      message: 'The email or the password is not right.',
    });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);

    const outside = await call('POST', '/sign-in', {
      body: { email: 'stranger@example.com', password: PHRASE, app: 'master' },
    });
    expect(outside.status).toBe(403);
    expect(outside.json).toMatchObject({ error: { code: 'IDENTITY_NOT_ALLOWLISTED' } });
    const customer = await call('POST', '/sign-in', {
      body: { email: 'bina@example.com', password: PHRASE, app: 'customer' },
    });
    expect(customer.status).toBe(400);
  });

  test('SR-014: once a network is locked, even the right password gets the same 401', async () => {
    await staff('deepa@example.com');
    const ip = '198.51.100.40';
    for (let tries = 0; tries < 10; tries += 1) {
      const wrong = await call('POST', '/sign-in', {
        body: {
          email: 'deepa@example.com',
          password: `wrong phrase ${String(tries)}`,
          app: 'master',
        },
        ip,
      });
      expect(wrong.status).toBe(401);
    }
    const locked = await call('POST', '/sign-in', {
      body: { email: 'deepa@example.com', password: PHRASE, app: 'master' },
      ip,
    });
    expect(locked.status).toBe(401);
    expect(locked.json).toMatchObject({ error: { code: 'IDENTITY_SIGN_IN_FAILED' } });
    expect(calls.security).toContainEqual(
      expect.objectContaining({ kind: 'identity.signIn.locked' }),
    );
    const elsewhere = await call('POST', '/sign-in', {
      body: { email: 'deepa@example.com', password: PHRASE, app: 'master' },
      ip: '198.51.100.41',
    });
    expect(elsewhere.status).toBe(200);
  });

  test('SR-014: of 20 sign-ins at once, the right password after the lock is the same 401', async () => {
    const account = await staff('divya@example.com');
    const ip = '198.51.100.45';
    const signIn = (password: string, from = ip) =>
      call('POST', '/sign-in', {
        body: { email: 'divya@example.com', password, app: 'master' },
        ip: from,
      });
    const wrong = Array.from({ length: 19 }, (_, at) => signIn(`wrong phrase ${String(at)}`));
    // All 19 are on their way, each past the check before its password, when the right one comes.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const answers = await Promise.all([...wrong, signIn(PHRASE)]);
    expect(answers.map((answer) => answer.status)).toEqual(Array(20).fill(401));
    expect(answers.at(-1)?.json).toMatchObject({ error: { code: 'IDENTITY_SIGN_IN_FAILED' } });
    expect(answers.at(-1)?.set.size).toBe(0);
    const accountId = account._id.toHexString();
    expect(await db().collection(SIGN_IN_TICKETS).countDocuments({ accountId })).toBe(0);
    // Each of the 20 is a security event, the right password behind the lock too (SR-077).
    const failed = calls.security.filter(
      (event) => event.kind === 'identity.signIn.failed' && event.accountId === accountId,
    );
    expect(failed).toHaveLength(20);
    // A lock of one network: the same password from another one still works.
    expect((await signIn(PHRASE, '198.51.100.46')).status).toBe(200);
  });

  test('SR-013: a password the leak check could not ask is asked again at the sign-in', async () => {
    const account = await staff('esha@example.com', 'unknown');
    const pending = async () =>
      (
        await db()
          .collection<CredentialRecord>(CREDENTIALS)
          .findOne({ _id: account._id.toHexString() })
      )?.leakCheckPending;
    expect(await pending()).toBe(true);
    const signIn = () =>
      call('POST', '/sign-in', {
        body: { email: 'esha@example.com', password: PHRASE, app: 'master' },
      });

    leak = 'unknown';
    expect((await signIn()).status).toBe(200);
    expect(await pending()).toBe(true);

    leak = 'leaked';
    const leaked = await signIn();
    expect(leaked.status).toBe(403);
    expect(leaked.json).toMatchObject({ error: { code: 'IDENTITY_PASSWORD_RESET_REQUIRED' } });
    expect(await pending()).toBe(true);

    leak = 'clean';
    expect((await signIn()).status).toBe(200);
    expect(await pending()).toBe(false);
    leak = 'leaked';
    expect((await signIn()).status).toBe(200);
    leak = 'clean';
  });

  test('D-489 rule 1: a ticket is taken once, on its device and in its app, within 5 minutes', async () => {
    const account = await staff('farah@example.com');
    const answer = await call('POST', '/sign-in', {
      body: { email: 'farah@example.com', password: PHRASE, app: 'master' },
    });
    const challengeId = answer.json?.['challengeId'] as string;
    const deviceId = (await service.devices.find(
      answer.set.get(SESSION_COOKIES.device)?.value,
    )) as string;
    expect(await service.signIn.take(challengeId, new ObjectId().toHexString(), 'master')).toBe(
      undefined,
    );
    expect(await service.signIn.take(challengeId, deviceId, 'admin')).toBeUndefined();
    expect(await service.signIn.take('no such challenge', deviceId, 'master')).toBeUndefined();
    expect(await service.signIn.take(challengeId, deviceId, 'master')).toBe(
      account._id.toHexString(),
    );
    expect(await service.signIn.take(challengeId, deviceId, 'master')).toBeUndefined();

    const later = await call('POST', '/sign-in', {
      body: { email: 'farah@example.com', password: PHRASE, app: 'master' },
      cookies: { [SESSION_COOKIES.device]: answer.set.get(SESSION_COOKIES.device)?.value ?? '' },
    });
    clock.advance(TICKET_VALID_MS);
    expect(
      await service.signIn.take(later.json?.['challengeId'] as string, deviceId, 'master'),
    ).toBeUndefined();
  });

  test('SR-027, SR-028: a refresh turns the token and sets both cookies; the access token works', async () => {
    const { tokens, cookies, account } = await signedIn();
    const actor = await authenticate(tokens.access.token);
    expect(actor).toEqual({
      actor: {
        accountId: account._id.toHexString(),
        personId: account.personId.toHexString(),
        app: 'master',
        sessionId: tokens.sessionId,
        deviceId: expect.any(String) as string,
        authenticator: true,
        grants: [],
      },
    });

    clock.advance(10 * MINUTE);
    expect(await authenticate(tokens.access.token)).toEqual({ problem: 'invalid' });
    const answer = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
    });
    expect(answer.status).toBe(204);
    const access = answer.set.get(SESSION_COOKIES.access);
    const refresh = answer.set.get(SESSION_COOKIES.refresh);
    expect(access?.line).toBe(
      `${SESSION_COOKIES.access}=${access?.value ?? ''}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`,
    );
    expect(refresh?.line).toMatch(
      new RegExp(
        `^${SESSION_COOKIES.refresh}=${tokens.sessionId}\\.[A-Za-z0-9_-]{43}\\.c1\\.t1\\.[A-Za-z0-9_-]{43}; Path=/api/v1/identity/session; Max-Age=\\d+; HttpOnly; Secure; SameSite=Strict$`,
      ),
    );
    expect(refresh?.value).not.toBe(tokens.refresh.token);
    expect(answer.set.has(SESSION_COOKIES.device)).toBe(false);
    expect(await authenticate(accessOf(answer))).toMatchObject({
      actor: { sessionId: tokens.sessionId },
    });
    expect(await authenticate(accessOf(answer), 'customer')).toEqual({ problem: 'invalid' });
  });

  test('a late or second answer within the window gets the same next token (SR-028)', async () => {
    const { tokens, cookies } = await signedIn();
    const [first, second] = await Promise.all([
      call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) }),
      call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) }),
    ]);
    expect([first.status, second.status]).toEqual([204, 204]);
    expect(refreshOf(second)).toBe(refreshOf(first));

    clock.advance(REFRESH_GRACE_MS - 1_000);
    const late = await call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) });
    expect(refreshOf(late)).toBe(refreshOf(first));
    // The window counts from the last time it went out.
    clock.advance(REFRESH_GRACE_MS - 1_000);
    const later = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
    });
    expect(refreshOf(later)).toBe(refreshOf(first));

    // The next token itself stays for the window too, with a new access token: a tab that has it
    // already does not push the others two turns behind.
    const early = await call('POST', '/session/refresh', { cookies: cookies(refreshOf(first)) });
    expect(early.status).toBe(204);
    expect(refreshOf(early)).toBe(refreshOf(first));
    expect(await authenticate(accessOf(early))).toHaveProperty('actor');
    clock.advance(REFRESH_GRACE_MS);
    const last = await call('POST', '/session/refresh', { cookies: cookies(refreshOf(first)) });
    expect(refreshOf(last)).toBe(refreshOf(first));
    // Then it turns as any: the one before it is now the last one, and the first is a copy.
    clock.advance(1);
    const next = await call('POST', '/session/refresh', { cookies: cookies(refreshOf(first)) });
    expect(next.status).toBe(204);
    expect(refreshOf(next)).not.toBe(refreshOf(first));
    const old = await call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) });
    expect(old.status).toBe(401);
    expect(await sessionOf(tokens.sessionId)).toMatchObject({ endReason: 'reused' });
  });

  test('an answer lost for longer gets a new token; the one it never got is a copy if it comes back', async () => {
    const { tokens, cookies, account } = await signedIn();
    const lost = await call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) });
    clock.advance(REFRESH_GRACE_MS + 1_000);
    const retry = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
    });
    expect(retry.status).toBe(204);
    expect(refreshOf(retry)).not.toBe(refreshOf(lost));
    // The same retry again soon gets that one again.
    const again = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
    });
    expect(refreshOf(again)).toBe(refreshOf(retry));

    calls.security.length = 0;
    calls.emails.length = 0;
    calls.alerts.length = 0;
    const copy = await call('POST', '/session/refresh', { cookies: cookies(refreshOf(lost)) });
    expect(copy.status).toBe(401);
    expect(copy.set.get(SESSION_COOKIES.access)?.line).toContain('Max-Age=0');
    expect(copy.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
    expect(await sessionOf(tokens.sessionId)).toMatchObject({ endReason: 'reused' });
    expect(calls.security).toEqual([
      expect.objectContaining({
        kind: 'identity.session.reused',
        accountId: account._id.toHexString(),
        sessionId: tokens.sessionId,
      }),
    ]);
    expect(calls.emails).toEqual([
      {
        accountId: account._id.toHexString(),
        app: 'master',
        kind: 'sessionReused',
        at: clock.now().toISOString(),
        browser: 'Chrome on Windows',
      },
    ]);
    // The owner's alert names the account by its id, and nothing else of it or of the token.
    expect(calls.alerts).toEqual([
      { kind: 'identity.session.reused', service: 'identity', key: account._id.toHexString() },
    ]);
    expect(
      (await call('POST', '/session/refresh', { cookies: cookies(refreshOf(retry)) })).status,
    ).toBe(401);
  });

  test('the token just turned from another network is a lost answer, not the same token', async () => {
    const { tokens, cookies } = await signedIn();
    const first = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
    });
    const moved = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
      ip: '192.0.2.50',
    });
    expect(moved.status).toBe(204);
    expect(refreshOf(moved)).not.toBe(refreshOf(first));
    // The token now, from a third network in the same minute, turns too.
    const again = await call('POST', '/session/refresh', {
      cookies: cookies(refreshOf(moved)),
      ip: '192.0.2.60',
    });
    expect(again.status).toBe(204);
    expect(refreshOf(again)).not.toBe(refreshOf(moved));
  });

  /** What the last calls told of: the security events, the emails and the owner's alerts. */
  const told = () => ({
    events: calls.security.length,
    emails: calls.emails.length,
    alerts: calls.alerts.length,
  });
  const forgetTold = () => {
    calls.security.length = 0;
    calls.emails.length = 0;
    calls.alerts.length = 0;
  };
  const refreshWith = (refresh: string, device: string | undefined, ip?: string) =>
    call('POST', '/session/refresh', {
      cookies: {
        [SESSION_COOKIES.refresh]: refresh,
        ...(device === undefined ? {} : { [SESSION_COOKIES.device]: device }),
      },
      ...(ip === undefined ? {} : { ip }),
    });
  /** The token without its seal, as every one was before the seals. */
  const unsealed = (token: string) => token.split('.').slice(0, 2).join('.');
  const secretOf = (token: string) => token.split('.')[1] ?? '';
  const sealOf = (token: string) => token.split('.').slice(2).join('.');

  /**
   * A session that has turned three times on its own browser, more than a minute apart, and lost an
   * answer each time: its token now, the one before it, two older ones, and two lost ones.
   */
  async function turned() {
    const session = await signedIn();
    const step = async (refresh: string) => {
      clock.advance(REFRESH_GRACE_MS + 1);
      const answer = await refreshWith(refresh, session.device);
      expect(answer.status).toBe(204);
      return refreshOf(answer);
    };
    const first = session.tokens.refresh.token;
    const lostFirst = await step(first);
    const second = await step(first);
    const lostSecond = await step(second);
    const previous = await step(second);
    const present = await step(previous);
    forgetTold();
    return { ...session, first, lostFirst, second, lostSecond, previous, present };
  }

  test('SR-028, AC-IDENTITY-6: a token of this session that is no longer in turn ends it, from any device', async () => {
    const other = await service.devices.ensure(undefined, 'master');
    for (const which of ['first', 'lostFirst', 'second', 'lostSecond'] as const) {
      for (const device of ['own', 'other', 'none'] as const) {
        const session = await turned();
        const cookie = { own: session.device, other: other.cookie, none: undefined }[device];
        const answer = await refreshWith(session[which], cookie, '192.0.2.77');
        expect(answer.status, `${which}, ${device}`).toBe(401);
        expect(answer.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
        expect(await sessionOf(session.tokens.sessionId)).toMatchObject({
          endReason: 'reused',
          endedAt: clock.now(),
        });
        expect(told(), `${which}, ${device}`).toEqual({ events: 1, emails: 1, alerts: 1 });
        // The browser that holds the token now is out too, and nothing is told a second time.
        expect((await refreshWith(session.present, session.device)).status).toBe(401);
        expect(told(), `${which}, ${device}`).toEqual({ events: 1, emails: 1, alerts: 1 });
      }
    }
  });

  test('SR-028, AC-IDENTITY-6: the token now or the one before it, from another device, ends the session', async () => {
    const other = await service.devices.ensure(undefined, 'master');
    for (const which of ['present', 'previous'] as const) {
      for (const device of [other.cookie, 'not a device', undefined]) {
        for (const late of [0, REFRESH_GRACE_MS + 1]) {
          const session = await turned();
          clock.advance(late);
          const answer = await refreshWith(session[which], device);
          const what = `${which}, ${String(device)}, ${String(late)}`;
          expect(answer.status, what).toBe(401);
          expect(answer.set.get(SESSION_COOKIES.refresh)?.line, what).toBe(
            `${SESSION_COOKIES.refresh}=; Path=/api/v1/identity/session; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
          );
          expect(await sessionOf(session.tokens.sessionId), what).toMatchObject({
            endReason: 'reused',
          });
          expect(told(), what).toEqual({ events: 1, emails: 1, alerts: 1 });
        }
      }
    }
  });

  test('SR-028: a token that was never given for the session changes nothing, from any device', async () => {
    const session = await turned();
    const another = await signedIn();
    const { sessionId } = session.tokens;
    const madeUp = 'A'.repeat(43);
    const foreign = another.tokens.refresh.token;
    const tokens = {
      'no seal': `${sessionId}.${madeUp}`,
      'a seal that is none': `${sessionId}.${madeUp}.seal`,
      'the seal of another secret': `${sessionId}.${madeUp}.${sealOf(session.present)}`,
      'a token of another session': `${sessionId}.${secretOf(foreign)}.${sealOf(foreign)}`,
      'an old one with a changed seal': `${session.first.slice(0, -2)}${session.first.endsWith('AA') ? 'BA' : 'AA'}`,
      'an old one from before the seals': unsealed(session.first),
      'a seal too long': `${sessionId}.${madeUp}.${'a'.repeat(129)}`,
      'an empty seal': `${session.first.split('.').slice(0, 2).join('.')}.`,
      'a session that is not there': `${new ObjectId().toHexString()}.${secretOf(foreign)}.${sealOf(foreign)}`,
    };
    const before = await sessionOf(sessionId);
    const other = await service.devices.ensure(undefined, 'master');
    for (const [what, token] of Object.entries(tokens)) {
      for (const device of [session.device, other.cookie, undefined]) {
        expect((await refreshWith(token, device)).status, what).toBe(401);
      }
    }
    expect((await call('POST', '/session/refresh')).status).toBe(401);
    expect(await sessionOf(sessionId)).toEqual(before);
    expect(told()).toEqual({ events: 0, emails: 0, alerts: 0 });
    expect((await refreshWith(session.present, session.device)).status).toBe(204);
  });

  test('SR-028: a session that has ended, or is past its time, tells of no copy', async () => {
    const other = await service.devices.ensure(undefined, 'master');
    const out = await turned();
    await service.sessions.end(out.tokens.sessionId, 'signOut');
    for (const token of [out.present, out.previous, out.first, out.lostSecond]) {
      for (const device of [out.device, other.cookie]) {
        expect((await refreshWith(token, device)).status).toBe(401);
      }
    }
    expect(await sessionOf(out.tokens.sessionId)).toMatchObject({ endReason: 'signOut' });

    const idle = await turned();
    clock.advance(30 * MINUTE);
    expect((await refreshWith(idle.first, other.cookie)).status).toBe(401);
    expect(await sessionOf(idle.tokens.sessionId)).toMatchObject({ endReason: 'idle' });
    expect(told()).toEqual({ events: 0, emails: 0, alerts: 0 });
  });

  test('SR-028: many old tokens at once are one end, one event and one email', async () => {
    const session = await turned();
    const answers = await Promise.all(
      [session.first, session.lostFirst, session.second, session.lostSecond, session.first].map(
        (token) => refreshWith(token, session.device),
      ),
    );
    expect(answers.map((answer) => answer.status)).toEqual([401, 401, 401, 401, 401]);
    expect(await sessionOf(session.tokens.sessionId)).toMatchObject({ endReason: 'reused' });
    expect(told()).toEqual({ events: 1, emails: 1, alerts: 1 });
  });

  test('SR-028, SR-014: a copy or a lock is told by each way that answers, and the answer is the same', async () => {
    const reused = async () => {
      const session = await turned();
      calls.errors.length = 0;
      const answer = await refreshWith(session.first, session.device);
      expect(answer.status).toBe(401);
      expect(answer.json).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
      expect(answer.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
      expect(await sessionOf(session.tokens.sessionId)).toMatchObject({ endReason: 'reused' });
      return calls.errors.map(({ news, error }) => [news, error]);
    };
    // The tenth wrong password of a network places its lock, and is a failed sign-in itself.
    const locked = async (email: string, ip: string) => {
      await staff(email);
      for (let tries = 0; tries < 10; tries += 1) {
        calls.errors.length = 0;
        const wrong = await call('POST', '/sign-in', {
          body: { email, password: `wrong phrase ${String(tries)}`, app: 'master' },
          ip,
        });
        expect(wrong.status).toBe(401);
      }
      return calls.errors.map(({ news, error }) => [news, error]);
    };
    try {
      calls.auditDown = true;
      const noAudit = 'audit does not answer';
      expect(await reused()).toEqual([['identity.session.reused', noAudit]]);
      expect(told()).toEqual({ events: 0, emails: 1, alerts: 1 });
      calls.alerts.length = 0;
      expect(await locked('oviya@example.com', '198.51.100.60')).toEqual([
        ['identity.signIn.locked', noAudit],
        ['identity.signIn.failed', noAudit],
      ]);
      expect(calls.alerts).toEqual([expect.objectContaining({ kind: 'identity.signIn.locked' })]);

      calls.auditDown = false;
      calls.notifyDown = true;
      const noNotify = 'notify does not answer';
      expect(await reused()).toEqual([
        ['sessionReused', noNotify],
        ['identity.session.reused', noNotify],
      ]);
      expect(told()).toEqual({ events: 1, emails: 0, alerts: 0 });
      expect(await locked('pooja@example.com', '198.51.100.61')).toEqual([
        ['identity.signIn.locked', noNotify],
      ]);
      expect(calls.security.slice(-2).map(({ kind }) => kind)).toEqual([
        'identity.signIn.locked',
        'identity.signIn.failed',
      ]);
    } finally {
      calls.auditDown = false;
      calls.notifyDown = false;
    }
  });

  test('a session from before the seals goes on: its next token has one, and a copy still ends it', async () => {
    const session = await signedIn();
    const old = unsealed(session.tokens.refresh.token);
    const other = await service.devices.ensure(undefined, 'master');
    forgetTold();
    // The token now, and then the one before it, soon and later: as any token in turn.
    const next = await refreshWith(old, session.device);
    expect(next.status).toBe(204);
    expect(sealOf(refreshOf(next))).toMatch(/^c1\.t1\.[A-Za-z0-9_-]{43}$/);
    expect(refreshOf(await refreshWith(old, session.device))).toBe(refreshOf(next));
    clock.advance(REFRESH_GRACE_MS + 1);
    const later = await refreshWith(old, session.device);
    expect(later.status).toBe(204);
    expect(refreshOf(later)).not.toBe(refreshOf(next));
    expect(told()).toEqual({ events: 0, emails: 0, alerts: 0 });
    // The lost one is known by its hash, with its seal or without.
    expect((await refreshWith(unsealed(refreshOf(next)), session.device)).status).toBe(401);
    expect(await sessionOf(session.tokens.sessionId)).toMatchObject({ endReason: 'reused' });
    expect(told()).toEqual({ events: 1, emails: 1, alerts: 1 });

    const copied = await signedIn();
    forgetTold();
    expect((await refreshWith(unsealed(copied.tokens.refresh.token), other.cookie)).status).toBe(
      401,
    );
    expect(await sessionOf(copied.tokens.sessionId)).toMatchObject({ endReason: 'reused' });
    expect(told()).toEqual({ events: 1, emails: 1, alerts: 1 });
  });

  test('SR-028: tabs that refresh at the same moment all stay signed in, with one token', async () => {
    for (const tabs of [3, 8]) {
      for (let round = 0; round < 4; round += 1) {
        const session = await signedIn();
        forgetTold();
        // The clock moves each time it is read, as the real one does: no two requests of the same
        // moment see the same time.
        const now = clock.now.bind(clock);
        clock.now = () => {
          clock.advance(1);
          return now();
        };
        const answers = await Promise.all(
          Array.from({ length: tabs }, () =>
            refreshWith(session.tokens.refresh.token, session.device),
          ),
        ).finally(() => {
          clock.now = now;
        });
        expect(answers.map((answer) => answer.status)).toEqual(Array(tabs).fill(204));
        expect(new Set(answers.map(refreshOf)).size).toBe(1);
        // A slow one that began before them all is no copy.
        const slow = await refreshWith(session.tokens.refresh.token, session.device);
        expect(slow.status).toBe(204);
        expect((await sessionOf(session.tokens.sessionId))?.endedAt).toBeNull();
        expect(told()).toEqual({ events: 0, emails: 0, alerts: 0 });
      }
    }
  });

  test('D-489 rule 4: a staff session ends after 30 minutes with no act, and at 12 hours', async () => {
    const idle = await signedIn();
    clock.advance(30 * MINUTE);
    expect(
      (await call('POST', '/session/refresh', { cookies: idle.cookies(idle.tokens.refresh.token) }))
        .status,
    ).toBe(401);
    expect(await sessionOf(idle.tokens.sessionId)).toMatchObject({ endReason: 'idle' });

    const busy = await signedIn();
    let access = busy.tokens.access.token;
    let refresh = busy.tokens.refresh.token;
    for (let minutes = 0; minutes < 12 * 60 - 10; minutes += 10) {
      clock.advance(10 * MINUTE - 1_000);
      const answer = await call('POST', '/session/refresh', { cookies: busy.cookies(refresh) });
      expect(answer.status, String(minutes)).toBe(204);
      access = accessOf(answer);
      refresh = refreshOf(answer);
      expect(await authenticate(access)).toHaveProperty('actor');
    }
    clock.advance(20 * MINUTE);
    expect(await authenticate(access)).toEqual({ problem: 'invalid' });
    expect(
      (await call('POST', '/session/refresh', { cookies: busy.cookies(refresh) })).status,
    ).toBe(401);
    expect(await sessionOf(busy.tokens.sessionId)).toMatchObject({ endReason: 'expired' });
  });

  test('SR-094: a background call keeps no session alive; an act moves its end once a minute', async () => {
    const { tokens } = await signedIn('customer', 'customer');
    const before = await sessionOf(tokens.sessionId);
    clock.advance(5 * MINUTE);
    expect(await authenticate(tokens.access.token, 'customer', true)).toHaveProperty('actor');
    expect((await sessionOf(tokens.sessionId))?.lastActiveAt).toEqual(before?.lastActiveAt);

    expect(await authenticate(tokens.access.token, 'customer')).toHaveProperty('actor');
    const acted = await sessionOf(tokens.sessionId);
    expect(acted?.lastActiveAt).toEqual(clock.now());
    expect(acted?.expiresAt).toEqual(new Date(clock.now().getTime() + 30 * DAY));
    clock.advance(30_000);
    await authenticate(tokens.access.token, 'customer');
    expect((await sessionOf(tokens.sessionId))?.lastActiveAt).toEqual(acted?.lastActiveAt);
  });

  test('sign-out ends the session and clears its cookies; with no cookie it is still a 204', async () => {
    const { tokens, cookies } = await signedIn();
    const answer = await call('POST', '/session/sign-out', {
      cookies: cookies(tokens.refresh.token),
    });
    expect(answer.status).toBe(204);
    expect(answer.set.get(SESSION_COOKIES.access)?.line).toContain('Max-Age=0');
    expect(answer.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
    expect(answer.set.has(SESSION_COOKIES.device)).toBe(false);
    expect(await sessionOf(tokens.sessionId)).toMatchObject({ endReason: 'signOut' });
    expect(await authenticate(tokens.access.token)).toEqual({ problem: 'ended' });
    // SR-074: notify is told once, for the session that ended.
    expect(calls.forgotten).toEqual([tokens.sessionId]);
    expect((await call('POST', '/session/sign-out')).status).toBe(204);
    expect(
      (await call('POST', '/session/sign-out', { cookies: { [SESSION_COOKIES.refresh]: 'x' } }))
        .status,
    ).toBe(204);
  });

  test('an email taken off the allowlist ends its sessions; one an alias entry still lets in keeps them', async () => {
    const add = (emailNorm: string, kind: 'exact' | 'aliases') =>
      service.allowlist.add({ emailNorm, kind, note: null }, laptop);
    const open = async (emailNorm: string) => {
      const account = await service.accounts.create({
        family: 'staff',
        emailNorm,
        personId: new ObjectId(),
      });
      const device = await service.devices.ensure(undefined, 'master');
      return service.sessions.open({
        owner: {
          accountId: account._id.toHexString(),
          personId: account.personId.toHexString(),
          family: 'staff',
        },
        app: 'master',
        deviceId: device.deviceId,
        browser: 'Chrome on Windows',
        network: HOME,
        authenticator: true,
      });
    };
    const tester = await add('gita@outlook.com', 'exact');
    await add('owner@example.com', 'aliases');
    const alias = await add('owner+qa@example.com', 'exact');
    const testerSession = await open('gita@outlook.com');
    const aliasSession = await open('owner+qa@example.com');

    expect(
      (await call('DELETE', `/allowlist/${tester._id.toHexString()}`, { who: 'owner' })).status,
    ).toBe(204);
    expect(await sessionOf(testerSession.sessionId)).toMatchObject({ endReason: 'allowlist' });

    expect(
      (await call('DELETE', `/allowlist/${alias._id.toHexString()}`, { who: 'owner' })).status,
    ).toBe(204);
    expect((await sessionOf(aliasSession.sessionId))?.endedAt).toBeNull();
  });

  test('the facade’s authenticate answers the actor, or why not, in its own shape', async () => {
    const { tokens } = await signedIn();
    const binding = service.facades[0];
    const facade = createFacadeClient(
      identityFacade,
      inProcessTransport(binding?.facade ?? identityFacade, binding?.implementation as never),
    );
    const ctx = { actor: undefined, requestId: 'req-auth' };
    const ask = (token: string) =>
      facade.authenticate({ token, app: 'master', background: false }, ctx);
    expect(await ask(tokens.access.token)).toMatchObject({
      actor: { sessionId: tokens.sessionId },
    });
    expect(await ask('not a token')).toEqual({ problem: 'invalid' });
    await service.sessions.end(tokens.sessionId, 'signOut');
    expect(await ask(tokens.access.token)).toEqual({ problem: 'ended' });
  });

  test('a refresh cookie that is no token, and ids that are none, touch no session', async () => {
    const { tokens, device } = await signedIn();
    const answer = await call('POST', '/session/refresh', {
      cookies: { [SESSION_COOKIES.refresh]: 'not.a-token', [SESSION_COOKIES.device]: device },
    });
    expect(answer.status).toBe(401);
    expect(answer.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
    // Twelve letters pass for an ObjectId's bytes, but are not the 24 hex letters of one.
    for (const id of ['not an id', 'twelve chars', `${tokens.sessionId}0`]) {
      await service.sessions.end(id, 'signOut');
      expect(await service.allowlist.remove(id, laptop), id).toBeUndefined();
    }
    expect((await sessionOf(tokens.sessionId))?.endedAt).toBeNull();
    expect(await authenticate(tokens.access.token)).toHaveProperty('actor');
  });

  test('SR-029: a session that is gone is invalid; one past its idle end ends at the next request', async () => {
    const gone = await signedIn();
    await db()
      .collection<SessionRecord>(SESSIONS)
      .deleteOne({ _id: new ObjectId(gone.tokens.sessionId) });
    expect(await authenticate(gone.tokens.access.token)).toEqual({ problem: 'invalid' });

    // A refresh turns the tokens but is no act: the idle end stays 30 minutes after the last act.
    const idle = await signedIn();
    clock.advance(25 * MINUTE);
    const turned = await call('POST', '/session/refresh', {
      cookies: idle.cookies(idle.tokens.refresh.token),
    });
    expect(turned.status).toBe(204);
    clock.advance(5 * MINUTE);
    expect(await authenticate(accessOf(turned))).toEqual({ problem: 'ended' });
    expect(await sessionOf(idle.tokens.sessionId)).toMatchObject({
      endedAt: clock.now(),
      endReason: 'idle',
    });
  });

  test('D-185: the actor carries the step-up time of its session, and none without one', async () => {
    const { tokens } = await signedIn();
    const plain = await authenticate(tokens.access.token);
    expect(plain).toHaveProperty('actor');
    expect((plain as { actor: Actor }).actor).not.toHaveProperty('stepUpUntil');

    const until = new Date(clock.now().getTime() + 5 * MINUTE);
    await db()
      .collection<SessionRecord>(SESSIONS)
      .updateOne({ _id: new ObjectId(tokens.sessionId) }, { $set: { stepUpUntil: until } });
    expect(await authenticate(tokens.access.token, 'master', true)).toMatchObject({
      actor: { sessionId: tokens.sessionId, authenticator: true, stepUpUntil: until.getTime() },
    });
  });

  test('a request with no IP and no browser still works, and a copy is told without them', async () => {
    const { tokens, cookies, account } = await signedIn();
    // A call that skips the gateway has no IP: its network is empty, and the same on its next call.
    const lost = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
      ip: null,
    });
    expect(lost.status).toBe(204);
    expect((await sessionOf(tokens.sessionId))?.refresh.rotatedNetwork).toBe('');
    clock.advance(REFRESH_GRACE_MS + 1_000);
    const retry = await call('POST', '/session/refresh', {
      cookies: cookies(tokens.refresh.token),
      ip: null,
    });
    expect(retry.status).toBe(204);

    calls.security.length = 0;
    calls.emails.length = 0;
    const copy = await call('POST', '/session/refresh', {
      cookies: cookies(refreshOf(lost)),
      ip: '',
      agent: '',
    });
    expect(copy.status).toBe(401);
    expect(calls.security).toEqual([
      expect.objectContaining({ kind: 'identity.session.reused', ip: null, browser: null }),
    ]);
    expect(calls.emails).toEqual([
      expect.objectContaining({ accountId: account._id.toHexString(), browser: 'A browser' }),
    ]);

    await staff('indu@example.com');
    const signIn = await call('POST', '/sign-in', {
      body: { email: 'indu@example.com', password: PHRASE, app: 'master' },
      ip: null,
    });
    expect(signIn.status).toBe(200);
    expect(signIn.json).toMatchObject({ next: 'authenticator' });
  });

  test('an account deleted takes its sessions, tickets, password and record, and no one else’s', async () => {
    const withTicket = async (email: string) => {
      const account = await staff(email);
      const signIn = await call('POST', '/sign-in', {
        body: { email, password: PHRASE, app: 'master' },
      });
      expect(signIn.status).toBe(200);
      const device = await service.devices.ensure(undefined, 'master');
      await service.sessions.open({
        owner: {
          accountId: account._id.toHexString(),
          personId: account.personId.toHexString(),
          family: 'staff',
        },
        app: 'master',
        deviceId: device.deviceId,
        browser: 'Chrome on Windows',
        network: HOME,
        authenticator: true,
      });
      return account;
    };
    const gone = await withTicket('jaya@example.com');
    const kept = await withTicket('kavya@example.com');
    const left = async (accountId: ObjectId) => {
      const hex = accountId.toHexString();
      return {
        sessions: await db().collection(SESSIONS).countDocuments({ accountId: hex }),
        tickets: await db().collection(SIGN_IN_TICKETS).countDocuments({ accountId: hex }),
        password: await db().collection<CredentialRecord>(CREDENTIALS).countDocuments({ _id: hex }),
        account: await db().collection(ACCOUNTS).countDocuments({ _id: accountId }),
      };
    };
    expect(await left(gone._id)).toEqual({ sessions: 1, tickets: 1, password: 1, account: 1 });

    // Every collection's own part of an account delete, in one transaction (docs/ARCHITECTURE.md §10.2).
    const deletes = [...identityCollections.specs.values()].flatMap((spec) =>
      'run' in spec.accountDelete ? [{ name: spec.name, run: spec.accountDelete.run }] : [],
    );
    expect(deletes.map(({ name }) => name).sort()).toEqual([
      ACCOUNTS,
      AUTHENTICATORS,
      CODES,
      CONSENTS,
      CREDENTIALS,
      GRANTS,
      KNOWN_BROWSERS,
      NATIONAL_GRANTS,
      SELLER_GRANTS,
      SESSIONS,
      SETUP_TOKENS,
      SIGN_IN_FAILURES,
      SIGN_IN_LOCKS,
      SIGN_IN_TICKETS,
      STORE_GRANTS,
      SUB_ROLE_GRANTS,
    ]);
    const transaction = admin.startSession();
    try {
      await transaction.withTransaction(async () => {
        for (const { run } of deletes) {
          await run({ db: db(), session: transaction, accountId: gone._id });
        }
      });
    } finally {
      await transaction.endSession();
    }

    expect(await left(gone._id)).toEqual({ sessions: 0, tickets: 0, password: 0, account: 0 });
    expect(await left(kept._id)).toEqual({ sessions: 1, tickets: 1, password: 1, account: 1 });
  });

  test('SR-019: a service given no wait of its own waits for real before a failed sign-in', async () => {
    await staff('lata@example.com');
    const real = createIdentityService({
      client: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-identity-real',
        maxPoolSize: 2,
      }),
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-identity-real-release',
        maxPoolSize: 1,
      }),
      dbName,
      blindKeys: KEYS,
      fieldKeys: TEST_FIELD_KEYS,
      holdKey: TEST_HOLD_KEY,
      ...QUIET_TICKER,
      leakCheck,
      clock,
      logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
      actorOf: () => undefined,
      facades: fakeFacades(calls),
      delivery: {
        subscribers: TEST_SUBSCRIBERS,
        deliver: () => Promise.resolve('delivered'),
      },
    });
    try {
      const began = performance.now();
      await expect(
        real.signIn.password({
          email: 'lata@example.com',
          password: 'not the right phrase',
          app: 'master',
          device: () => Promise.reject(new Error('A wrong password makes no device.')),
          ip: HOME,
          userAgent: null,
          requestId: 'test-pace',
        }),
      ).rejects.toMatchObject({ code: 'IDENTITY_SIGN_IN_FAILED' });
      // The fake clock stands still, so the whole wait is a real one; a timer may end a little early.
      expect(performance.now() - began).toBeGreaterThanOrEqual(UNIFORM_MIN_MS - 10);
    } finally {
      await real.stop();
    }
  });

  test('SR-009, D-521: End all sessions ends every other live one, in every app, with one audit event', async () => {
    const mine = await signedIn();
    const other = await signedIn();
    const customer = await signedIn('customer', 'customer');
    // An account with no session yet, between the two steps of its sign-in.
    const under = await staff('lila@example.com');
    const asked = { email: 'lila@example.com', password: PHRASE, app: 'master' };
    expect((await call('POST', '/sign-in', { body: asked })).status).toBe(200);
    expect(await ticketsOf(under._id)).toBe(1);
    const records = db().collection<SessionRecord>(SESSIONS);
    const liveFilter = { endedAt: null, expiresAt: { $gt: clock.now() } };
    const live = await records.countDocuments(liveFilter);

    expect((await call('POST', '/sessions/end-all')).status).toBe(401);
    const before = owner.sessionId;
    Object.assign(owner, { sessionId: mine.tokens.sessionId });
    try {
      const answer = await call('POST', '/sessions/end-all', { who: 'owner' });
      expect(answer.status).toBe(200);
      expect(answer.json).toEqual({ ended: live - 1 });
    } finally {
      Object.assign(owner, { sessionId: before });
    }
    expect(await ticketsOf(under._id)).toBe(0);
    // Only its own is left, and the ended ones are refused at once.
    expect(await records.countDocuments(liveFilter)).toBe(1);
    expect((await sessionOf(mine.tokens.sessionId))?.endedAt).toBeNull();
    expect(await sessionOf(other.tokens.sessionId)).toMatchObject({ endReason: 'endAll' });
    expect(await authenticate(other.tokens.access.token)).toEqual({ problem: 'ended' });
    expect(await authenticate(customer.tokens.access.token, 'customer')).toEqual({
      problem: 'ended',
    });
    expect(await authenticate(mine.tokens.access.token)).toHaveProperty('actor');

    const events = await auditOf('identity.sessions.endedAll');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      target: { type: 'sessions', id: 'all' },
      changes: [{ field: 'count', shown: true, before: null, after: live - 1 }],
      result: 'succeeded',
    });
    expect(calls.alerts.at(-1)).toMatchObject({
      kind: 'identity.sessions.endedAll',
      service: 'identity',
      details: { count: live - 1 },
    });

    // A session opened after the press is not touched by it.
    const later = await signedIn();
    expect(await authenticate(later.tokens.access.token)).toHaveProperty('actor');
  });

  test('AC-IDENTITY-14: My devices shows the account’s live sessions in every app, this one first, with no IP', async () => {
    const mine = await signedIn();
    const other = (app: App, browser: string) =>
      signedInAs(mine.account, 'staff', app, { browser });
    clock.advance(MINUTE);
    const admin1 = await other('admin', 'Safari on iOS');
    clock.advance(MINUTE);
    const admin2 = await other('admin', 'Edge on Windows');
    const over = await other('admin', 'Firefox on Linux');
    await service.sessions.end(over.tokens.sessionId, 'signOut');
    const idle = await other('admin', 'Opera on Windows');
    await db()
      .collection<SessionRecord>(SESSIONS)
      .updateOne(
        { _id: new ObjectId(idle.tokens.sessionId) },
        { $set: { expiresAt: clock.now() } },
      );
    // Another account's session, and one from before its browser was kept.
    await signedIn();
    await db()
      .collection<SessionRecord>(SESSIONS)
      .updateOne({ _id: new ObjectId(admin1.tokens.sessionId) }, { $unset: { browser: '' } });

    expect((await call('GET', '/sessions')).status).toBe(401);
    const answer = await call('GET', '/sessions', { who: mine.actor });
    expect(answer.status).toBe(200);
    const at = (minutes: number) =>
      new Date(clock.now().getTime() - minutes * MINUTE).toISOString();
    const ends = (minutes: number) =>
      new Date(clock.now().getTime() - minutes * MINUTE + 12 * HOUR).toISOString();
    expect(answer.json).toEqual({
      sessions: [
        {
          id: mine.tokens.sessionId,
          app: 'master',
          browser: 'Chrome on Windows',
          current: true,
          signedInAt: at(2),
          lastActiveAt: at(2),
          endsAt: ends(2),
        },
        {
          id: admin2.tokens.sessionId,
          app: 'admin',
          browser: 'Edge on Windows',
          current: false,
          signedInAt: at(0),
          lastActiveAt: at(0),
          endsAt: ends(0),
        },
        {
          id: admin1.tokens.sessionId,
          app: 'admin',
          browser: 'A browser',
          current: false,
          signedInAt: at(1),
          lastActiveAt: at(1),
          endsAt: ends(1),
        },
      ],
    });
  });

  test('AC-IDENTITY-14: Sign out ends one other session at once, and that device says why', async () => {
    const mine = await signedIn();
    const lost = await signedInAs(mine.account, 'staff', 'admin', { browser: 'Chrome on Android' });
    const kept = await signedInAs(mine.account, 'staff', 'admin');
    const already = (await auditOf('identity.session.ended')).length;
    const path = `/sessions/${lost.tokens.sessionId}`;
    expect((await call('DELETE', path)).status).toBe(401);
    expect((await call('DELETE', path, { who: mine.actor })).status).toBe(204);

    expect(await sessionOf(lost.tokens.sessionId)).toMatchObject({
      endedAt: clock.now(),
      endReason: 'otherDevice',
    });
    expect(
      await service.sessions.authenticate({
        token: lost.tokens.access.token,
        app: 'admin',
        background: false,
      }),
    ).toEqual({ problem: 'ended' });
    expect(await authenticate(mine.tokens.access.token)).toHaveProperty('actor');
    expect((await sessionOf(kept.tokens.sessionId))?.endedAt).toBeNull();

    const events = await auditOf('identity.session.ended');
    expect(events).toHaveLength(already + 1);
    expect(events.at(-1)).toMatchObject({
      actor: { accountId: mine.actor.accountId, role: 'admin', app: 'master' },
      target: { type: 'session', id: lost.tokens.sessionId },
      changes: [
        { field: 'app', shown: true, before: 'admin', after: null },
        { field: 'browser', shown: true, before: 'Chrome on Android', after: null },
      ],
      result: 'succeeded',
    });

    // Its refresh says why, once: the cookies go with the answer.
    const refused = await call('POST', '/session/refresh', {
      cookies: lost.cookies(lost.tokens.refresh.token),
    });
    expect(refused.status).toBe(401);
    expect(refused.json).toMatchObject({
      error: {
        code: 'IDENTITY_SIGNED_OUT_ELSEWHERE',
        message:
          'You were signed out from another device. If that was not you, reset your password.',
      },
    });
    expect(refused.set.get(SESSION_COOKIES.refresh)?.line).toContain('Max-Age=0');
    expect(refused.set.get(SESSION_COOKIES.access)?.line).toContain('Max-Age=0');

    // Pressed again, it is done already: no second event.
    expect((await call('DELETE', path, { who: mine.actor })).status).toBe(204);
    expect(await auditOf('identity.session.ended')).toHaveLength(already + 1);
  });

  test('D-535 rule 3: only the browser that held the session, with its own token, is told why', async () => {
    const mine = await signedIn();
    const lost = await signedInAs(mine.account, 'staff', 'admin');
    // The token turned once: the one before is its own too, for a late or lost answer.
    const turned = await call('POST', '/session/refresh', {
      cookies: lost.cookies(lost.tokens.refresh.token),
    });
    expect(turned.status).toBe(204);
    expect(
      (await call('DELETE', `/sessions/${lost.tokens.sessionId}`, { who: mine.actor })).status,
    ).toBe(204);
    const codeFor = async (cookies: Record<string, string>) => {
      const answer = await call('POST', '/session/refresh', { cookies });
      expect(answer.status).toBe(401);
      return (answer.json?.['error'] as { code: string }).code;
    };
    const elsewhere = 'IDENTITY_SIGNED_OUT_ELSEWHERE';
    expect(await codeFor(lost.cookies(refreshOf(turned)))).toBe(elsewhere);
    expect(await codeFor(lost.cookies(lost.tokens.refresh.token))).toBe(elsewhere);
    // Long after its idle end, while the record is there: the app opened the next morning.
    clock.advance(2 * HOUR);
    expect(await codeFor(lost.cookies(refreshOf(turned)))).toBe(elsewhere);

    // A made-up secret, another browser, no device cookie, and a session that ended another way.
    const madeUp = `${lost.tokens.sessionId}.${'A'.repeat(43)}`;
    expect(await codeFor(lost.cookies(madeUp))).toBe('UNAUTHENTICATED');
    expect(await codeFor(mine.cookies(refreshOf(turned)))).toBe('UNAUTHENTICATED');
    expect(await codeFor({ [SESSION_COOKIES.refresh]: refreshOf(turned) })).toBe('UNAUTHENTICATED');
    const out = await signedIn();
    await service.sessions.end(out.tokens.sessionId, 'signOut');
    expect(await codeFor(out.cookies(out.tokens.refresh.token))).toBe('UNAUTHENTICATED');
  });

  test('SR-074: a sign-out stands with notify not answering', async () => {
    const { tokens, cookies } = await signedIn('customer', 'customer');
    calls.notifyDown = true;
    try {
      const answer = await call('POST', '/session/sign-out', {
        cookies: cookies(tokens.refresh.token),
      });
      expect(answer.status).toBe(204);
    } finally {
      calls.notifyDown = false;
    }
    expect(await sessionOf(tokens.sessionId)).toMatchObject({ endReason: 'signOut' });
  });

  test('SR-074: the live sessions of a list, for notify before a push: not ended, not past their end', async () => {
    const live = await signedIn('customer', 'customer');
    const out = await signedIn('customer', 'customer');
    const idle = await signedIn('customer', 'customer');
    await service.sessions.end(out.tokens.sessionId, 'signOut');
    await db()
      .collection<SessionRecord>(SESSIONS)
      .updateOne(
        { _id: new ObjectId(idle.tokens.sessionId) },
        { $set: { expiresAt: clock.now() } },
      );
    const ids = [live, out, idle].map((one) => one.tokens.sessionId);
    expect(await service.sessions.liveOf([...ids, new ObjectId().toHexString()])).toEqual([
      live.tokens.sessionId,
    ]);
    expect(await service.sessions.liveOf([])).toEqual([]);
  });

  test("D-541: a customer's session has its own sessions, inbox, push and waitlist, each of its own only; staff have none of it", async () => {
    const customer = await signedIn('customer', 'customer');
    const checked = await authenticate(customer.tokens.access.token, 'customer');
    const grants = 'actor' in checked ? checked.actor.grants : [];
    expect(grants.map((one) => [one.role, one.permission, one.scope])).toEqual(
      [
        'identity.session.read',
        'identity.session.manage',
        'notify.inbox.read',
        'notify.push.manage',
        'logistics.waitlist.manage',
      ].map((permission) => ['customer', permission, { type: 'self' }]),
    );
    const staffSession = await signedIn();
    const other = await authenticate(staffSession.tokens.access.token);
    expect('actor' in other ? other.actor.grants : undefined).toEqual([]);
  });

  test('AC-IDENTITY-14, SR-033: another account’s session, its own or none at all is a 404, and stays', async () => {
    const mine = await signedIn();
    const theirs = await signedIn();
    const events = (await auditOf('identity.session.ended')).length;
    const end = async (id: string) =>
      (await call('DELETE', `/sessions/${id}`, { who: mine.actor })).status;
    expect(await end(theirs.tokens.sessionId)).toBe(404);
    expect(await end(mine.tokens.sessionId)).toBe(404);
    expect(await end(new ObjectId().toHexString())).toBe(404);
    expect(await end('not-an-id')).toBe(400);
    // One of another account that has ended is not there either.
    await service.sessions.end(theirs.tokens.sessionId, 'signOut');
    expect(await end(theirs.tokens.sessionId)).toBe(404);
    expect((await sessionOf(mine.tokens.sessionId))?.endedAt).toBeNull();
    expect(await auditOf('identity.session.ended')).toHaveLength(events);

    // One past its idle end is over already: nothing to end, and nothing to tell audit.
    const idle = await signedInAs(mine.account, 'staff', 'admin');
    await db()
      .collection<SessionRecord>(SESSIONS)
      .updateOne(
        { _id: new ObjectId(idle.tokens.sessionId) },
        { $set: { expiresAt: clock.now() } },
      );
    expect(await end(idle.tokens.sessionId)).toBe(204);
    expect((await sessionOf(idle.tokens.sessionId))?.endedAt).toBeNull();
    expect(await auditOf('identity.session.ended')).toHaveLength(events);
  });

  test('AC-IDENTITY-14: Sign out of all other devices ends every other session of the account, and only those', async () => {
    const mine = await signedIn();
    const phone = await signedInAs(mine.account, 'staff', 'master');
    const laptop2 = await signedInAs(mine.account, 'staff', 'admin');
    const out = await signedInAs(mine.account, 'staff', 'admin');
    await service.sessions.end(out.tokens.sessionId, 'signOut');
    const theirs = await signedIn();
    const under = await staff('mira@example.com');
    const asked = { email: 'mira@example.com', password: PHRASE, app: 'master' };
    expect((await call('POST', '/sign-in', { body: asked })).status).toBe(200);
    const events = (await auditOf('identity.sessions.endedOthers')).length;

    expect((await call('POST', '/sessions/end-others')).status).toBe(401);
    const answer = await call('POST', '/sessions/end-others', { who: mine.actor });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({ ended: 2 });
    for (const ended of [phone, laptop2]) {
      expect(await sessionOf(ended.tokens.sessionId)).toMatchObject({ endReason: 'otherDevice' });
    }
    expect(await sessionOf(out.tokens.sessionId)).toMatchObject({ endReason: 'signOut' });
    expect(await authenticate(phone.tokens.access.token)).toEqual({ problem: 'ended' });
    expect(await authenticate(mine.tokens.access.token)).toHaveProperty('actor');
    expect(await authenticate(theirs.tokens.access.token)).toHaveProperty('actor');
    // Another account's sign-in under way goes on.
    expect(await ticketsOf(under._id)).toBe(1);

    const recorded = await auditOf('identity.sessions.endedOthers');
    expect(recorded).toHaveLength(events + 1);
    expect(recorded.at(-1)).toMatchObject({
      target: { type: 'account', id: mine.actor.accountId },
      changes: [{ field: 'count', shown: true, before: null, after: 2 }],
    });

    // With no other session left there is nothing to end, and nothing to tell audit.
    const again = await call('POST', '/sessions/end-others', { who: mine.actor });
    expect(again.json).toEqual({ ended: 0 });
    expect(await auditOf('identity.sessions.endedOthers')).toHaveLength(events + 1);
  });

  test('SR-032: My devices needs its permissions: without them each route is a 403', async () => {
    const mine = await signedIn();
    const other = await signedInAs(mine.account, 'staff', 'admin');
    const reader = { ...mine.actor, grants: mine.actor.grants.slice(0, 1) };
    expect((await call('GET', '/sessions', { who: reader })).status).toBe(200);
    expect(
      (await call('DELETE', `/sessions/${other.tokens.sessionId}`, { who: reader })).status,
    ).toBe(403);
    expect((await call('POST', '/sessions/end-others', { who: reader })).status).toBe(403);
    const none = { ...mine.actor, grants: [] };
    expect((await call('GET', '/sessions', { who: none })).status).toBe(403);
    expect((await sessionOf(other.tokens.sessionId))?.endedAt).toBeNull();
  });

  test('D-535 rule 2: a browser that signs in again is one session: the older ends, and no other browser’s', async () => {
    const first = await signedIn();
    const elsewhere = await signedInAs(first.account, 'staff', 'master');
    const again = await signedInAs(first.account, 'staff', 'master', { cookie: first.device });
    expect(again.deviceId).toBe(first.deviceId);
    expect(await sessionOf(first.tokens.sessionId)).toMatchObject({
      endedAt: clock.now(),
      endReason: 'replaced',
    });
    expect(await authenticate(first.tokens.access.token)).toEqual({ problem: 'ended' });
    expect((await sessionOf(elsewhere.tokens.sessionId))?.endedAt).toBeNull();
    expect((await sessionOf(again.tokens.sessionId))?.endedAt).toBeNull();
    // The older session was not ended by another device: a copy of its token is told nothing.
    const late = await call('POST', '/session/refresh', {
      cookies: first.cookies(first.tokens.refresh.token),
    });
    expect(late.json).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    const list = await call('GET', '/sessions', { who: again.actor });
    expect((list.json?.['sessions'] as { id: string }[]).map((session) => session.id)).toEqual([
      again.tokens.sessionId,
      elsewhere.tokens.sessionId,
    ]);
  });

  test('the keys are ready', async () => {
    const keys = service.readiness.find((check) => check.name === 'identity:keys');
    expect(await keys?.check()).toBe(true);
  });
});
