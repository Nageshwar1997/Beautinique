import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { parseKeyring, totpCode, totpStep } from '@beautinique/backend-crypto';
import { createMongoClient } from '@beautinique/backend-mongo';
import { CLIENT_IP_HEADER, type FacadeResolver } from '@beautinique/backend-server-kit';
import { auditFacade, type SecurityEventInput } from '@beautinique/service-audit/facade';
import { systemClock } from '@beautinique/shared-clock';
import { SESSION_COOKIES } from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { CREDENTIALS } from '../src/credentials.ts';
import { GRANTS, type GrantRecord } from '../src/grant-records.ts';
import { MASTER_ROLE } from '../src/grants.ts';
import type { LeakResult } from '../src/leak-check.ts';
import {
  SIGN_IN_FAILURES,
  SIGN_IN_LOCKS,
  type FailureRecord,
  type LockRecord,
} from '../src/lockout.ts';
import { UNIFORM_MIN_MS } from '../src/pace.ts';
import {
  createIdentityService,
  SIGN_IN_EVENT_WAIT_MS,
  type IdentityService,
} from '../src/service.ts';
import { SESSIONS, type SessionRecord } from '../src/sessions.ts';
import { DEFAULT_LOCK_RULES } from '../src/settings.ts';
import { integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';

const runs = await integrationRuns('sign-in-events.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 9).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
const HOME = '203.0.113.30';
const EMAIL = 'known@example.com';
const UNKNOWN = 'unknown@example.com';
// Phrases the fake leak check lets through, never real ones.
const PHRASE = 'amber kettle orchard sky';
const WRONG = 'silver lantern meadow tide';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

// The real clock and the real waits: how long an answer takes is what the last tests are about.
describe.skipIf(!runs)('the security events of a staff sign-in (SR-077, SR-100, SR-019)', () => {
  const dbName = `bq_test_sign_in_events_${randomUUID().slice(0, 8)}`;
  const events: SecurityEventInput[] = [];
  const alerts: unknown[] = [];
  const emails: unknown[] = [];
  /** How audit answers: it writes, refuses at once, or never answers; notify is silent with it. */
  let audit: 'writes' | 'fails' | 'silent' = 'writes';
  let leak: LeakResult = 'clean';
  let accountId = '';
  let personId = '';
  let admin: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;

  const db = () => admin.db(dbName);
  const nothing = () => Promise.resolve(null);
  const clients: Record<string, unknown> = {
    audit: {
      recordSecurity: (input: unknown) => {
        if (audit === 'fails') return Promise.reject(new Error('audit does not answer'));
        if (audit === 'silent') return new Promise(() => undefined);
        // As audit itself takes it: a field of any other name is refused.
        events.push(auditFacade.methods.recordSecurity.input.parse(input));
        return Promise.resolve(null);
      },
    },
    notify: {
      sendCode: nothing,
      sendSecurity: (input: unknown) => {
        emails.push(input);
        return audit === 'silent' ? new Promise(() => undefined) : nothing();
      },
      raiseAlert: (input: unknown) => {
        alerts.push(input);
        return audit === 'silent' ? new Promise(() => undefined) : nothing();
      },
      forgetPush: nothing,
    },
  };
  const facades = ((facade: { service: string }) =>
    clients[facade.service]) as unknown as FacadeResolver;

  async function post(path: string, body: unknown, device?: string) {
    const began = performance.now();
    const answer = await fetch(`${base}/api/v1/identity${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': CHROME,
        [CLIENT_IP_HEADER]: HOME,
        'x-request-id': 'test-tried',
        ...(device === undefined ? {} : { cookie: `${SESSION_COOKIES.device}=${device}` }),
      },
      body: JSON.stringify(body),
    });
    const text = await answer.text();
    const cookie = answer.headers
      .getSetCookie()
      .find((line) => line.startsWith(`${SESSION_COOKIES.device}=`));
    return {
      status: answer.status,
      text,
      json: JSON.parse(text) as Record<string, unknown>,
      ms: performance.now() - began,
      device: cookie?.split(';')[0]?.split('=')[1] ?? device,
    };
  }
  const password = (email: string, phrase: string) =>
    post('/sign-in', { email, password: phrase, app: 'master' });
  const code = (first: { json: Record<string, unknown>; device: string | undefined }, at: number) =>
    post(
      '/sign-in/authenticator',
      {
        challengeId: first.json['challengeId'],
        app: 'master',
        code: totpCode(SECRET, totpStep(Date.now()) + at),
      },
      first.device,
    );
  const lock = () =>
    db()
      .collection<LockRecord>(SIGN_IN_LOCKS)
      .insertOne({
        _id: `${accountId}:*`,
        accountId,
        network: null,
        until: new Date(Date.now() + 60_000),
      });
  const kinds = () => events.map((event) => [event.kind, event.accountId]);

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-tried', maxPoolSize: 3 });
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
      leakCheck: { name: 'fake', check: () => Promise.resolve(leak) },
      clock: systemClock,
      logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
      actorOf: () => undefined,
      facades,
      delivery: {
        subscribers: TEST_SUBSCRIBERS,
        deliver: () => Promise.resolve('delivered'),
      },
      instance: `test-${randomUUID().slice(0, 8)}`,
    });
    await service.start();
    const context = { actor: null, requestId: 'test', ip: null, browser: null };
    for (const emailNorm of [EMAIL, UNKNOWN]) {
      await service.allowlist.add({ emailNorm, kind: 'exact', note: null }, context);
    }
    const account = await service.accounts.create({
      family: 'staff',
      emailNorm: EMAIL,
      personId: new ObjectId(),
    });
    accountId = account._id.toHexString();
    personId = account.personId.toHexString();
    await service.credentials.set(accountId, PHRASE);
    // Its role in the app: without one, the right code opens nothing there (D-545).
    await db()
      .collection<GrantRecord>(GRANTS)
      .insertOne({
        _id: new ObjectId(),
        accountId,
        role: MASTER_ROLE,
        scope: { type: 'global' },
        validFrom: new Date(0),
        validUntil: new Date('2100-01-01T00:00:00.000Z'),
        grantedBy: null,
        createdAt: new Date(0),
      });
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

  beforeEach(async () => {
    audit = 'writes';
    leak = 'clean';
    events.length = 0;
    alerts.length = 0;
    emails.length = 0;
    await db().collection(SIGN_IN_LOCKS).deleteMany({});
    await db().collection(SIGN_IN_FAILURES).deleteMany({});
    // A step of its own for each test: a code of the test before counts for nothing.
    await service.authenticators.enroll({ accountId, secret: SECRET, step: 0 });
  });

  test('each try is one event, with an account or without; the email is in none', async () => {
    const wrong = await password(EMAIL, WRONG);
    const none = await password(UNKNOWN, WRONG);
    expect([wrong.status, none.status]).toEqual([401, 401]);
    expect(none.text).toBe(wrong.text);
    const first = await password(EMAIL, PHRASE);
    expect(first.status).toBe(200);
    // A code of five minutes ahead is no code of now.
    expect((await code(first, 10)).status).toBe(400);
    expect((await code(first, 0)).status).toBe(200);

    const session = await db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ accountId, endedAt: null });
    const person = { accountId, personId, sessionId: null };
    expect(events).toEqual(
      [
        { kind: 'identity.signIn.failed', ...person },
        { kind: 'identity.signIn.failed', accountId: null, personId: null, sessionId: null },
        { kind: 'identity.signIn.codeFailed', ...person },
        {
          kind: 'identity.signIn.succeeded',
          ...person,
          sessionId: session?._id.toHexString(),
        },
      ].map((event) => ({
        ...event,
        app: 'master',
        ip: HOME,
        browser: CHROME,
        requestId: 'test-tried',
        at: expect.any(String) as unknown,
      })),
    );
    expect(JSON.stringify(events)).not.toContain('@');
  });

  test('D-545: the right password and code of an account with no role in the app are a failed sign-in, and count toward no lock', async () => {
    const roles = db().collection<GrantRecord>(GRANTS);
    await roles.updateOne({ accountId }, { $set: { role: 'admin' } });
    try {
      const first = await password(EMAIL, PHRASE);
      expect(first.status).toBe(200);
      const refused = await code(first, 0);
      expect(refused.status).toBe(403);
      expect(refused.json).toMatchObject({
        error: {
          code: 'IDENTITY_NO_ROLE_HERE',
          message: 'This account has no role in this app.',
        },
      });
      expect(kinds()).toEqual([['identity.signIn.failed', accountId]]);
      expect(await db().collection(SIGN_IN_FAILURES).countDocuments({ accountId })).toBe(0);
    } finally {
      await roles.updateOne({ accountId }, { $set: { role: MASTER_ROLE } });
    }
  });

  test('a lock refuses each step as a failed sign-in, and so does a leaked password', async () => {
    const first = await password(EMAIL, PHRASE);
    await lock();
    expect((await password(EMAIL, PHRASE)).status).toBe(401);
    expect((await code(first, 0)).status).toBe(401);
    expect(kinds()).toEqual([
      ['identity.signIn.failed', accountId],
      ['identity.signIn.failed', accountId],
    ]);

    events.length = 0;
    await db().collection(SIGN_IN_LOCKS).deleteMany({});
    await db()
      .collection<{ _id: string }>(CREDENTIALS)
      .updateOne({ _id: accountId }, { $set: { leakCheckPending: true } });
    leak = 'leaked';
    expect((await password(EMAIL, PHRASE)).status).toBe(403);
    expect(kinds()).toEqual([['identity.signIn.failed', accountId]]);
    leak = 'clean';
    // The password's step alone, when it is right, is no sign-in yet.
    expect((await password(EMAIL, PHRASE)).status).toBe(200);
    expect(kinds()).toHaveLength(1);
  });

  test.each([
    { how: 'fails', least: UNIFORM_MIN_MS },
    { how: 'silent', least: SIGN_IN_EVENT_WAIT_MS },
  ] as const)(
    'SR-019: when audit $how, a sign-in still answers, and as late for an unknown email as for a known one',
    async ({ how, least }) => {
      audit = how;
      const known = await password(EMAIL, WRONG);
      const unknown = await password(UNKNOWN, WRONG);
      expect([known.status, unknown.status]).toEqual([401, 401]);
      expect(unknown.text).toBe(known.text);
      // A timer may end a little early.
      expect(Math.min(known.ms, unknown.ms)).toBeGreaterThanOrEqual(least - 10);
      expect(Math.abs(known.ms - unknown.ms)).toBeLessThan(500);

      const signedIn = await code(await password(EMAIL, PHRASE), 0);
      expect(signedIn.status).toBe(200);
      expect(signedIn.ms).toBeLessThan(SIGN_IN_EVENT_WAIT_MS + 1_000);
    },
  );

  test('a sign-in by a recovery code answers too when audit and notify are silent', async () => {
    const [recoveryCode] = (await service.authenticators.renewRecoveryCodes(accountId)) ?? [];
    const first = await password(EMAIL, PHRASE);
    audit = 'silent';
    const signedIn = await post(
      '/sign-in/authenticator',
      { challengeId: first.json['challengeId'], app: 'master', recoveryCode },
      first.device,
    );
    expect(signedIn.status).toBe(200);
    // One wait for the code's email and one for the try's own event.
    expect(signedIn.ms).toBeLessThan(2 * SIGN_IN_EVENT_WAIT_MS + 1_000);
    expect(emails).toEqual([expect.objectContaining({ kind: 'recoveryCodeUsed', accountId })]);
  });

  test('the wrong password that places a lock answers too when audit and notify are silent', async () => {
    const failures = db().collection<FailureRecord>(SIGN_IN_FAILURES);
    await password(EMAIL, WRONG);
    const one = await failures.findOne({ accountId });
    if (one === null) throw new Error('the wrong password was not counted');
    const others = Array.from({ length: DEFAULT_LOCK_RULES.networkFailures - 2 }, () => ({
      ...one,
      _id: new ObjectId(),
    }));
    await failures.insertMany(others);

    audit = 'silent';
    const last = await password(EMAIL, WRONG);
    expect(last.status).toBe(401);
    // One wait for the lock's news and one for the try's own event.
    expect(last.ms).toBeLessThan(2 * SIGN_IN_EVENT_WAIT_MS + 1_000);
    expect(await db().collection(SIGN_IN_LOCKS).countDocuments({ accountId })).toBe(1);
    // The alert does not wait for the audit that never answers.
    expect(alerts).toEqual([expect.objectContaining({ kind: 'identity.signIn.locked' })]);
  });
});
