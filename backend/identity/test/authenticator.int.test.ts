import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';

import { createBlindIndex, parseKeyring, totpCode, totpStep } from '@beautinique/backend-crypto';
import { createOutbox, OUTBOX_COLLECTION, type Outbox } from '@beautinique/backend-events';
import { createMongoClient, withTransaction } from '@beautinique/backend-mongo';
import { CLIENT_IP_HEADER, type FacadeResolver, type Grant } from '@beautinique/backend-server-kit';
import { entryOfEvent } from '@beautinique/service-audit';
import { notifyFacade } from '@beautinique/service-notify/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  CONTRACT_ROUTES,
  identityAuditActions,
  permissionsByApp,
  RECOVERY_CODE_COUNT,
  SESSION_COOKIES,
  type App,
} from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { ACCOUNTS, createAccounts } from '../src/accounts.ts';
import { ALLOWLIST, createAllowlist } from '../src/allowlist.ts';
import { appendAudit } from '../src/audit-trail.ts';
import { createAuthenticatorFlows } from '../src/authenticator-flows.ts';
import { AUTHENTICATORS, type AuthenticatorRecord } from '../src/authenticators.ts';
import { identityCollections } from '../src/collections.ts';
import { createEndAll } from '../src/end-all.ts';
import { GRANTS, ROLES, SUB_ROLE_GRANTS, type GrantRecord } from '../src/grant-records.ts';
import { MASTER_PERMISSIONS, MASTER_ROLE, ownGrantsOf } from '../src/grants.ts';
import { createKnownBrowsers } from '../src/known-browsers.ts';
import { SIGN_IN_FAILURES, SIGN_IN_LOCKS, type LockRecord } from '../src/lockout.ts';
import { runMaster, runMasterOn, type MasterCommand } from '../src/master.ts';
import { createMyDevices } from '../src/my-devices.ts';
import { createPasswordReset } from '../src/reset.ts';
import {
  createIdentityService,
  IDENTITY_SUBSCRIPTIONS,
  type IdentityService,
} from '../src/service.ts';
import {
  SESSION_LIFETIMES,
  SESSIONS,
  SIGN_IN_TICKETS,
  STEP_UP_MS,
  type SessionRecord,
} from '../src/sessions.ts';
import { issueSetupToken, SETUP_TOKENS, type SetupTokenRecord } from '../src/setup.ts';
import { createSignIn } from '../src/sign-in.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { memoryValkey } from './utils/memory-valkey.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';

