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
  type PermissionDefinition,
} from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import type { AccountFamily } from '../src/accounts.ts';
import { CREDENTIALS, type CredentialRecord } from '../src/credentials.ts';
import { DEVICES } from '../src/devices.ts';
import { identityFacade } from '../src/facade.ts';
import type { LeakCheck, LeakResult } from '../src/leak-check.ts';
import { UNIFORM_MIN_MS } from '../src/pace.ts';
import { createIdentityService, type IdentityService } from '../src/service.ts';
import { REFRESH_GRACE_MS, SESSIONS, type SessionRecord } from '../src/sessions.ts';
import { SIGN_IN_TICKETS, TICKET_VALID_MS, type SignInTicketRecord } from '../src/sign-in.ts';
import { integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';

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
}

function fakeFacades(calls: Calls): FacadeResolver {
  const clients: Record<string, unknown> = {
    notify: {
      sendCode: () => Promise.resolve(null),
      sendSecurity: (input: Calls['emails'][number]) => {
        calls.emails.push(input);
        return Promise.resolve(null);
      },
      raiseAlert: () => Promise.resolve(null),
    },
    audit: {
      recordSecurity: (input: Calls['security'][number]) => {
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
  ip?: string;
  who?: 'owner';
}

describe.skipIf(!runs)('sign-in, sessions and their cookies on the real MongoDB (D-489)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_sessions_${randomUUID().slice(0, 8)}`;
  const calls: Calls = { security: [], emails: [] };
  const waits: number[] = [];
  let leak: LeakResult = 'clean';
  const leakCheck: LeakCheck = { name: 'fake', check: () => Promise.resolve(leak) };
  let admin: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;

  const owner: Actor = {
    accountId: new ObjectId().toHexString(),
    personId: new ObjectId().toHexString(),
    app: 'master',
    sessionId: 'ses-owner',
    deviceId: 'dev-owner',
    authenticator: true,
    stepUpUntil: START.getTime() + 365 * DAY,
    grants: [grant(identityPermissions.allowlistRead), grant(identityPermissions.allowlistChange)],
  };

  const db = () => admin.db(dbName);
  const sessionOf = (sessionId: string) =>
    db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ _id: new ObjectId(sessionId) });
  const laptop = { actor: null, requestId: 'laptop-1', ip: null, browser: null };

  async function call(method: string, path: string, ask: Ask = {}): Promise<Answer> {
    const headers: Record<string, string> = {
      'user-agent': CHROME,
      [CLIENT_IP_HEADER]: ask.ip ?? HOME,
    };
    if (ask.cookies !== undefined) {
      headers['cookie'] = Object.entries(ask.cookies)
        .map(([name, value]) => `${name}=${value}`)
        .join('; ');
    }
    if (ask.who !== undefined) headers['x-test-actor'] = ask.who;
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

  /** A session as the sign-in's last step (ST-4) will open it, with its device's cookie. */
  async function signedIn(family: AccountFamily = 'staff', app: 'master' | 'customer' = 'master') {
    const account = await service.accounts.create({
      family,
      emailNorm: `${randomUUID().slice(0, 8)}@example.com`,
      personId: new ObjectId(),
    });
    const device = await service.devices.ensure(undefined, app);
    const tokens = await service.sessions.open({
      owner: {
        accountId: account._id.toHexString(),
        personId: account.personId.toHexString(),
        family,
      },
      app,
      deviceId: device.deviceId,
      network: HOME,
      authenticator: family === 'staff',
    });
    return {
      account,
      tokens,
      device: device.newCookie as string,
      deviceId: device.deviceId,
      cookies: (refresh: string) => ({
        [SESSION_COOKIES.refresh]: refresh,
        [SESSION_COOKIES.device]: device.newCookie as string,
      }),
    };
  }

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
      leakCheck,
      clock,
      logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
      actorOf: (request) => (request.get('x-test-actor') === 'owner' ? owner : undefined),
      facades: fakeFacades(calls),
      delivery: { subscribers: new Set(['audit']), deliver: () => Promise.resolve('delivered') },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      instance: `test-${randomUUID().slice(0, 8)}`,
    });
    await service.start();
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
    expect(sessions['maxUntil_ttl']?.expireAfterSeconds).toBe(0);
    const devices = await indexes(DEVICES);
    expect(devices['tokenHash_unique']?.unique).toBe(true);
    expect(devices['lastSeenAt_ttl']?.expireAfterSeconds).toBe(400 * 24 * 60 * 60);
    expect((await indexes(SIGN_IN_TICKETS))['expiresAt_ttl']?.expireAfterSeconds).toBe(0);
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

    // The same browser keeps its device: the cookie it sends is seen, and no new one is set.
    const again = await call('POST', '/sign-in', {
      body: { email: 'asha@example.com', password: PHRASE, app: 'admin' },
      cookies: { [SESSION_COOKIES.device]: device?.value ?? '' },
    });
    expect(again.status).toBe(200);
    expect(again.set.size).toBe(0);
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
        `^${SESSION_COOKIES.refresh}=${tokens.sessionId}\\.[A-Za-z0-9_-]{43}; Path=/api/v1/identity/session; Max-Age=\\d+; HttpOnly; Secure; SameSite=Strict$`,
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

    // The next token turns as any: the one before it is now the last one.
    const next = await call('POST', '/session/refresh', { cookies: cookies(refreshOf(first)) });
    expect(next.status).toBe(204);
    expect(refreshOf(next)).not.toBe(refreshOf(first));
    const old = await call('POST', '/session/refresh', { cookies: cookies(tokens.refresh.token) });
    expect(old.status).toBe(401);
    expect((await sessionOf(tokens.sessionId))?.endedAt).toBeNull();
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
  });

  test('D-489 rule 3: a refresh needs the session’s own device; with none it clears the cookies', async () => {
    const { tokens } = await signedIn();
    const other = await service.devices.ensure(undefined, 'master');
    for (const device of [undefined, other.newCookie, 'not a device']) {
      const answer = await call('POST', '/session/refresh', {
        cookies: {
          [SESSION_COOKIES.refresh]: tokens.refresh.token,
          ...(device === undefined ? {} : { [SESSION_COOKIES.device]: device }),
        },
      });
      expect(answer.status).toBe(401);
      expect(answer.set.get(SESSION_COOKIES.refresh)?.line).toBe(
        `${SESSION_COOKIES.refresh}=; Path=/api/v1/identity/session; Max-Age=0; HttpOnly; Secure; SameSite=Strict`,
      );
    }
    expect((await call('POST', '/session/refresh')).status).toBe(401);
    expect((await sessionOf(tokens.sessionId))?.endedAt).toBeNull();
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

  test('the keys are ready', async () => {
    const keys = service.readiness.find((check) => check.name === 'identity:keys');
    expect(await keys?.check()).toBe(true);
  });
});