const runs = await integrationRuns('authenticator.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 9).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
const START = new Date('2026-12-04T06:00:00.000Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
const HOME = '203.0.113.30';
// Phrases the fake leak check lets through, never real ones.
const PHRASE = 'amber kettle orchard sky';
const NEW_PHRASE = 'silver lantern meadow tide';

interface Calls {
  codes: { to: string; code: string }[];
  emails: { accountId: string; app: string; kind: string; browser: string }[];
  alerts: { kind: string; key?: string; details?: Record<string, unknown> }[];
  /** Notify does not answer: every email and alert fails. */
  notifyDown: boolean;
  /** What the service logged as an error. */
  errors: Readonly<Record<string, unknown>>[];
}

function fakeFacades(calls: Calls): FacadeResolver {
  const clients: Record<string, unknown> = {
    notify: {
      sendCode: (input: Calls['codes'][number]) => {
        calls.codes.push(input);
        return Promise.resolve(null);
      },
      sendSecurity: (input: Calls['emails'][number]) => {
        if (calls.notifyDown) return Promise.reject(new Error('notify does not answer'));
        calls.emails.push(input);
        return Promise.resolve(null);
      },
      forgetPush: () => Promise.resolve(null),
      raiseAlert: (input: Calls['alerts'][number]) => {
        if (calls.notifyDown) return Promise.reject(new Error('notify does not answer'));
        calls.alerts.push(input);
        return Promise.resolve(null);
      },
    },
    audit: { recordSecurity: () => Promise.resolve(null) },
    logistics: { placesOf: () => Promise.resolve([]) },
  };
  return ((facade: { service: string }) => clients[facade.service]) as unknown as FacadeResolver;
}

/** A role that opens the Master app, with a permission that no route asks for. */
const onlyTheApp = (): Grant[] => [
  {
    role: MASTER_ROLE,
    permission: 'identity.test.none',
    scope: { type: 'global' },
    validFrom: 0,
    validUntil: Number.MAX_SAFE_INTEGER,
  },
];

/** A point where one step waits, until it is let go, while another runs. */
function gate() {
  const reached = Promise.withResolvers<undefined>();
  const open = Promise.withResolvers<undefined>();
  return {
    reached: reached.promise,
    open: () => {
      open.resolve(undefined);
    },
    pass: () => {
      reached.resolve(undefined);
      return open.promise;
    },
  };
}

interface Answer {
  status: number;
  json: Record<string, unknown> | undefined;
  cookies: Map<string, string>;
}

interface Ask {
  body?: unknown;
  cookies?: Record<string, string>;
  ip?: string;
}

describe.skipIf(!runs)('the authenticator, its setup, its steps and Master’s reset (D-491)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_authenticator_${randomUUID().slice(0, 8)}`;
  const calls: Calls = { codes: [], emails: [], alerts: [], notifyDown: false, errors: [] };
  let admin: MongoClient;
  /** The service's own client: a transaction of its parts is a session of it. */
  let own: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;

  const db = () => admin.db(dbName);
  const master = (command: MasterCommand) =>
    runMasterOn(admin, db(), command, { clock, owner: 'master-test' });
  const tokenOf = (lines: readonly string[]) =>
    (lines.find((line) => line.startsWith('Setup code')) ?? '').split(': ')[1] ?? '';
  const codeNow = (secret: string) => totpCode(secret, totpStep(clock.now().getTime()));
  // The next 30 seconds: a code of a step that has not worked yet.
  const nextStep = () => {
    clock.advance(30 * SECOND);
  };
  // What a sign-in needs for an account with no authenticator (D-554 rule 7): none here is one.
  const forNoAuthenticator = () => ({
    storeStaff: service.storeStaff,
    browsers: createKnownBrowsers(db(), clock),
    codes: service.codes,
    limiter: { hit: () => Promise.resolve() },
    notify: { sendCode: () => Promise.resolve(null) },
    outbox: createOutbox({ service: 'identity', subscriptions: IDENTITY_SUBSCRIPTIONS, clock }),
  });
  const outboxActions = async () =>
    (
      await db()
        .collection<{ payload: string }>(OUTBOX_COLLECTION)
        .find({})
        .sort({ _id: 1 })
        .toArray()
    ).map((event) => (JSON.parse(event.payload) as { data: { action: string } }).data.action);
  // D-510: audit takes every audited event identity has written, its own actor check included; a
  // setup or a reset by its codes has no session, and names the account only on itself.
  const auditTakesEvery = async () => {
    const events = await db().collection<{ payload: string }>(OUTBOX_COLLECTION).find({}).toArray();
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      const recorded = identityAuditActions.event.schema.parse(JSON.parse(event.payload));
      expect(() => entryOfEvent(recorded, clock.now())).not.toThrow();
    }
  };
  const codeOf = (answer: Answer) =>
    (answer.json?.['error'] as { code?: string } | undefined)?.code;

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
    if (ask.body !== undefined) headers['content-type'] = 'application/json';
    const answer = await fetch(`${base}/api/v1/identity${path}`, {
      method,
      headers,
      ...(ask.body === undefined ? {} : { body: JSON.stringify(ask.body) }),
    });
    const text = await answer.text();
    const cookies = new Map(
      answer.headers.getSetCookie().map((line) => {
        const pair = line.split(';')[0] ?? '';
        const at = pair.indexOf('=');
        return [pair.slice(0, at), pair.slice(at + 1)] as const;
      }),
    );
    return {
      status: answer.status,
      json: text === '' ? undefined : (JSON.parse(text) as Record<string, unknown>),
      cookies,
    };
  }

  /** A setup token's two steps: the secret, then the password and the first code. */
  async function setUp(token: string, password = PHRASE, app: App = 'master') {
    const started = await call('POST', '/setup/authenticator', { body: { token, app } });
    expect(started.status).toBe(200);
    const secret = started.json?.['secret'] as string;
    const finished = await call('POST', '/setup/finish', {
      body: { token, password, code: codeNow(secret), app },
    });
    expect(finished.status).toBe(200);
    nextStep();
    return { secret, recoveryCodes: finished.json?.['recoveryCodes'] as string[], started };
  }

  /** The first step of a sign-in: a ticket, and the device cookie it is bound to. */
  async function ticket(email: string, password = PHRASE) {
    const answer = await call('POST', '/sign-in', {
      body: { email, password, app: 'master' },
    });
    expect(answer.status).toBe(200);
    return {
      challengeId: answer.json?.['challengeId'] as string,
      device: answer.cookies.get(SESSION_COOKIES.device) as string,
    };
  }

  /** Both steps of a sign-in with the authenticator's code: the session's cookies. */
  async function signIn(email: string, secret: string, password = PHRASE) {
    const first = await ticket(email, password);
    const second = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', code: codeNow(secret) },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(second.status).toBe(200);
    nextStep();
    return {
      answer: second,
      cookies: {
        [SESSION_COOKIES.access]: second.cookies.get(SESSION_COOKIES.access) as string,
        [SESSION_COOKIES.device]: first.device,
      },
    };
  }

  const ownerEmail = 'owner+master@example.com';
  const owner = { accountId: '', secret: '', recoveryCodes: [] as string[] };

  const serviceOptions = (): Parameters<typeof createIdentityService>[0] => ({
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
    leakCheck: { name: 'fake', check: () => Promise.resolve('clean') },
    clock,
    // With the session cache, as the gateway runs it: an ended session is not taken from it.
    cacheClient: memoryValkey(clock).client,
    logger: {
      error: (fields) => {
        calls.errors.push(fields);
      },
      warn: () => undefined,
      info: () => undefined,
    },
    // The gateway's check, as it will be: the access cookie's session, with its grants.
    actorOf: async (request) => {
      const token = new RegExp(`${SESSION_COOKIES.access}=([^;]+)`).exec(
        request.get('cookie') ?? '',
      )?.[1];
      if (token === undefined) return undefined;
      const checked = await service.sessions.authenticate({
        token,
        app: 'master',
        background: false,
      });
      return 'actor' in checked ? checked.actor : undefined;
    },
    facades: fakeFacades(calls),
    // An account of these tests with no role of its own signs in to the Master app all the same, and
    // may do nothing there: what a role opens is staff.int.test.ts's (D-545).
    grants: async (accountId, family) => {
      const held = [...ownGrantsOf(family), ...(await service.grants.of(accountId))];
      return held.length === 0 ? onlyTheApp() : held;
    },
    delivery: {
      subscribers: TEST_SUBSCRIBERS,
      deliver: () => Promise.resolve('delivered'),
    },
    sleep: () => Promise.resolve(),
    instance: `test-${randomUUID().slice(0, 8)}`,
  });

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-authenticator', maxPoolSize: 3 });
    const options = serviceOptions();
    own = options.client;
    service = createIdentityService(options);
    await service.start();
    await holdTtls(admin.db(dbName));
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

  test('the release writes the Master role from the code, and the new collections', async () => {
    const role = await db()
      .collection(ROLES)
      .findOne({ _id: MASTER_ROLE as never });
    expect(role).toMatchObject({ permissions: [...MASTER_PERMISSIONS], system: true });
    expect(MASTER_PERMISSIONS).toContain('identity.authenticator.reset');
    expect(MASTER_PERMISSIONS).toContain('identity.authenticator.use');
    const names = (await db().listCollections().toArray()).map(({ name }) => name);
    for (const name of [AUTHENTICATORS, SETUP_TOKENS, ROLES, GRANTS, 'timers']) {
      expect(names).toContain(name);
    }
  });

  test('D-488: the first Master, from the laptop’s setup to its authenticator', async () => {
    // Before a Master: renew and reset have nothing to act on, and a wrong email is refused.
    await expect(master({ kind: 'renew' })).rejects.toThrow(
      'No Master role is in force: run setup.',
    );
    await expect(master({ kind: 'reset' })).rejects.toThrow(
      'No Master role is in force: run setup.',
    );
    await expect(master({ kind: 'setup', email: 'not an email' })).rejects.toThrow(/email/i);
    expect(await db().collection(GRANTS).countDocuments()).toBe(0);

    const lines = await master({ kind: 'setup', email: 'Owner+Master@Example.com' });
    const token = tokenOf(lines);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lines[0]).toMatch(/^Master: owner\+master@example\.com, its role until /);

    const entry = await db().collection(ALLOWLIST).findOne({ emailNorm: 'owner@example.com' });
    expect(entry).toMatchObject({ kind: 'aliases', addedBy: null });
    const grant = await db().collection<GrantRecord>(GRANTS).findOne({ role: MASTER_ROLE });
    owner.accountId = grant?.accountId ?? '';
    expect(grant?.validUntil.getTime()).toBe(START.getTime() + 365 * DAY);
    const stored = await db().collection<SetupTokenRecord>(SETUP_TOKENS).findOne({});
    expect(stored).toMatchObject({ accountId: owner.accountId, purpose: 'masterSetup' });
    expect(stored?._id).not.toBe(token);

    await expect(master({ kind: 'setup', email: 'other@example.com' })).rejects.toThrow(
      /A Master role is in force/,
    );

    const { secret, recoveryCodes, started } = await setUp(token);
    expect(started.json).toMatchObject({ email: ownerEmail });
    expect(started.json?.['otpauthUri']).toMatch(/^otpauth:\/\/totp\/Beautinique:owner%2Bmaster/);
    expect(recoveryCodes).toHaveLength(RECOVERY_CODE_COUNT);
    for (const code of recoveryCodes) expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
    Object.assign(owner, { secret, recoveryCodes });

    const record = await db()
      .collection<AuthenticatorRecord>(AUTHENTICATORS)
      .findOne({ _id: owner.accountId });
    expect(record?.secret).toMatch(/^v1\./);
    expect(record?.secret).not.toContain(secret);
    expect(record?.recoveryCodes.every(({ hash }) => hash.startsWith('c1.'))).toBe(true);
    expect(calls.emails.at(-1)).toMatchObject({ kind: 'authenticatorAdded', app: 'master' });
    expect(await outboxActions()).toEqual(
      expect.arrayContaining(['identity.master.setUp', 'identity.authenticator.enrolled']),
    );
    await auditTakesEvery();

    // The token works once.
    const again = await call('POST', '/setup/authenticator', { body: { token, app: 'master' } });
    expect(again.status).toBe(400);
    expect(codeOf(again)).toBe('IDENTITY_SETUP_INVALID');
  });

  test('a setup token takes 5 wrong first codes, then stops; a wrong token is the same 400', async () => {
    const account = await service.accounts.create({
      family: 'staff',
      emailNorm: 'tara@example.com',
      personId: new ObjectId(),
    });
    const lines = await master({ kind: 'renew' });
    expect(lines[0]).toMatch(/now ends/);
    const issued = await service.flows.reset(account._id.toHexString(), {
      actor: null,
      requestId: 'test-reset',
      ip: null,
      browser: null,
    });
    const started = await call('POST', '/setup/authenticator', {
      body: { token: issued.token, app: 'master' },
    });
    const secret = started.json?.['secret'] as string;
    const wrong = codeNow(secret) === '000000' ? '111111' : '000000';
    for (let tries = 0; tries < 5; tries += 1) {
      const answer = await call('POST', '/setup/finish', {
        body: { token: issued.token, password: PHRASE, code: wrong, app: 'admin' },
      });
      expect(codeOf(answer)).toBe('IDENTITY_CODE_WRONG');
    }
    const right = await call('POST', '/setup/finish', {
      body: { token: issued.token, password: PHRASE, code: codeNow(secret), app: 'admin' },
    });
    expect(codeOf(right)).toBe('IDENTITY_SETUP_INVALID');
    const unknown = await call('POST', '/setup/authenticator', {
      body: { token: 'A'.repeat(43), app: 'master' },
    });
    expect(unknown.status).toBe(400);
    expect(codeOf(unknown)).toBe('IDENTITY_SETUP_INVALID');
  });

  test('the sign-in’s second step: the code opens the session, once per step', async () => {
    const first = await ticket(ownerEmail);
    const code = codeNow(owner.secret);
    const opened = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', code },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(opened.status).toBe(200);
    expect(opened.json).toEqual({ recoveryCodesLeft: RECOVERY_CODE_COUNT });
    expect(opened.cookies.get(SESSION_COOKIES.access)).toBeTruthy();
    const session = await db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ accountId: owner.accountId, endedAt: null });
    // The browser in a few words, for "My devices" (D-535).
    expect(session).toMatchObject({
      authenticator: true,
      stepUpUntil: null,
      browser: 'Chrome on Windows',
    });

    // The same code again, on a new ticket: a code works once (SR-011).
    const second = await ticket(ownerEmail);
    const replay = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: second.challengeId, app: 'master', code },
      cookies: { [SESSION_COOKIES.device]: second.device },
    });
    expect(replay.status).toBe(400);
    expect(codeOf(replay)).toBe('IDENTITY_CODE_WRONG');

    // A ticket is good on its own device only, and once.
    nextStep();
    const elsewhere = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: second.challengeId, app: 'master', code: codeNow(owner.secret) },
    });
    expect(codeOf(elsewhere)).toBe('IDENTITY_CHALLENGE_EXPIRED');
    const taken = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', code: codeNow(owner.secret) },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(codeOf(taken)).toBe('IDENTITY_CHALLENGE_EXPIRED');
  });

  test('a recovery code works once, in any case, and the account is told', async () => {
    const first = await ticket(ownerEmail);
    const typed = (owner.recoveryCodes[0] as string).toLowerCase().replace('-', ' ');
    const opened = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', recoveryCode: typed },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(opened.status).toBe(200);
    expect(opened.json).toEqual({ recoveryCodesLeft: RECOVERY_CODE_COUNT - 1 });
    expect(calls.emails.at(-1)).toMatchObject({
      accountId: owner.accountId,
      kind: 'recoveryCodeUsed',
    });

    const second = await ticket(ownerEmail);
    const again = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: second.challengeId, app: 'master', recoveryCode: typed },
      cookies: { [SESSION_COOKIES.device]: second.device },
    });
    expect(codeOf(again)).toBe('IDENTITY_CODE_WRONG');

    for (const body of [
      { challengeId: second.challengeId, app: 'master' },
      {
        challengeId: second.challengeId,
        app: 'master',
        code: codeNow(owner.secret),
        recoveryCode: owner.recoveryCodes[1],
      },
    ]) {
      const answer = await call('POST', '/sign-in/authenticator', {
        body,
        cookies: { [SESSION_COOKIES.device]: second.device },
      });
      expect(answer.status).toBe(400);
      expect(codeOf(answer)).toBe('VALIDATION_FAILED');
    }
  });

  test('a ticket takes 5 wrong codes, even of 8 sent at once, and each counts toward the lock (D-182)', async () => {
    clock.advance(20 * MINUTE);
    const first = await ticket(ownerEmail);
    const wrong = codeNow(owner.secret) === '000000' ? '111111' : '000000';
    const failures = () =>
      db().collection(SIGN_IN_FAILURES).countDocuments({ accountId: owner.accountId });
    const before = await failures();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () =>
        call('POST', '/sign-in/authenticator', {
          body: { challengeId: first.challengeId, app: 'master', code: wrong },
          cookies: { [SESSION_COOKIES.device]: first.device },
        }),
      ),
    );
    const codes = answers.map(codeOf);
    expect(codes.filter((code) => code === 'IDENTITY_CODE_WRONG')).toHaveLength(5);
    expect(codes.filter((code) => code === 'IDENTITY_CHALLENGE_EXPIRED')).toHaveLength(3);
    expect((await failures()) - before).toBe(5);
    const right = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', code: codeNow(owner.secret) },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(codeOf(right)).toBe('IDENTITY_CHALLENGE_EXPIRED');

    // The ticket's last try still opens the session when its code is right.
    clock.advance(20 * MINUTE);
    const second = await ticket(ownerEmail);
    const step = (code: string) =>
      call('POST', '/sign-in/authenticator', {
        body: { challengeId: second.challengeId, app: 'master', code },
        cookies: { [SESSION_COOKIES.device]: second.device },
      });
    const wrongNow = codeNow(owner.secret) === '000000' ? '111111' : '000000';
    for (let tries = 0; tries < 4; tries += 1) {
      expect(codeOf(await step(wrongNow))).toBe('IDENTITY_CODE_WRONG');
    }
    expect((await step(codeNow(owner.secret))).status).toBe(200);
    nextStep();
    clock.advance(20 * MINUTE);
  });

  test('the step-up: 5 minutes of a fresh code; Master’s reset asks for it', async () => {
    const { cookies } = await signIn(ownerEmail, owner.secret);
    const other = await service.accounts.create({
      family: 'staff',
      emailNorm: 'ravi@example.com',
      personId: new ObjectId(),
    });
    const path = `/accounts/${other._id.toHexString()}/authenticator/reset`;
    const before = await call('POST', path, { cookies });
    expect(before.status).toBe(403);
    expect(codeOf(before)).toBe('STEP_UP_REQUIRED');

    const wrong = codeNow(owner.secret) === '000000' ? '111111' : '000000';
    const refused = await call('POST', '/step-up', { body: { code: wrong }, cookies });
    expect(codeOf(refused)).toBe('IDENTITY_CODE_WRONG');
    const stepped = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepped.status).toBe(200);
    expect(stepped.json).toEqual({
      stepUpUntil: new Date(clock.now().getTime() + STEP_UP_MS).toISOString(),
      recoveryCodesLeft: RECOVERY_CODE_COUNT - 1,
    });
    nextStep();

    // Master never resets its own authenticator here (D-200).
    const own = await call('POST', `/accounts/${owner.accountId}/authenticator/reset`, { cookies });
    expect(own.status).toBe(403);
    const nobody = await call(
      'POST',
      `/accounts/${new ObjectId().toHexString()}/authenticator/reset`,
      {
        cookies,
      },
    );
    expect(nobody.status).toBe(404);

    clock.advance(STEP_UP_MS);
    const late = await call('POST', path, { cookies });
    expect(codeOf(late)).toBe('STEP_UP_REQUIRED');
  });

  test('D-498: the session route gives the account, its permissions in the app, its step-up and its ends', async () => {
    const { cookies } = await signIn(ownerEmail, owner.secret);
    // The session opened one step (30 s) ago, and no act since has been written.
    const opened = clock.now().getTime() - 30 * SECOND;
    const staff = SESSION_LIFETIMES.staff;
    const first = await call('GET', '/me', { cookies });
    expect(first.status).toBe(200);
    // Master holds every permission there is: the session gives those the Master app's routes ask for.
    const ofMaster = (permissionsByApp(CONTRACT_ROUTES).get('master') ?? []).map(
      (permission) => permission.name,
    );
    expect(first.json).toEqual({
      accountId: owner.accountId,
      email: ownerEmail,
      app: 'master',
      permissions: ofMaster,
      stepUpUntil: null,
      idleExpiresAt: new Date(opened + staff.idleMs).toISOString(),
      endsAt: new Date(opened + staff.maxMs).toISOString(),
    });
    expect(ofMaster).toContain('identity.session.read');
    expect(ofMaster).toContain('identity.allowlist.change');

    // A fresh code shows; an act of the user a while later moves the end with no act.
    const stepped = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepped.status).toBe(200);
    nextStep();
    clock.advance(2 * MINUTE);
    const later = await call('GET', '/me', { cookies });
    expect(later.json?.['stepUpUntil']).toBe(stepped.json?.['stepUpUntil']);
    expect(later.json?.['idleExpiresAt']).toBe(
      new Date(clock.now().getTime() + staff.idleMs).toISOString(),
    );
    expect(later.json?.['endsAt']).toBe(first.json?.['endsAt']);

    // No session, or one that has ended: a 401, and the app signs in again.
    expect((await call('GET', '/me')).status).toBe(401);
    const [newest] = await db()
      .collection<SessionRecord>(SESSIONS)
      .find({ accountId: owner.accountId, endedAt: null })
      .sort({ createdAt: -1 })
      .toArray();
    await service.sessions.end(newest?._id.toHexString() as string, 'signOut');
    expect((await call('GET', '/me', { cookies })).status).toBe(401);
  });

  test('D-182: while the sign-in lock is on, the step-up and new recovery codes take no code', async () => {
    const { cookies } = await signIn(ownerEmail, owner.secret);
    const locks = db().collection<LockRecord>(SIGN_IN_LOCKS);
    const lockId = `${owner.accountId}:*`;
    await locks.insertOne({
      _id: lockId,
      accountId: owner.accountId,
      network: null,
      until: new Date(clock.now().getTime() + 15 * MINUTE),
    });
    const failures = () =>
      db().collection(SIGN_IN_FAILURES).countDocuments({ accountId: owner.accountId });
    const before = await failures();

    const stepUp = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(codeOf(stepUp)).toBe('IDENTITY_CODE_WRONG');
    const renew = await call('POST', '/authenticator/recovery-codes', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(codeOf(renew)).toBe('IDENTITY_CODE_WRONG');
    const recovery = await call('POST', '/step-up', {
      body: { recoveryCode: owner.recoveryCodes[1] },
      cookies,
    });
    expect(codeOf(recovery)).toBe('IDENTITY_CODE_WRONG');
    expect(await failures()).toBe(before);

    // No code was checked, so the same code and recovery code still work once the lock is gone.
    await locks.deleteOne({ _id: lockId });
    const stepped = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepped.status).toBe(200);
    expect(stepped.json?.['recoveryCodesLeft']).toBe(RECOVERY_CODE_COUNT - 1);
    nextStep();
  });

  test('D-182: a lock placed while a code is checked holds for that code, in every step', async () => {
    clock.advance(20 * MINUTE);
    await signIn(ownerEmail, owner.secret);
    const locks = db().collection<LockRecord>(SIGN_IN_LOCKS);
    const open = await db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ accountId: owner.accountId, endedAt: null }, { sort: { createdAt: -1 } });
    const sessionId = open?._id.toHexString() as string;
    const context = { actor: null, requestId: 'test-lock', ip: HOME, browser: null };
    const step = { accountId: owner.accountId, sessionId, app: 'master', context } as const;
    const deps = {
      client: admin,
      db: db(),
      clock,
      accounts: service.accounts,
      grants: service.grants,
      // The wrong codes sent at the same moment: they fill the lock while this one is checked.
      authenticators: {
        ...service.authenticators,
        prove: async (...asked: Parameters<typeof service.authenticators.prove>) => {
          for (let tries = 0; tries < 10; tries += 1) {
            await service.lockout.recordFailure(owner.accountId, HOME);
          }
          return service.authenticators.prove(...asked);
        },
      },
      sessions: service.sessions,
      lockout: service.lockout,
    };
    const flows = createAuthenticatorFlows({
      ...deps,
      outbox: createOutbox({ service: 'identity', subscriptions: IDENTITY_SUBSCRIPTIONS, clock }),
    });
    const tried: string[] = [];
    const signing = createSignIn({
      ...deps,
      ...forNoAuthenticator(),
      allowlist: service.allowlist,
      credentials: service.credentials,
      grants: () => Promise.resolve(onlyTheApp()),
      onTried: ({ kind }) => {
        tried.push(kind);
        return Promise.resolve();
      },
      onRecoveryCodeUsed: () => Promise.resolve(),
      sleep: () => Promise.resolve(),
    });
    const free = async () => {
      expect(await locks.countDocuments({ accountId: owner.accountId })).toBe(1);
      await locks.deleteMany({ accountId: owner.accountId });
      await db().collection(SIGN_IN_FAILURES).deleteMany({ accountId: owner.accountId });
      nextStep();
    };
    const proof = () => ({ kind: 'code', code: codeNow(owner.secret) }) as const;

    await expect(flows.stepUp(step, proof())).rejects.toMatchObject({
      code: 'IDENTITY_CODE_WRONG',
    });
    const asBefore = await db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ _id: new ObjectId(sessionId) });
    expect(asBefore?.stepUpUntil).toBeNull();
    await free();
    await expect(flows.renewRecoveryCodes(step, proof().code)).rejects.toMatchObject({
      code: 'IDENTITY_CODE_WRONG',
    });
    await free();

    const first = await ticket(ownerEmail);
    const sessions = () => db().collection(SESSIONS).countDocuments({ accountId: owner.accountId });
    const before = await sessions();
    const second = async () =>
      signing.authenticator({
        challengeId: first.challengeId,
        app: 'master',
        deviceId: await service.devices.find(first.device),
        proof: proof(),
        ip: HOME,
        userAgent: CHROME,
        requestId: 'test-second',
      });
    await expect(second()).rejects.toMatchObject({ code: 'IDENTITY_SIGN_IN_FAILED' });
    expect(await sessions()).toBe(before);
    expect(tried).toEqual(['identity.signIn.failed']);
    await free();
    clock.advance(20 * MINUTE);
  });

  test('Q-418: Master resets a staff authenticator; a setup token brings a new one', async () => {
    const ravi = await service.accounts.byEmail('ravi@example.com', 'staff');
    const raviId = ravi?._id.toHexString() as string;
    await service.allowlist.add(
      { emailNorm: 'ravi@example.com', kind: 'exact', note: null },
      { actor: null, requestId: 'test', ip: null, browser: null },
    );
    await service.credentials.set(raviId, PHRASE);
    await service.authenticators.enroll({ accountId: raviId, secret: owner.secret, step: 0 });
    const raviSession = await signIn('ravi@example.com', owner.secret);
    expect(raviSession.answer.status).toBe(200);

    const { cookies } = await signIn(ownerEmail, owner.secret);
    await call('POST', '/step-up', { body: { code: codeNow(owner.secret) }, cookies });
    nextStep();
    const reset = await call('POST', `/accounts/${raviId}/authenticator/reset`, { cookies });
    expect(reset.status).toBe(200);
    const setupToken = reset.json?.['setupToken'] as string;
    expect(reset.json?.['expiresAt']).toBe(
      new Date(clock.now().getTime() + 72 * 60 * MINUTE).toISOString(),
    );

    expect(await service.authenticators.has(raviId)).toBe(false);
    expect(
      await db()
        .collection<SessionRecord>(SESSIONS)
        .countDocuments({ accountId: raviId, endedAt: null }),
    ).toBe(0);
    expect(
      await db()
        .collection<SessionRecord>(SESSIONS)
        .countDocuments({ accountId: raviId, endReason: 'authenticatorReset' }),
    ).toBeGreaterThan(0);
    expect(calls.emails.at(-1)).toMatchObject({ accountId: raviId, kind: 'authenticatorReset' });
    expect(calls.alerts.at(-1)).toMatchObject({
      kind: 'identity.authenticator.reset',
      key: raviId,
      // No role, no app of their own: Master is the one named then, as in the email.
      details: { app: 'master' },
    });
    expect(await outboxActions()).toContain('identity.authenticator.reset');

    const { secret } = await setUp(setupToken, NEW_PHRASE, 'admin');
    expect(secret).not.toBe(owner.secret);
    const back = await signIn('ravi@example.com', secret, NEW_PHRASE);
    expect(back.answer.json).toEqual({ recoveryCodesLeft: RECOVERY_CODE_COUNT });
  });

  test('new recovery codes, with a code of the account’s own; the old stop working', async () => {
    const other = await signIn(ownerEmail, owner.secret);
    const { cookies } = await signIn(ownerEmail, owner.secret);
    const waiting = await ticket(ownerEmail);
    // A route that asks nothing of the session itself: its status is the check's, cache and all.
    const listed = async (session: { cookies: Record<string, string> }) =>
      (await call('GET', '/sessions', { cookies: session.cookies })).status;
    expect([await listed(other), await listed({ cookies })]).toEqual([200, 200]);
    const ended = () =>
      db()
        .collection<SessionRecord>(SESSIONS)
        .find({ accountId: owner.accountId, endReason: 'recoveryCodes' })
        .toArray();

    // A wrong code changes nothing.
    const wrong = await call('POST', '/authenticator/recovery-codes', {
      body: { code: codeNow(owner.secret) === '000000' ? '111111' : '000000' },
      cookies,
    });
    expect(codeOf(wrong)).toBe('IDENTITY_CODE_WRONG');
    expect(await ended()).toEqual([]);
    expect(await listed(other)).toBe(200);

    calls.alerts.length = 0;
    const renewed = await call('POST', '/authenticator/recovery-codes', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(renewed.status).toBe(200);
    const fresh = renewed.json?.['recoveryCodes'] as string[];
    expect(fresh).toHaveLength(RECOVERY_CODE_COUNT);
    expect(fresh).not.toContain(owner.recoveryCodes[1]);
    expect(calls.emails.at(-1)).toMatchObject({ kind: 'recoveryCodesRenewed' });
    expect(await outboxActions()).toContain('identity.recoveryCodes.renewed');
    // SR-022: the account's other sessions end, and a sign-in under way; the one that asked stays.
    // The owner is told.
    expect([await listed(other), await listed({ cookies })]).toEqual([401, 200]);
    expect((await ended()).length).toBeGreaterThan(0);
    expect(
      await db()
        .collection<SessionRecord>(SESSIONS)
        .countDocuments({ accountId: owner.accountId, endedAt: null }),
    ).toBe(1);
    expect(calls.alerts).toEqual([
      {
        kind: 'identity.recoveryCodes.renewed',
        service: 'identity',
        key: owner.accountId,
        details: { app: 'master' },
      },
    ]);
    nextStep();
    const late = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: waiting.challengeId, app: 'master', code: codeNow(owner.secret) },
      cookies: { [SESSION_COOKIES.device]: waiting.device },
    });
    expect(codeOf(late)).toBe('IDENTITY_CHALLENGE_EXPIRED');

    const first = await ticket(ownerEmail);
    const old = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.challengeId, app: 'master', recoveryCode: owner.recoveryCodes[1] },
      cookies: { [SESSION_COOKIES.device]: first.device },
    });
    expect(codeOf(old)).toBe('IDENTITY_CODE_WRONG');
    owner.recoveryCodes = fresh;
  });

  test('the reset’s last step: the email’s code and the authenticator; of two at once, one', async () => {
    clock.advance(20 * MINUTE);
    await signIn(ownerEmail, owner.secret);
    const asked = await call('POST', '/password-reset/code', {
      body: { email: ownerEmail, app: 'master' },
    });
    const challengeId = asked.json?.['challengeId'] as string;
    const emailCode = calls.codes.at(-1)?.code as string;
    const failures = () =>
      db().collection(SIGN_IN_FAILURES).countDocuments({ accountId: owner.accountId });
    const before = await failures();

    const wrongProof = await call('POST', '/password-reset', {
      body: {
        challengeId,
        emailCode,
        password: NEW_PHRASE,
        app: 'master',
        code: codeNow(owner.secret) === '000000' ? '111111' : '000000',
      },
    });
    expect(codeOf(wrongProof)).toBe('IDENTITY_CODE_WRONG');
    // A wrong authenticator code counts toward the sign-in lock here too (D-182).
    expect(await failures()).toBe(before + 1);

    const finish = (proof: Record<string, string>) =>
      call('POST', '/password-reset', {
        body: { challengeId, emailCode, password: NEW_PHRASE, app: 'master', ...proof },
      });
    const both = await Promise.all([
      finish({ code: codeNow(owner.secret) }),
      finish({ recoveryCode: owner.recoveryCodes[0] as string }),
    ]);
    expect(both.map(({ status }) => status).sort()).toEqual([204, 400]);
    nextStep();

    expect(
      await db()
        .collection<SessionRecord>(SESSIONS)
        .countDocuments({ accountId: owner.accountId, endedAt: null }),
    ).toBe(0);
    expect(
      await db()
        .collection<SessionRecord>(SESSIONS)
        .countDocuments({ accountId: owner.accountId, endReason: 'passwordReset' }),
    ).toBeGreaterThan(0);
    expect(calls.emails.at(-1)).toMatchObject({ kind: 'passwordReset' });
    expect(calls.alerts.at(-1)).toMatchObject({
      kind: 'identity.password.reset',
      key: owner.accountId,
      details: { app: 'master' },
    });
    expect(await outboxActions()).toContain('identity.password.reset');
    await auditTakesEvery();
    const oldPassword = await call('POST', '/sign-in', {
      body: { email: ownerEmail, password: PHRASE, app: 'master' },
    });
    expect(oldPassword.status).toBe(401);
    await signIn(ownerEmail, owner.secret, NEW_PHRASE);

    const spent = await finish({ code: codeNow(owner.secret) });
    expect(codeOf(spent)).toBe('IDENTITY_CHALLENGE_EXPIRED');
  });

  test('D-182: a finished reset, and a finished setup, lift the locks and counted failures of their account only', async () => {
    const context = { actor: null, requestId: 'test-lifts', ip: null, browser: null };
    const accountOf = async (email: string) => {
      const { _id } = await service.accounts.create({
        family: 'staff',
        emailNorm: email,
        personId: new ObjectId(),
      });
      const accountId = _id.toHexString();
      await service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, context);
      const { token } = await issueSetupToken(db(), clock, accountId, 'authenticatorReset');
      return { email, accountId, ...(await setUp(token)) };
    };
    const person = await accountOf('lifted@example.com');
    const other = await accountOf('still-locked@example.com');
    const attempt = async (email: string, password: string) =>
      (await call('POST', '/sign-in', { body: { email, password, app: 'master' } })).status;
    /** Ten wrong passwords from one network, and the lock of many networks beside it. */
    const lockOut = async ({ email, accountId }: { email: string; accountId: string }) => {
      for (let n = 0; n < 10; n += 1) expect(await attempt(email, 'not the phrase')).toBe(401);
      await db()
        .collection<LockRecord>(SIGN_IN_LOCKS)
        .insertOne({
          _id: `${accountId}:*`,
          accountId,
          network: null,
          until: new Date(clock.now().getTime() + 15 * MINUTE),
        });
    };
    const held = async ({ accountId }: { accountId: string }) => [
      await db().collection(SIGN_IN_LOCKS).countDocuments({ accountId }),
      await db().collection(SIGN_IN_FAILURES).countDocuments({ accountId }),
    ];
    await lockOut(person);
    await lockOut(other);
    expect(await attempt(person.email, PHRASE)).toBe(401);
    expect(await held(person)).toEqual([2, 10]);

    // The reset: one that does not finish lifts nothing.
    const asked = await call('POST', '/password-reset/code', {
      body: { email: person.email, app: 'master' },
    });
    const reset = async (code: string) =>
      (
        await call('POST', '/password-reset', {
          body: {
            challengeId: asked.json?.['challengeId'] as string,
            emailCode: calls.codes.at(-1)?.code as string,
            password: NEW_PHRASE,
            app: 'master',
            code,
          },
        })
      ).status;
    const right = codeNow(person.secret);
    const wrong = right === '000000' ? '111111' : '000000';
    expect(await reset(wrong)).toBe(400);
    expect(await held(person)).toEqual([2, 10]);
    expect(await reset(right)).toBe(204);
    expect(await held(person)).toEqual([0, 0]);
    nextStep();
    await signIn(person.email, person.secret, NEW_PHRASE);

    // The setup after Master's reset of the authenticator: the same.
    await lockOut(person);
    const { token } = await issueSetupToken(db(), clock, person.accountId, 'authenticatorReset');
    const started = await call('POST', '/setup/authenticator', { body: { token, app: 'master' } });
    const secret = started.json?.['secret'] as string;
    const finish = async (code: string) =>
      (
        await call('POST', '/setup/finish', {
          body: { token, password: PHRASE, code, app: 'master' },
        })
      ).status;
    const first = codeNow(secret);
    expect(await finish(first === '000000' ? '111111' : '000000')).toBe(400);
    expect(await held(person)).toEqual([2, 10]);
    expect(await finish(first)).toBe(200);
    expect(await held(person)).toEqual([0, 0]);
    nextStep();
    await signIn(person.email, secret);

    expect(await held(other)).toEqual([2, 10]);
    expect(await attempt(other.email, PHRASE)).toBe(401);
  });

  test('a sign-in between its two steps does not outlive a reset or a removal from the allowlist', async () => {
    const context = { actor: null, requestId: 'test-between', ip: null, browser: null };
    const email = 'zoya@example.com';
    const zoya = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
    });
    const accountId = zoya._id.toHexString();
    const allow = () =>
      service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, context);
    let entry = await allow();
    const { token } = await issueSetupToken(db(), clock, accountId, 'authenticatorReset');
    const { secret } = await setUp(token);
    const tickets = (of: string) =>
      db().collection(SIGN_IN_TICKETS).countDocuments({ accountId: of, usedAt: null });
    const sessions = () => db().collection(SESSIONS).countDocuments({ accountId, endedAt: null });
    const second = (first: { challengeId: string; device: string }) =>
      call('POST', '/sign-in/authenticator', {
        body: { challengeId: first.challengeId, app: 'master', code: codeNow(secret) },
        cookies: { [SESSION_COOKIES.device]: first.device },
      });

    // The password is reset between the steps: the old one's ticket goes, and only that account's.
    const owners = await ticket(ownerEmail, NEW_PHRASE);
    const old = await ticket(email);
    const asked = await call('POST', '/password-reset/code', { body: { email, app: 'master' } });
    const reset = await call('POST', '/password-reset', {
      body: {
        challengeId: asked.json?.['challengeId'] as string,
        emailCode: calls.codes.at(-1)?.code as string,
        password: NEW_PHRASE,
        app: 'master',
        code: codeNow(secret),
      },
    });
    expect(reset.status).toBe(204);
    nextStep();
    expect(await tickets(accountId)).toBe(0);
    expect(await tickets(owner.accountId)).toBeGreaterThan(0);
    expect(codeOf(await second(old))).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect(await sessions()).toBe(0);

    // The email is taken off, as Master does it.
    const { cookies } = await signIn(ownerEmail, owner.secret, NEW_PHRASE);
    const stepUp = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepUp.status).toBe(200);
    nextStep();
    const taken = await ticket(email, NEW_PHRASE);
    const off = await call('DELETE', `/allowlist/${entry._id.toHexString()}`, { cookies });
    expect(off.status).toBe(204);
    expect(await tickets(accountId)).toBe(0);
    expect(codeOf(await second(taken))).toBe('IDENTITY_CHALLENGE_EXPIRED');

    // An entry that is gone with the ticket still there: the second step reads the list itself.
    entry = await allow();
    const between = await ticket(email, NEW_PHRASE);
    await db().collection(ALLOWLIST).deleteOne({ _id: entry._id });
    expect(await tickets(accountId)).toBe(1);
    const refused = await second(between);
    expect(codeOf(refused)).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect(refused.cookies.size).toBe(0);
    // Spent by that try: a good code opens no session with it, whatever the list says later.
    expect(await tickets(accountId)).toBe(0);
    expect(await sessions()).toBe(0);
    nextStep();

    // The other sign-in under way is as it was, and an email that is back signs in.
    const others = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: owners.challengeId, app: 'master', code: codeNow(owner.secret) },
      cookies: { [SESSION_COOKIES.device]: owners.device },
    });
    expect(others.status).toBe(200);
    await allow();
    await signIn(email, secret, NEW_PHRASE);
    expect(await sessions()).toBe(1);
  });

  test('SR-018: a removal that cannot end the sessions removes nothing, and can be asked again', async () => {
    const context = { actor: null, requestId: 'test-whole', ip: null, browser: null };
    const email = 'yusuf@example.com';
    const yusuf = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
    });
    const accountId = yusuf._id.toHexString();
    const entry = await service.allowlist.add(
      { emailNorm: email, kind: 'exact', note: null },
      context,
    );
    const { token } = await issueSetupToken(db(), clock, accountId, 'authenticatorReset');
    const { secret } = await setUp(token);
    const { cookies: theirs } = await signIn(email, secret);
    const under = await ticket(email);
    const { cookies } = await signIn(ownerEmail, owner.secret, NEW_PHRASE);
    const stepUp = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepUp.status).toBe(200);
    nextStep();
    const remove = () => call('DELETE', `/allowlist/${entry._id.toHexString()}`, { cookies });
    // Their next request, with the session cache as the gateway has it.
    const asked = () =>
      service.sessions.authenticate({
        token: theirs[SESSION_COOKIES.access],
        app: 'master',
        background: false,
      });
    const now = async () => ({
      entry: await db().collection(ALLOWLIST).countDocuments({ _id: entry._id }),
      tickets: await db().collection(SIGN_IN_TICKETS).countDocuments({ accountId, usedAt: null }),
      sessions: await db().collection(SESSIONS).countDocuments({ accountId, endedAt: null }),
      told: (await outboxActions()).filter((action) => action === 'identity.allowlist.removed')
        .length,
    });
    const before = await now();
    expect(before).toMatchObject({ entry: 1, tickets: 1, sessions: 1 });

    // The database takes no end of a session by a removal for a while.
    const [found] = await db().listCollections({ name: SESSIONS }, { nameOnly: false }).toArray();
    const validator = (found as { options?: { validator?: object } }).options?.validator ?? {};
    await db().command({
      collMod: SESSIONS,
      validator: { $and: [validator, { endReason: { $ne: 'allowlist' } }] },
    });
    const failed = await remove().finally(() => db().command({ collMod: SESSIONS, validator }));
    expect(failed.status).toBe(500);
    expect(await now()).toEqual(before);
    expect(await asked()).toHaveProperty('actor');

    // Asked again: the entry, the session and the sign-in under way go, and the next request knows.
    expect((await remove()).status).toBe(204);
    expect(await now()).toEqual({ entry: 0, tickets: 0, sessions: 0, told: before.told + 1 });
    expect(await asked()).toEqual({ problem: 'ended' });
    const second = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: under.challengeId, app: 'master', code: codeNow(secret) },
      cookies: { [SESSION_COOKIES.device]: under.device },
    });
    expect(codeOf(second)).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect((await remove()).status).toBe(404);
  });

  test('SR-018: of two entries taken off at once, the sessions end with the last that let them in', async () => {
    const context = { actor: null, requestId: 'test-two', ip: null, browser: null };
    const email = 'tara+qa@example.net';
    const tara = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
    });
    const accountId = tara._id.toHexString();
    const live = () => db().collection(SESSIONS).countDocuments({ accountId, endedAt: null });
    for (let round = 0; round < 10; round += 1) {
      const both = [
        await service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, context),
        await service.allowlist.add(
          { emailNorm: 'tara@example.net', kind: 'aliases', note: null },
          context,
        ),
      ].map((entry) => entry._id.toHexString());
      const device = await service.devices.ensure(undefined, 'master');
      await service.sessions.open({
        owner: { accountId, personId: tara.personId.toHexString(), family: 'staff' },
        app: 'master',
        deviceId: device.deviceId,
        browser: 'Chrome on Windows',
        network: HOME,
        authenticator: true,
      });
      expect(await live()).toBe(1);
      const out = await Promise.all(both.map((id) => service.allowlist.remove(id, context)));
      expect(out.flat(), String(round)).toEqual([accountId]);
      expect(await live(), String(round)).toBe(0);
    }
  });

  describe('a second step and a change that ends the sessions, at the same moment', () => {
    const context = { actor: null, requestId: 'test-moment', ip: null, browser: null };
    const email = 'wafa@example.com';
    const wafa = { accountId: '', personId: '', secret: '' };
    let entryId = '';
    let asking = '';

    const open = async () => {
      const { deviceId } = await service.devices.ensure(undefined, 'master');
      const { sessionId } = await service.sessions.open({
        owner: { accountId: wafa.accountId, personId: wafa.personId, family: 'staff' },
        app: 'master',
        deviceId,
        browser: 'Chrome on Windows',
        network: HOME,
        authenticator: true,
      });
      return sessionId;
    };
    const live = async () =>
      (
        await db()
          .collection<SessionRecord>(SESSIONS)
          .find({ accountId: wafa.accountId, endedAt: null })
          .toArray()
      ).map((session) => session._id.toHexString());
    const waits = (step: Promise<unknown>) =>
      Promise.race([
        step.then(
          () => 'done',
          () => 'done',
        ),
        pause(200, 'waits'),
      ]);

    /** The last step of a password reset, with its codes right. */
    const resetPassword = async (outbox: Outbox) => {
      const { challengeId, code } = await service.codes.issue({
        purpose: 'passwordReset',
        accountId: wafa.accountId,
      });
      await createPasswordReset({
        client: own,
        db: own.db(dbName),
        clock,
        allowlist: service.allowlist,
        accounts: service.accounts,
        codes: service.codes,
        blind: createBlindIndex({ service: 'identity', keys: KEYS }),
        limiter: { hit: () => Promise.resolve() },
        credentials: service.credentials,
        authenticators: {
          ...service.authenticators,
          prove: () => Promise.resolve({ ok: true, recoveryCodesLeft: RECOVERY_CODE_COUNT }),
        },
        storeStaff: service.storeStaff,
        browsers: createKnownBrowsers(own.db(dbName), clock),
        lockout: service.lockout,
        sessions: service.sessions,
        outbox,
        notify: fakeFacades(calls)(notifyFacade),
        sleep: () => Promise.resolve(),
        logger: { error: () => undefined, warn: () => undefined, info: () => undefined },
      }).finish({
        challengeId,
        emailCode: code,
        password: NEW_PHRASE,
        app: 'master',
        proof: { kind: 'code', code: codeNow(wafa.secret) },
        ip: HOME,
        userAgent: CHROME,
        requestId: context.requestId,
      });
    };

    const changes = [
      {
        reason: 'authenticatorReset',
        run: (outbox: Outbox) =>
          createAuthenticatorFlows({
            client: admin,
            db: db(),
            clock,
            accounts: service.accounts,
            grants: service.grants,
            authenticators: service.authenticators,
            sessions: service.sessions,
            lockout: service.lockout,
            outbox,
          }).reset(wafa.accountId, context),
      },
      {
        reason: 'allowlist',
        run: (outbox: Outbox) =>
          createAllowlist({
            client: admin,
            db: db(),
            clock,
            accounts: createAccounts(db(), clock),
            outbox,
          }).remove(entryId, context),
      },
      {
        reason: 'endAll',
        run: (outbox: Outbox) =>
          createEndAll({
            client: admin,
            db: db(),
            clock,
            sessions: service.sessions,
            outbox,
          }).endAllBut(new ObjectId().toHexString(), context),
      },
      {
        reason: 'otherDevice',
        run: (outbox: Outbox) =>
          createMyDevices({
            client: admin,
            db: db(),
            clock,
            sessions: service.sessions,
            outbox,
          }).endOthers({ accountId: wafa.accountId, sessionId: asking }, context),
      },
      { reason: 'passwordReset', run: (outbox: Outbox) => resetPassword(outbox) },
    ];
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: IDENTITY_SUBSCRIPTIONS,
      clock,
    });

    /** The sign-in's steps, with a part of them changed. */
    const signInWith = (parts: Partial<Parameters<typeof createSignIn>[0]>) =>
      createSignIn({
        client: own,
        db: own.db(dbName),
        clock,
        ...forNoAuthenticator(),
        accounts: service.accounts,
        allowlist: service.allowlist,
        credentials: service.credentials,
        lockout: service.lockout,
        authenticators: service.authenticators,
        sessions: service.sessions,
        grants: () => Promise.resolve(onlyTheApp()),
        onTried: () => Promise.resolve(),
        onRecoveryCodeUsed: () => Promise.resolve(),
        sleep: () => Promise.resolve(),
        ...parts,
      });
    /** The second step of a ticket, of a new sign-in when not given, with a part of it changed. */
    const secondStep = async (
      parts: Partial<Parameters<typeof createSignIn>[0]>,
      given?: { challengeId: string; device: string },
    ) => {
      const first = given ?? (await ticket(email));
      const deviceId = await service.devices.find(first.device);
      return signInWith(parts).authenticator({
        challengeId: first.challengeId,
        app: 'master',
        deviceId,
        proof: { kind: 'code', code: codeNow(wafa.secret) },
        ip: HOME,
        userAgent: CHROME,
        requestId: context.requestId,
      });
    };

    beforeAll(async () => {
      const account = await service.accounts.create({
        family: 'staff',
        emailNorm: email,
        personId: new ObjectId(),
      });
      wafa.accountId = account._id.toHexString();
      wafa.personId = account.personId.toHexString();
      const { token } = await issueSetupToken(db(), clock, wafa.accountId, 'authenticatorReset');
      wafa.secret = (await setUp(token)).secret;
    });

    // On the allowlist, with its password and authenticator, the session that asks and one more.
    beforeEach(async () => {
      await service.credentials.set(wafa.accountId, PHRASE);
      if (!(await service.allowlist.isAllowed(email))) {
        const entry = { emailNorm: email, kind: 'exact', note: null } as const;
        entryId = (await service.allowlist.add(entry, context))._id.toHexString();
      }
      if (!(await service.authenticators.has(wafa.accountId))) {
        await service.authenticators.enroll({
          accountId: wafa.accountId,
          secret: wafa.secret,
          step: 0,
        });
      }
      nextStep();
      asking = await open();
      await open();
    });

    test('a sign-in ends the older session of its browser; one that does not commit opens none', async () => {
      const first = await ticket(email);
      const second = (challengeId: string) =>
        call('POST', '/sign-in/authenticator', {
          body: { challengeId, app: 'master', code: codeNow(wafa.secret) },
          cookies: { [SESSION_COOKIES.device]: first.device },
        });
      const before = await live();
      expect((await second(first.challengeId)).status).toBe(200);
      const [older] = (await live()).filter((id) => !before.includes(id));
      nextStep();
      const again = await call('POST', '/sign-in', {
        body: { email, password: PHRASE, app: 'master' },
        cookies: { [SESSION_COOKIES.device]: first.device },
      });
      expect((await second(again.json?.['challengeId'] as string)).status).toBe(200);
      const after = await live();
      expect(after).toHaveLength(before.length + 1);
      expect(after).not.toContain(older);
      expect(
        await db()
          .collection<SessionRecord>(SESSIONS)
          .findOne({ _id: new ObjectId(older) }),
      ).toMatchObject({ endReason: 'replaced' });

      const stopped = withTransaction(
        own,
        async (session) => {
          await service.sessions.openWithin(session, {
            owner: { accountId: wafa.accountId, personId: wafa.personId, family: 'staff' },
            app: 'master',
            deviceId: new ObjectId().toHexString(),
            browser: 'Chrome on Windows',
            network: HOME,
            authenticator: true,
          });
          throw new Error('stopped');
        },
        { clock },
      );
      await expect(stopped).rejects.toThrow('stopped');
      expect(await live()).toEqual(after);
    });

    test.each(changes)(
      'SR-016, SR-018: the step came first: the change waits, and ends its session too ($reason)',
      async ({ reason, run }) => {
        const before = await live();
        const held = gate();
        // Its ticket is spent, and its session is not written yet.
        const step = secondStep({
          allowlist: {
            ...service.allowlist,
            isAllowed: async (...asked) => {
              const allowed = await service.allowlist.isAllowed(...asked);
              await held.pass();
              return allowed;
            },
          },
        });
        // A step that fails before the gate says why, and is not waited for.
        await Promise.race([held.reached, step]);
        const change = run(outbox);
        const state = await waits(change);
        held.open();
        const { tokens } = await step;
        await change;
        expect(state).toBe('waits');
        expect(before).not.toContain(tokens.sessionId);
        expect(await live()).toEqual(reason === 'otherDevice' ? [asking] : []);
        expect(
          await db()
            .collection<SessionRecord>(SESSIONS)
            .findOne({ _id: new ObjectId(tokens.sessionId) }),
        ).toMatchObject({ endReason: reason });
        expect(
          await service.sessions.authenticate({
            token: tokens.access.token,
            app: 'master',
            background: false,
          }),
        ).toEqual({ problem: 'ended' });
      },
    );

    test.each(changes)(
      'SR-016, SR-018: the change came first: the step waits, and its ticket is gone ($reason)',
      async ({ reason, run }) => {
        const proved = gate();
        const written = gate();
        // Its code is right, and its ticket is not spent yet.
        const step = secondStep({
          authenticators: {
            ...service.authenticators,
            prove: async (...asked) => {
              const answer = await service.authenticators.prove(...asked);
              await proved.pass();
              return answer;
            },
          },
        });
        await Promise.race([proved.reached, step]);
        // The change has written everything, and has not committed.
        const append = async (...asked: Parameters<Outbox['append']>) => {
          await outbox.append(...asked);
          await written.pass();
        };
        const change = run({ ...outbox, append: append as Outbox['append'] });
        await Promise.race([written.reached, change]);
        proved.open();
        const state = await waits(step);
        written.open();
        await change;
        await expect(step).rejects.toMatchObject({ code: 'IDENTITY_CHALLENGE_EXPIRED' });
        expect(state).toBe('waits');
        expect(await live()).toEqual(reason === 'otherDevice' ? [asking] : []);
        expect(
          await db().collection(SIGN_IN_TICKETS).countDocuments({ accountId: wafa.accountId }),
        ).toBe(0);
      },
    );

    test('SR-016: a password checked before a reset and its ticket written after it open no session', async () => {
      const checked = gate();
      const { deviceId, cookie } = await service.devices.ensure(undefined, 'master');
      const first = signInWith({
        credentials: {
          ...service.credentials,
          check: async (...asked) => {
            const answer = await service.credentials.check(...asked);
            await checked.pass();
            return answer;
          },
        },
      }).password({
        email,
        password: PHRASE,
        app: 'master',
        device: () => Promise.resolve(deviceId),
        ip: HOME,
        userAgent: CHROME,
        requestId: context.requestId,
      });
      await Promise.race([checked.reached, first]);
      await resetPassword(outbox);
      checked.open();
      const { challengeId } = await first;
      await expect(secondStep({}, { challengeId, device: cookie })).rejects.toMatchObject({
        code: 'IDENTITY_CHALLENGE_EXPIRED',
      });
      expect(await live()).toEqual([]);
      // The new password signs in, as always.
      nextStep();
      const again = await ticket(email, NEW_PHRASE);
      await secondStep({}, again);
      expect(await live()).toHaveLength(1);
    });

    test('D-182: a reset that does not commit lifts no lock', async () => {
      const locks = db().collection<LockRecord>(SIGN_IN_LOCKS);
      const accountId = wafa.accountId;
      const until = new Date(clock.now().getTime() + MINUTE);
      await locks.insertOne({ _id: `${accountId}:*`, accountId, network: null, until });
      const append = () => Promise.reject(new Error('stopped'));
      await expect(resetPassword({ ...outbox, append })).rejects.toThrow('stopped');
      expect(await locks.countDocuments({ accountId })).toBe(1);
      await resetPassword(outbox);
      expect(await locks.countDocuments({ accountId })).toBe(0);
    });

    test('a ticket of the version before, which does not say when its password was set, still works', async () => {
      const first = await ticket(email);
      const { modifiedCount } = await db()
        .collection(SIGN_IN_TICKETS)
        .updateOne(
          { accountId: wafa.accountId, passwordChangedAt: { $type: 'date' } },
          { $unset: { passwordChangedAt: '' } },
        );
      expect(modifiedCount).toBe(1);
      const before = await live();
      await secondStep({}, first);
      expect(await live()).toHaveLength(before.length + 1);
    });

    test('SR-016: a sign-in begun while a reset has not committed waits for it, and opens no session', async () => {
      const written = gate();
      const append = async (...asked: Parameters<Outbox['append']>) => {
        await outbox.append(...asked);
        await written.pass();
      };
      const reset = resetPassword({ ...outbox, append: append as Outbox['append'] });
      await Promise.race([written.reached, reset]);
      // The old password is still the account's for everyone but the reset.
      const step = secondStep({});
      const state = await waits(step);
      written.open();
      await reset;
      await expect(step).rejects.toMatchObject({ code: 'IDENTITY_CHALLENGE_EXPIRED' });
      expect(state).toBe('waits');
      expect(await live()).toEqual([]);
    });
  });

  test('the Master grant: its alert 30 days before the end, renew, and the break-glass reset', async () => {
    const ending = () => calls.alerts.filter(({ kind }) => kind === 'identity.master.ending');
    await service.tick();
    expect(ending()).toEqual([]);

    // The grant ends in 35 days; the service sleeps 6 days, and one wake raises one alert.
    const found = await db().collection<GrantRecord>(GRANTS).findOne({ role: MASTER_ROLE });
    const grant = found as GrantRecord;
    const endsAt = new Date(clock.now().getTime() + 35 * DAY);
    await db()
      .collection<GrantRecord>(GRANTS)
      .updateOne({ _id: grant._id }, { $set: { validUntil: endsAt } });
    clock.advance(6 * DAY);
    // Notify does not answer: the job fails, and is not done for the day until its alert goes.
    calls.notifyDown = true;
    await service.tick();
    calls.notifyDown = false;
    expect(ending()).toEqual([]);
    clock.advance(10 * MINUTE);
    await service.tick();
    expect(ending()).toEqual([
      {
        kind: 'identity.master.ending',
        service: 'identity',
        key: grant._id.toHexString(),
        details: { validUntil: endsAt.toISOString() },
      },
    ]);
    // The same day again: nothing more.
    await service.tick();
    expect(ending()).toHaveLength(1);

    await master({ kind: 'renew' });
    const renewed = await db().collection<GrantRecord>(GRANTS).findOne({ _id: grant._id });
    expect(renewed?.validUntil.getTime()).toBe(endsAt.getTime() + 365 * DAY);
    clock.advance(DAY);
    await service.tick();
    expect(ending()).toHaveLength(1);
    expect(await outboxActions()).toContain('identity.master.renewed');

    const lines = await master({ kind: 'reset' });
    expect(tokenOf(lines)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await service.authenticators.has(owner.accountId)).toBe(false);
    expect(await outboxActions()).toContain('identity.master.reset');
    const { secret } = await setUp(tokenOf(lines), PHRASE);
    await signIn(ownerEmail, secret);
  });

  test('the guards: a step that lost its race, or whose account closed in between, changes nothing', async () => {
    const laptop = { actor: null, requestId: 'test-guards', ip: null, browser: null };
    // A setup code is 43 characters of base64url: anything else is the same 400 as a spent one.
    const shape = await call('POST', '/setup/authenticator', {
      body: { token: 'not a token', app: 'master' },
    });
    expect(codeOf(shape)).toBe('IDENTITY_SETUP_INVALID');

    const uma = await service.accounts.create({
      family: 'staff',
      emailNorm: 'uma@example.com',
      personId: new ObjectId(),
    });
    const umaId = uma._id.toHexString();
    await service.allowlist.add(
      { emailNorm: 'uma@example.com', kind: 'exact', note: null },
      laptop,
    );
    const { token } = await issueSetupToken(db(), clock, umaId, 'authenticatorReset');
    const finish = (code: string) =>
      call('POST', '/setup/finish', { body: { token, password: PHRASE, code, app: 'admin' } });
    // A finish before its start has no secret to check the code with.
    expect(codeOf(await finish('000000'))).toBe('IDENTITY_SETUP_INVALID');
    const started = await call('POST', '/setup/authenticator', { body: { token, app: 'master' } });
    const secret = started.json?.['secret'] as string;
    // Two finishes at once: one spends the token, the other writes nothing.
    const finished = await Promise.all([finish(codeNow(secret)), finish(codeNow(secret))]);
    expect(finished.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(finished.map(codeOf)).toContain('IDENTITY_SETUP_INVALID');
    const codes = finished.find(({ status }) => status === 200)?.json?.[
      'recoveryCodes'
    ] as string[];
    const stored = await db()
      .collection<AuthenticatorRecord>(AUTHENTICATORS)
      .findOne({ _id: umaId });
    expect(stored?.recoveryCodes).toHaveLength(RECOVERY_CODE_COUNT);
    nextStep();

    // One ticket, a code and a recovery code at once: both are right, one takes the ticket.
    const first = await ticket('uma@example.com');
    const second = (proof: Record<string, string>) =>
      call('POST', '/sign-in/authenticator', {
        body: { challengeId: first.challengeId, app: 'master', ...proof },
        cookies: { [SESSION_COOKIES.device]: first.device },
      });
    const pair = await Promise.all([
      second({ code: codeNow(secret) }),
      second({ recoveryCode: codes[0] as string }),
    ]);
    expect(pair.map(({ status }) => status).sort()).toEqual([200, 400]);
    expect(pair.map(codeOf)).toContain('IDENTITY_CHALLENGE_EXPIRED');
    nextStep();

    // The account closed between the two steps: the second is the sign-in's one 401.
    const accounts = db().collection(ACCOUNTS);
    const closeAccount = (status: 'active' | 'disabled') =>
      accounts.updateOne({ _id: uma._id }, { $set: { status } });
    const closed = await ticket('uma@example.com');
    await closeAccount('disabled');
    const refused = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: closed.challengeId, app: 'master', code: codeNow(secret) },
      cookies: { [SESSION_COOKIES.device]: closed.device },
    });
    expect(refused.status).toBe(401);
    expect(codeOf(refused)).toBe('IDENTITY_SIGN_IN_FAILED');
    await closeAccount('active');

    // The reset's last step: a wrong email code, then an account closed after its code.
    const asked = await call('POST', '/password-reset/code', {
      body: { email: 'uma@example.com', app: 'admin' },
    });
    const challengeId = asked.json?.['challengeId'] as string;
    const emailCode = calls.codes.at(-1)?.code as string;
    const reset = (code: string) =>
      call('POST', '/password-reset', {
        body: {
          challengeId,
          emailCode: code,
          password: NEW_PHRASE,
          app: 'admin',
          code: codeNow(secret),
        },
      });
    expect(codeOf(await reset(emailCode === '000000' ? '111111' : '000000'))).toBe(
      'IDENTITY_CODE_WRONG',
    );
    await closeAccount('disabled');
    expect(codeOf(await reset(emailCode))).toBe('IDENTITY_CHALLENGE_EXPIRED');
    await closeAccount('active');

    // A step-up with a recovery code tells the account; one not of a code's shape is wrong. (The
    // route wants a role's permission, which uma has none of: the flows are called as it would.)
    await signIn('uma@example.com', secret);
    const open = await db()
      .collection<SessionRecord>(SESSIONS)
      .findOne({ accountId: umaId, endedAt: null }, { sort: { createdAt: -1 } });
    const step = {
      accountId: umaId,
      sessionId: open?._id.toHexString() as string,
      app: 'master',
      context: laptop,
    } as const;
    const until = await service.flows.stepUp(step, {
      kind: 'recoveryCode',
      code: (codes[1] as string).toLowerCase(),
    });
    expect(until.recoveryCodesLeft).toBe(RECOVERY_CODE_COUNT - 2);
    expect(calls.emails.at(-1)).toMatchObject({ accountId: umaId, kind: 'recoveryCodeUsed' });
    await expect(
      service.flows.stepUp(step, { kind: 'recoveryCode', code: '!!!!!' }),
    ).rejects.toMatchObject({ code: 'IDENTITY_CODE_WRONG' });

    // A session that ended between its check and the step-up's write: no step-up.
    nextStep();
    const gone = { ...step, sessionId: new ObjectId().toHexString() };
    await expect(
      service.flows.stepUp(gone, { kind: 'code', code: codeNow(secret) }),
    ).rejects.toMatchObject({ code: 'IDENTITY_CODE_WRONG' });
    nextStep();
    await expect(
      service.flows.stepUp(
        { ...step, sessionId: 'not an id' },
        { kind: 'code', code: codeNow(secret) },
      ),
    ).rejects.toMatchObject({ code: 'IDENTITY_CODE_WRONG' });

    // An authenticator gone between the code's check and the new codes: none are written.
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: IDENTITY_SUBSCRIPTIONS,
      clock,
    });
    const racing = createAuthenticatorFlows({
      client: admin,
      db: db(),
      clock,
      accounts: service.accounts,
      grants: service.grants,
      authenticators: {
        ...service.authenticators,
        renewRecoveryCodes: () => Promise.resolve(undefined),
      },
      sessions: service.sessions,
      lockout: service.lockout,
      outbox,
    });
    nextStep();
    const events = () => db().collection(OUTBOX_COLLECTION).countDocuments();
    const eventsBefore = await events();
    await signIn('uma@example.com', secret);
    const live = () =>
      db().collection(SESSIONS).countDocuments({ accountId: umaId, endedAt: null });
    const liveBefore = await live();
    expect(liveBefore).toBeGreaterThan(1);
    await expect(racing.renewRecoveryCodes(step, codeNow(secret))).rejects.toMatchObject({
      code: 'IDENTITY_CODE_WRONG',
    });
    // Nothing changed: no session ended, and audit has no event of new codes.
    expect(await live()).toBe(liveBefore);
    expect(await events()).toBe(eventsBefore);
    const nobody = new ObjectId().toHexString();
    expect(await service.authenticators.prove(nobody, { kind: 'code', code: '000000' })).toEqual({
      ok: false,
    });
    expect(await service.authenticators.renewRecoveryCodes(nobody)).toBeUndefined();

    // The laptop's setup (its own client, as the command has) adds an email only once: one
    // already on the list is left as it is.
    const again = await withTransaction(
      admin,
      (session) =>
        createAllowlist({
          client: admin,
          db: db(),
          clock,
          accounts: service.accounts,
          outbox,
        }).addWithin(
          session,
          { emailNorm: 'uma@example.com', kind: 'aliases', note: 'again' },
          laptop,
        ),
      { clock },
    );
    expect(again).toBeUndefined();
    expect(await db().collection(ALLOWLIST).countDocuments({ emailNorm: 'uma@example.com' })).toBe(
      1,
    );
    // An action that is not on identity's audit list is never written.
    const session = admin.startSession();
    await expect(
      appendAudit(outbox, db(), session, {
        name: 'nothing.done',
        target: { type: 'account', id: umaId },
        version: 0,
        before: null,
        after: null,
        context: laptop,
      }),
    ).rejects.toThrow(new RangeError('identity.nothing.done is not an audited action.'));
    await session.endSession();
  });

  test('a reset that cannot read the account’s role changes nothing, so no setup token is lost', async () => {
    const mira = await service.accounts.create({
      family: 'staff',
      emailNorm: 'mira@example.com',
      personId: new ObjectId(),
    });
    const accountId = mira._id.toHexString();
    await service.authenticators.enroll({
      accountId,
      secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      step: 0,
    });
    const flows = createAuthenticatorFlows({
      client: admin,
      db: db(),
      clock,
      accounts: service.accounts,
      grants: { ...service.grants, ofAccounts: () => Promise.reject(new Error('no primary')) },
      authenticators: service.authenticators,
      sessions: service.sessions,
      lockout: service.lockout,
      outbox: createOutbox({ service: 'identity', subscriptions: IDENTITY_SUBSCRIPTIONS, clock }),
    });
    const context = { actor: null, requestId: 'test-reset', ip: null, browser: null };
    await expect(flows.reset(accountId, context)).rejects.toThrow('no primary');
    expect(await db().collection(SETUP_TOKENS).countDocuments({ accountId })).toBe(0);
    expect(
      await db().collection<AuthenticatorRecord>(AUTHENTICATORS).countDocuments({ _id: accountId }),
    ).toBe(1);
  });

  test('news that does not go is logged: the change stands, and its answer comes', async () => {
    const email = 'nila@example.com';
    const context = { actor: null, requestId: 'test-news', ip: null, browser: null };
    const nila = await service.accounts.create({
      family: 'staff',
      emailNorm: email,
      personId: new ObjectId(),
    });
    const accountId = nila._id.toHexString();
    await service.allowlist.add({ emailNorm: email, kind: 'exact', note: null }, context);
    const { token } = await issueSetupToken(db(), clock, accountId, 'authenticatorReset');
    const logged = () => {
      const news = calls.errors.map((fields) => fields['news']);
      for (const { error, requestId, ...rest } of calls.errors) {
        expect(error).toBe('notify does not answer');
        expect(typeof requestId).toBe('string');
        expect(Object.keys(rest)).toEqual(['news']);
      }
      calls.errors.length = 0;
      return news;
    };
    calls.errors.length = 0;
    calls.emails.length = 0;
    calls.alerts.length = 0;
    calls.notifyDown = true;
    try {
      // The setup gives its recovery codes, which are shown this once only.
      const { secret, recoveryCodes } = await setUp(token);
      expect(recoveryCodes).toHaveLength(RECOVERY_CODE_COUNT);
      expect(logged()).toEqual(['authenticatorAdded']);

      // A sign-in with a recovery code opens its session.
      const first = await ticket(email);
      const opened = await call('POST', '/sign-in/authenticator', {
        body: { challengeId: first.challengeId, app: 'master', recoveryCode: recoveryCodes[0] },
        cookies: { [SESSION_COOKIES.device]: first.device },
      });
      expect(opened.status).toBe(200);
      expect(opened.cookies.get(SESSION_COOKIES.access)).toBeTruthy();
      expect(logged()).toEqual(['recoveryCodeUsed']);

      // The step-up with a recovery code happens, and new codes are given. (nila has no role: the
      // flows are called as their routes would.)
      const open = await db()
        .collection<SessionRecord>(SESSIONS)
        .findOne({ accountId, endedAt: null });
      const sessionId = open?._id.toHexString() as string;
      const step = { accountId, sessionId, app: 'master', context } as const;
      const stepped = await service.flows.stepUp(step, {
        kind: 'recoveryCode',
        code: recoveryCodes[1] as string,
      });
      expect(stepped.recoveryCodesLeft).toBe(RECOVERY_CODE_COUNT - 2);
      expect(logged()).toEqual(['recoveryCodeUsed']);
      const fresh = await service.flows.renewRecoveryCodes(step, codeNow(secret));
      expect(fresh).toHaveLength(RECOVERY_CODE_COUNT);
      // Each piece on its own: the alert is tried though the email did not go.
      expect(logged()).toEqual(['recoveryCodesRenewed', 'identity.recoveryCodes.renewed']);
      nextStep();

      // The password reset is done, and so is Master's reset of the authenticator.
      const asked = await call('POST', '/password-reset/code', { body: { email, app: 'master' } });
      const reset = await call('POST', '/password-reset', {
        body: {
          challengeId: asked.json?.['challengeId'] as string,
          emailCode: calls.codes.at(-1)?.code as string,
          password: NEW_PHRASE,
          app: 'master',
          code: codeNow(secret),
        },
      });
      expect(reset.status).toBe(204);
      expect(logged()).toEqual(['passwordReset', 'identity.password.reset']);
      const issued = await service.flows.reset(accountId, context);
      expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(logged()).toEqual(['authenticatorReset', 'identity.authenticator.reset']);
    } finally {
      calls.notifyDown = false;
    }
    expect(calls.emails).toEqual([]);
    expect(calls.alerts).toEqual([]);
  });

  test('the command opens its own client; the readiness and the tick want a started service', async () => {
    const lines = await runMaster(
      { kind: 'renew' },
      { where: 'development', uri: MONGO_URI, dbName },
      { clock, owner: 'master-test' },
    );
    expect(lines[0]).toMatch(/^The Master role now ends /);
    for (const check of service.readiness) {
      expect(await check.check(), check.name).toBe(true);
    }
    expect(service.readiness.map(({ name }) => name)).toContain('ticker:identity');
    const idle = createIdentityService(serviceOptions());
    await expect(idle.tick()).rejects.toThrow('The identity service has not started.');
    await idle.stop();
  });

  test('an account deleted takes its authenticator, its grants and its setup tokens', async () => {
    const account = await service.accounts.byEmail('tara@example.com', 'staff');
    const id = account?._id as ObjectId;
    await service.authenticators.enroll({
      accountId: id.toHexString(),
      secret: owner.secret,
      step: 1,
    });
    await db()
      .collection(GRANTS)
      .insertOne({
        accountId: id.toHexString(),
        role: MASTER_ROLE,
        scope: { type: 'global' },
        validFrom: clock.now(),
        validUntil: new Date(clock.now().getTime() + DAY),
        grantedBy: null,
        createdAt: clock.now(),
      });
    await db()
      .collection(SUB_ROLE_GRANTS)
      .insertOne({
        accountId: id.toHexString(),
        role: `admin${id.toHexString()}`,
        scope: { type: 'subDistrict', id: '4185' },
        validFrom: clock.now(),
        validUntil: new Date(clock.now().getTime() + DAY),
        grantedBy: null,
        createdAt: clock.now(),
      });
    const left = async () => ({
      subRoleGrants: await db()
        .collection(SUB_ROLE_GRANTS)
        .countDocuments({ accountId: id.toHexString() }),
      authenticators: await db()
        .collection(AUTHENTICATORS)
        .countDocuments({ _id: id.toHexString() as never }),
      grants: await db().collection(GRANTS).countDocuments({ accountId: id.toHexString() }),
      tokens: await db().collection(SETUP_TOKENS).countDocuments({ accountId: id.toHexString() }),
    });
    expect(await left()).toEqual({ authenticators: 1, grants: 1, subRoleGrants: 1, tokens: 1 });
    const session = admin.startSession();
    try {
      await session.withTransaction(async () => {
        for (const spec of identityCollections.specs.values()) {
          if ('run' in spec.accountDelete) {
            await spec.accountDelete.run({ db: db(), session, accountId: id });
          }
        }
      });
    } finally {
      await session.endSession();
    }
    expect(await left()).toEqual({ authenticators: 0, grants: 0, subRoleGrants: 0, tokens: 0 });
    expect(await db().collection(GRANTS).countDocuments({ accountId: owner.accountId })).toBe(1);
  });
});
