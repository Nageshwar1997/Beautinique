import { argon2, randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { promisify } from 'node:util';

import { createBlindIndex, parseKeyring } from '@beautinique/backend-crypto';
import {
  OUTBOX_COLLECTION,
  type DeliveryRequest,
  type OutboxRecord,
} from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  AppError,
  CLIENT_IP_HEADER,
  createFacadeClient,
  inProcessTransport,
  type Actor,
  type FacadeResolver,
  type Grant,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { identityPermissions, type PermissionDefinition } from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

import { ACCOUNTS } from '../src/accounts.ts';
import { ALLOWLIST } from '../src/allowlist.ts';
import {
  CODE_ATTEMPTS,
  CODE_COUNTS,
  CODE_VALID_MINUTES,
  CODES,
  createCodeLimiter,
  type CodeRecord,
} from '../src/codes.ts';
import { createCredentials, CREDENTIALS, type CredentialRecord } from '../src/credentials.ts';
import { identityFacade } from '../src/facade.ts';
import { fakeLeakCheck, type LeakCheck } from '../src/leak-check.ts';
import { SIGN_IN_LOCKS, type Lock } from '../src/lockout.ts';
import { UNIFORM_MIN_MS } from '../src/pace.ts';
import { createIdentityService, type IdentityService } from '../src/service.ts';
import { DEFAULT_CODE_LIMITS, lockSettings } from '../src/settings.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';

const runs = await integrationRuns('service.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring('t1:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8', 'IDENTITY_BLIND_KEYS');
const START = new Date('2026-12-04T06:00:00.000Z');
const OWNER_EMAIL = 'owner+master@example.com';
const MINUTE = 60_000;

const grant = (permission: PermissionDefinition): Grant => ({
  role: 'owner',
  permission: permission.name,
  scope: { type: 'global' },
});

interface Calls {
  codes: { to: string; code: string; purpose: string; app: string; browser: string }[];
  alerts: { kind: string; key?: string }[];
  security: { kind: string; accountId: string | null; ip: string | null }[];
  delivered: DeliveryRequest[];
}

/** Notify's and audit's facades as the service calls them: what they were asked, kept. */
function fakeFacades(calls: Calls): FacadeResolver {
  const clients: Record<string, unknown> = {
    notify: {
      sendCode: (input: Calls['codes'][number]) => {
        calls.codes.push(input);
        // 'down@' stands for the provider failing.
        return input.to.startsWith('down@')
          ? Promise.reject(new Error('Brevo did not answer'))
          : Promise.resolve(null);
      },
      raiseAlert: (input: Calls['alerts'][number]) => {
        calls.alerts.push(input);
        return Promise.resolve(null);
      },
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

const memoryLogger = () => ({
  errors: [] as unknown[],
  error(fields: unknown) {
    this.errors.push(fields);
  },
  warn: () => undefined,
  info: () => undefined,
});

describe.skipIf(!runs)('the identity service on the real MongoDB (TASK 08 §3.9, D-488)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_identity_${randomUUID().slice(0, 8)}`;
  const calls: Calls = { codes: [], alerts: [], security: [], delivered: [] };
  const logger = memoryLogger();
  const waits: number[] = [];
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
    stepUpUntil: START.getTime() + 60 * MINUTE,
    grants: [grant(identityPermissions.allowlistRead), grant(identityPermissions.allowlistChange)],
  };

  const open = (leakCheck: LeakCheck = fakeLeakCheck()) =>
    createIdentityService({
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
      logger,
      actorOf: (request) => (request.get('x-test-actor') === 'owner' ? owner : undefined),
      facades: fakeFacades(calls),
      delivery: {
        subscribers: TEST_SUBSCRIBERS,
        deliver: (request) => {
          calls.delivered.push(request);
          return Promise.resolve('delivered');
        },
      },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      instance: `test-${randomUUID().slice(0, 8)}`,
    });

  const db = () => admin.db(dbName);
  const call = async (method: string, path: string, body?: unknown, who?: 'owner') => {
    const headers: Record<string, string> = {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36',
      [CLIENT_IP_HEADER]: '203.0.113.7',
    };
    if (who !== undefined) headers['x-test-actor'] = who;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const answer = await fetch(`${base}/api/v1/identity${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await answer.text();
    return {
      status: answer.status,
      retryAfter: answer.headers.get('retry-after'),
      json: text === '' ? undefined : (JSON.parse(text) as Record<string, unknown>),
    };
  };

  beforeAll(async () => {
    admin = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-identity-admin',
      maxPoolSize: 3,
    });
    service = open();
    await service.start();
    // The signed-in Master's own account: what the allowlist never locks out (D-521).
    const own = await service.accounts.create({
      family: 'staff',
      emailNorm: OWNER_EMAIL,
      personId: new ObjectId(owner.personId),
    });
    Object.assign(owner, { accountId: own._id.toHexString() });
    // A code, a failure and a lock end at the fake clock's time, already past by the wall clock: only
    // a test takes them (the start released the schema).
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

  test('the release makes the collections, with the unique (emailNorm, family) of D-304', async () => {
    const names = (await db().listCollections().toArray()).map((info) => info.name).sort();
    expect(names).toEqual(
      expect.arrayContaining([
        'accounts',
        'allowlist',
        'code_counts',
        'codes',
        'credentials',
        'outbox',
        'sign_in_failures',
        'sign_in_locks',
      ]),
    );
    const indexes = await db().collection(ACCOUNTS).indexes();
    expect(indexes.find((index) => index.name === 'emailNorm_family_unique')?.unique).toBe(true);
  });

  test('an email has one account per family; notify finds its address by id (D-304)', async () => {
    const personId = new ObjectId();
    const staff = await service.accounts.create({
      family: 'staff',
      emailNorm: 'meera@example.com',
      personId,
    });
    await service.accounts.create({ family: 'customer', emailNorm: 'meera@example.com', personId });
    await expect(
      service.accounts.create({ family: 'staff', emailNorm: 'meera@example.com', personId }),
    ).rejects.toMatchObject({ status: 409 });

    const binding = service.facades[0];
    const facade = createFacadeClient(
      identityFacade,
      inProcessTransport(binding?.facade ?? identityFacade, binding?.implementation as never),
    );
    const ctx = { actor: undefined, requestId: 'req-1' };
    expect(await facade.emailOf({ accountId: staff._id.toHexString() }, ctx)).toBe(
      'meera@example.com',
    );
    expect(await facade.emailOf({ accountId: new ObjectId().toHexString() }, ctx)).toBeNull();
    // SR-074: no such session is not live, and an id that is not one is refused.
    expect(await facade.liveSessions({ sessionIds: [new ObjectId().toHexString()] }, ctx)).toEqual(
      [],
    );
    await expect(facade.liveSessions({ sessionIds: ['x'] }, ctx)).rejects.toThrow();
  });

  test('AC-IDENTITY-13: Master adds an exact entry only, with an audit event; the list shows it', async () => {
    expect((await call('GET', '/allowlist')).status).toBe(401);
    const added = await call(
      'POST',
      '/allowlist',
      { email: ' Tester@Outlook.com ', note: 'QA' },
      'owner',
    );
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ email: 'tester@outlook.com', kind: 'exact', note: 'QA' });
    // An email already on the list says so, not "changed by someone else" (live, 2026-12-18).
    const again = await call('POST', '/allowlist', { email: 'tester@outlook.com' }, 'owner');
    expect(again.status).toBe(409);
    expect(again.json?.['error']).toMatchObject({
      code: 'IDENTITY_ALREADY_ALLOWLISTED',
      message: 'This email is on the allowlist already.',
    });
    expect((await call('POST', '/allowlist', { email: 'not-an-email' }, 'owner')).status).toBe(400);

    const list = await call('GET', '/allowlist', undefined, 'owner');
    expect((list.json?.['entries'] as { email: string }[]).map((entry) => entry.email)).toEqual([
      'tester@outlook.com',
    ]);
    expect(await service.allowlist.isAllowed('tester@outlook.com')).toBe(true);
    expect(await service.allowlist.isAllowed('tester+2@outlook.com')).toBe(false);

    const events = await db()
      .collection<{ type: string; payload: string }>(OUTBOX_COLLECTION)
      .find({ type: 'identity.audit.recorded' })
      .toArray();
    expect(events).toHaveLength(1);
    const event = JSON.parse(events[0]?.payload ?? '{}') as {
      data: { action: string; changes: unknown[]; actor: { role: string }; ip: string };
    };
    expect(event.data.action).toBe('identity.allowlist.added');
    expect(event.data.actor.role).toBe('owner');
    expect(event.data.changes).toEqual([
      { field: 'emailNorm', shown: false },
      { field: 'kind', shown: true, before: null, after: 'exact' },
      { field: 'note', shown: false },
    ]);
    // The email never leaves in the event.
    expect(events[0]?.payload).not.toContain('tester@outlook.com');
  });

  test("an aliases entry (the laptop's) lets in the + aliases; taking one off is audited, an unknown one is 404", async () => {
    const context = { actor: null, requestId: 'laptop-1', ip: null, browser: null };
    const entry = await service.allowlist.add(
      { emailNorm: 'owner@gmail.com', kind: 'aliases', note: null },
      context,
    );
    expect(await service.allowlist.isAllowed('owner+master@gmail.com')).toBe(true);
    expect(await service.allowlist.isAllowed('owner+x@googlemail.com')).toBe(false);

    const removed = await call(
      'DELETE',
      `/allowlist/${entry._id.toHexString()}`,
      undefined,
      'owner',
    );
    expect(removed.status).toBe(204);
    expect(await service.allowlist.isAllowed('owner+master@gmail.com')).toBe(false);
    expect(
      (await call('DELETE', `/allowlist/${entry._id.toHexString()}`, undefined, 'owner')).status,
    ).toBe(404);
    const actions = (
      await db()
        .collection<{ payload: string }>(OUTBOX_COLLECTION)
        .find({ type: 'identity.audit.recorded' })
        .toArray()
    ).map((event) => (JSON.parse(event.payload) as { data: { action: string } }).data.action);
    expect(actions).toEqual([
      'identity.allowlist.added',
      'identity.allowlist.added',
      'identity.allowlist.removed',
    ]);
  });

  test('D-521: the only entry that lets Master in says so, and is never removed (409)', async () => {
    const laptop = { actor: null, requestId: 'laptop-2', ip: null, browser: null };
    type Listed = { id: string; email: string; keepsYouIn: boolean };
    const listed = async () =>
      new Map(
        ((await call('GET', '/allowlist', undefined, 'owner')).json?.['entries'] as Listed[]).map(
          (entry) => [entry.email, entry],
        ),
      );
    const base = await service.allowlist.add(
      { emailNorm: 'owner@example.com', kind: 'aliases', note: null },
      laptop,
    );
    expect((await listed()).get('owner@example.com')?.keepsYouIn).toBe(true);
    expect((await listed()).get('tester@outlook.com')?.keepsYouIn).toBe(false);

    // Two entries let it in: neither keeps it in alone.
    const added = await call('POST', '/allowlist', { email: OWNER_EMAIL }, 'owner');
    expect(added.json).toMatchObject({ email: OWNER_EMAIL, keepsYouIn: false });
    expect((await listed()).get('owner@example.com')?.keepsYouIn).toBe(false);

    const removed = await call(
      'DELETE',
      `/allowlist/${base._id.toHexString()}`,
      undefined,
      'owner',
    );
    expect(removed.status).toBe(204);
    const own = (await listed()).get(OWNER_EMAIL);
    expect(own?.keepsYouIn).toBe(true);

    const refused = await call('DELETE', `/allowlist/${own?.id ?? ''}`, undefined, 'owner');
    expect(refused.status).toBe(409);
    expect(refused.json?.['error']).toMatchObject({
      code: 'IDENTITY_ALLOWLIST_SELF',
      message: 'This entry lets you in. Removing it would lock you out.',
    });
    expect(await service.allowlist.isAllowed(OWNER_EMAIL)).toBe(true);
    const actions = (
      await db()
        .collection<{ payload: string }>(OUTBOX_COLLECTION)
        .find({ type: 'identity.audit.recorded' })
        .toArray()
    ).map((event) => (JSON.parse(event.payload) as { data: { action: string } }).data.action);
    // The refused removal left no event: the transaction never committed.
    expect(actions.filter((action) => action === 'identity.allowlist.removed')).toHaveLength(2);
  });

  test('D-521: the two entries that let Master in, removed at once: one stays, with a 409', async () => {
    const laptop = { actor: null, requestId: 'laptop-6', ip: null, browser: null };
    const removals = async () =>
      (
        await db()
          .collection<{ payload: string }>(OUTBOX_COLLECTION)
          .find({ type: 'identity.audit.recorded' })
          .toArray()
      ).filter((event) => event.payload.includes('identity.allowlist.removed')).length;
    const other = await service.allowlist.add(
      { emailNorm: 'someone@example.net', kind: 'exact', note: null },
      laptop,
    );
    for (let round = 0; round < 10; round += 1) {
      const [own] = await service.allowlist.lettingIn(OWNER_EMAIL);
      const base = await service.allowlist.add(
        { emailNorm: 'owner@example.com', kind: 'aliases', note: null },
        laptop,
      );
      const before = await removals();
      const both = await Promise.all(
        [own ?? '', base._id.toHexString()].map((id) =>
          call('DELETE', `/allowlist/${id}`, undefined, 'owner'),
        ),
      );
      expect(both.map(({ status }) => status).sort(), String(round)).toEqual([204, 409]);
      expect(both.find(({ status }) => status === 409)?.json).toMatchObject({
        error: { code: 'IDENTITY_ALLOWLIST_SELF' },
      });
      expect(await removals()).toBe(before + 1);
      expect(await service.allowlist.isAllowed(OWNER_EMAIL)).toBe(true);
      // Back to Master's own entry alone, for the next round.
      const [left] = await service.allowlist.lettingIn(OWNER_EMAIL);
      if (left === base._id.toHexString()) {
        await service.allowlist.add({ emailNorm: OWNER_EMAIL, kind: 'exact', note: null }, laptop);
        await service.allowlist.remove(left, laptop);
      }
    }
    // An entry that does not let Master in goes as before, and changes no other.
    const entries = () =>
      db()
        .collection(ALLOWLIST)
        .find({}, { sort: { _id: 1 } })
        .toArray();
    const all = await entries();
    const removed = await call(
      'DELETE',
      `/allowlist/${other._id.toHexString()}`,
      undefined,
      'owner',
    );
    expect(removed.status).toBe(204);
    expect(await entries()).toEqual(all.filter((entry) => !entry._id.equals(other._id)));
  });

  test('SR-013: a password is checked, hashed and checked again; a leaked one is refused', async () => {
    const accountId = new ObjectId().toHexString();
    await expect(service.credentials.set(accountId, 'short')).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.credentials.set(accountId, 'letmein12345')).rejects.toMatchObject({
      status: 400,
    });
    await service.credentials.set(accountId, 'a long fine password');
    const stored = await db().collection<CredentialRecord>(CREDENTIALS).findOne({ _id: accountId });
    expect(stored?.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored?.leakCheckPending).toBe(false);
    expect(await service.credentials.check(accountId, 'a long fine password')).toEqual(
      stored?.changedAt,
    );
    expect(await service.credentials.check(accountId, 'a long fine passworD')).toBeUndefined();
  });

  test('SR-013: a hash of old settings is made again, and never in place of a newer password', async () => {
    const passwords = () => db().collection<CredentialRecord>(CREDENTIALS);
    const accountId = new ObjectId().toHexString();
    const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');
    const salt = randomBytes(16);
    const tag = await promisify(argon2)('argon2id', {
      message: 'a long fine password',
      nonce: salt,
      memory: 8_192,
      passes: 1,
      parallelism: 1,
      tagLength: 32,
    });
    const old: CredentialRecord = {
      _id: accountId,
      hash: `$argon2id$v=19$m=8192,t=1,p=1$${b64(salt)}$${b64(tag)}`,
      leakCheckPending: true,
      changedAt: new Date(clock.now().getTime() - MINUTE),
    };
    await passwords().insertOne(old);

    // Another password is set while this one is checked: it stays.
    const found = passwords();
    const slow = createCredentials(
      {
        collection: () => ({
          findOne: async () => {
            const stored = await found.findOne({ _id: accountId });
            await service.credentials.set(accountId, 'another fine password');
            return stored;
          },
          updateOne: found.updateOne.bind(found),
        }),
      } as unknown as Db,
      clock,
      fakeLeakCheck(),
    );
    expect(await slow.check(accountId, 'a long fine password')).toEqual(old.changedAt);
    expect(await service.credentials.check(accountId, 'another fine password')).toEqual(
      clock.now(),
    );

    // Alone: the new settings, and all else as it was, so a sign-in under way goes on.
    await passwords().replaceOne({ _id: accountId }, old);
    expect(await service.credentials.check(accountId, 'a long fine password')).toEqual(
      old.changedAt,
    );
    const stored = await passwords().findOne({ _id: accountId });
    expect(stored?.hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored).toEqual({ ...old, hash: stored?.hash });
    expect(await service.credentials.check(accountId, 'a long fine password')).toEqual(
      old.changedAt,
    );
  });

  test('SR-013: when the leak check cannot be asked, the password is taken and marked', async () => {
    const down = open({ name: 'hibp', check: () => Promise.resolve('unknown') });
    const accountId = new ObjectId().toHexString();
    await down.credentials.set(accountId, 'another fine password');
    const stored = await db().collection<CredentialRecord>(CREDENTIALS).findOne({ _id: accountId });
    expect(stored?.leakCheckPending).toBe(true);
    await down.stop();
  });

  test('SR-013: a late answer of the leak check leaves the mark of a password set since', async () => {
    const accountId = new ObjectId().toHexString();
    let check: LeakCheck['check'] = () => Promise.resolve('unknown');
    const credentials = createCredentials(db(), clock, {
      name: 'hibp',
      check: (password) => check(password),
    });
    const pending = async () =>
      (await db().collection<CredentialRecord>(CREDENTIALS).findOne({ _id: accountId }))
        ?.leakCheckPending;
    await credentials.set(accountId, 'a long fine password');
    // While the first password is asked about, another is set that could not be asked about.
    check = async () => {
      check = () => Promise.resolve('unknown');
      clock.advance(1_000);
      await credentials.set(accountId, 'another fine password');
      return 'clean';
    };
    expect(await credentials.recheckLeak(accountId, 'a long fine password')).toBe('ok');
    expect(await pending()).toBe(true);
    // The new password's own answer takes the mark away.
    check = () => Promise.resolve('clean');
    expect(await credentials.recheckLeak(accountId, 'another fine password')).toBe('ok');
    expect(await pending()).toBe(false);
    clock.set(START);
  });

  test('D-182: 10 wrong passwords from one network lock it for an hour; while locked none count', async () => {
    const accountId = new ObjectId().toHexString();
    for (let index = 0; index < 9; index += 1) {
      expect(await service.lockout.recordFailure(accountId, '198.51.100.4')).toBeUndefined();
    }
    const lock = await service.lockout.recordFailure(accountId, '198.51.100.4');
    expect(lock).toEqual({ scope: 'network', until: new Date(START.getTime() + 60 * MINUTE) });
    expect(await service.lockout.lockOf(accountId, '198.51.100.4')).toEqual(lock);
    expect(await service.lockout.lockOf(accountId, '198.51.100.5')).toBeUndefined();
    expect(await service.lockout.recordFailure(accountId, '198.51.100.4')).toEqual(lock);
    expect(await db().collection('sign_in_failures').countDocuments({ accountId })).toBe(10);
    expect(calls.security).toContainEqual(
      expect.objectContaining({ kind: 'identity.signIn.locked', accountId, ip: '198.51.100.4' }),
    );
    expect(calls.alerts).toContainEqual(
      expect.objectContaining({ kind: 'identity.signIn.locked', key: `network:${accountId}` }),
    );
  });

  test('D-522: Master’s change of a lock number reaches the lock at once, with its audit event', async () => {
    const change = {
      actor: { ...owner, grants: [grant(identityPermissions.settingsChange)] },
      requestId: 'r-lock',
      ip: '203.0.113.7',
      browser: null,
      reason: 'A tighter lock for this test.',
    };
    const key = lockSettings.networkFailures.key;
    expect((await service.settings.set(key, 3, change))?.changed).toBe(true);
    try {
      expect(service.settings.get(lockSettings.networkFailures)).toBe(3);
      const accountId = new ObjectId().toHexString();
      for (let index = 0; index < 2; index += 1) {
        expect(await service.lockout.recordFailure(accountId, '198.51.100.9')).toBeUndefined();
      }
      expect(await service.lockout.recordFailure(accountId, '198.51.100.9')).toMatchObject({
        scope: 'network',
      });
      const events = await db()
        .collection<{ payload: string }>(OUTBOX_COLLECTION)
        .find({ type: 'identity.audit.recorded' })
        .toArray();
      const changed = events
        .map((event) => JSON.parse(event.payload) as { data: { action: string; target: unknown } })
        .filter((event) => event.data.action === 'identity.setting.changed');
      expect(changed.map((event) => event.data.target)).toEqual([{ type: 'setting', id: key }]);
    } finally {
      await service.settings.set(key, null, change);
    }
    expect(service.settings.get(lockSettings.networkFailures)).toBe(10);
  });

  test('D-182: 50 wrong passwords from every network lock the account for 15 minutes; an IPv6 /64 is one network', async () => {
    const accountId = new ObjectId().toHexString();
    let lock: Lock | undefined;
    for (let index = 0; index < 50; index += 1) {
      // Nine tries from each /64, so no network reaches its own 10 first.
      lock = await service.lockout.recordFailure(
        accountId,
        `2001:db8:${String(Math.floor(index / 9))}:1::${String(index + 1)}`,
      );
    }
    expect(lock).toEqual({ scope: 'account', until: new Date(START.getTime() + 15 * MINUTE) });
    expect(await service.lockout.lockOf(accountId, '192.0.2.200')).toEqual(lock);
    expect(await db().collection(SIGN_IN_LOCKS).countDocuments({ accountId })).toBe(1);
  });

  test('a password spray, one network on 10 accounts, alerts the owner', async () => {
    const before = calls.alerts.length;
    for (let index = 0; index < 10; index += 1) {
      await service.lockout.recordFailure(new ObjectId().toHexString(), '203.0.113.99');
    }
    expect(calls.alerts.slice(before)).toEqual([
      { kind: 'identity.signIn.spray', service: 'identity' },
    ]);
  });

  test('SR-015: a code works once, within 5 tries; two right checks at once pass once', async () => {
    const accountId = new ObjectId().toHexString();
    const first = await service.codes.issue({ purpose: 'passwordReset', accountId });
    const { challengeId, code } = await service.codes.issue({
      purpose: 'passwordReset',
      accountId,
    });
    // A new code takes the place of the one before it.
    expect(await db().collection<CodeRecord>(CODES).countDocuments({ accountId })).toBe(1);
    expect(
      await service.codes.check({
        purpose: 'passwordReset',
        challengeId: first.challengeId,
        code: first.code,
      }),
    ).toEqual({ result: 'gone' });

    const wrong = code === '000000' ? '111111' : '000000';
    expect(
      await service.codes.check({ purpose: 'passwordReset', challengeId, code: wrong }),
    ).toEqual({ result: 'wrong', attemptsLeft: CODE_ATTEMPTS - 1 });
    const both = await Promise.all([
      service.codes.check({ purpose: 'passwordReset', challengeId, code }),
      service.codes.check({ purpose: 'passwordReset', challengeId, code }),
    ]);
    expect(both.filter((check) => check.result === 'ok')).toEqual([{ result: 'ok', accountId }]);
    expect(both.filter((check) => check.result === 'gone')).toHaveLength(1);
  });

  test('SR-015: after 5 tries, or past 10 minutes, the code is gone', async () => {
    const accountId = new ObjectId().toHexString();
    const tried = await service.codes.issue({ purpose: 'passwordReset', accountId });
    const wrong = tried.code === '000000' ? '111111' : '000000';
    for (let index = 0; index < CODE_ATTEMPTS; index += 1) {
      await service.codes.check({
        purpose: 'passwordReset',
        challengeId: tried.challengeId,
        code: wrong,
      });
    }
    expect(await service.codes.check({ purpose: 'passwordReset', ...tried })).toEqual({
      result: 'gone',
    });

    const late = await service.codes.issue({ purpose: 'passwordReset', accountId });
    clock.advance(10 * MINUTE);
    expect(await service.codes.check({ purpose: 'passwordReset', ...late })).toEqual({
      result: 'gone',
    });
    clock.set(START);
  });

  test('SR-019: the reset code answers alike when the code email fails, and logs it (D-502)', async () => {
    const context = { actor: null, requestId: 'laptop-down', ip: null, browser: null };
    await service.allowlist.add(
      { emailNorm: 'down@example.org', kind: 'exact', note: null },
      context,
    );
    await service.accounts.create({
      family: 'staff',
      emailNorm: 'down@example.org',
      personId: new ObjectId(),
    });
    const errors = logger.errors.length;
    waits.length = 0;
    const answer = await call('POST', '/password-reset/code', {
      email: 'down@example.org',
      app: 'master',
    });
    expect(answer.status).toBe(200);
    expect(Object.keys(answer.json ?? {})).toEqual(['challengeId']);
    expect(waits).toEqual([UNIFORM_MIN_MS]);
    await vi.waitFor(() => {
      expect(logger.errors.slice(errors)).toEqual([
        expect.objectContaining({ error: 'Brevo did not answer' }),
      ]);
    });
    // A code was made and asked to go, and it is not in the log (SR-015).
    const sent = calls.codes.at(-1);
    expect(sent?.to).toBe('down@example.org');
    expect(JSON.stringify(logger.errors.slice(errors))).not.toContain(sent?.code ?? '-');
  });

  test('SR-019: the reset code answers alike for a staff account and an unknown email, after 400 ms', async () => {
    const context = { actor: null, requestId: 'laptop-3', ip: null, browser: null };
    await service.allowlist.add(
      { emailNorm: 'priya@example.org', kind: 'exact', note: null },
      context,
    );
    await service.allowlist.add(
      { emailNorm: 'nobody@example.org', kind: 'exact', note: null },
      context,
    );
    await service.accounts.create({
      family: 'staff',
      emailNorm: 'priya@example.org',
      personId: new ObjectId(),
    });
    const before = calls.codes.length;
    waits.length = 0;

    const known = await call('POST', '/password-reset/code', {
      email: 'Priya@example.org',
      app: 'master',
    });
    const unknown = await call('POST', '/password-reset/code', {
      email: 'nobody@example.org',
      app: 'master',
    });
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(Object.keys(known.json ?? {})).toEqual(['challengeId']);
    expect(Object.keys(unknown.json ?? {})).toEqual(['challengeId']);
    expect(waits).toEqual([UNIFORM_MIN_MS, UNIFORM_MIN_MS]);

    // Only the account's email got a code, named by its browser.
    expect(calls.codes.slice(before)).toEqual([
      expect.objectContaining({
        to: 'priya@example.org',
        app: 'master',
        purpose: 'passwordReset',
        browser: 'Chrome on Windows',
      }),
    ]);
    const sent = calls.codes.at(-1)?.code ?? '';
    expect(
      await service.codes.check({
        purpose: 'passwordReset',
        challengeId: known.json?.['challengeId'] as string,
        code: sent,
      }),
    ).toMatchObject({ result: 'ok' });
  });

  test('SR-019: the last step answers alike for a staff account, a disabled one and an unknown email', async () => {
    const context = { actor: null, requestId: 'laptop-6', ip: null, browser: null };
    const emails = ['known@example.org', 'closed@example.org', 'none@example.org'] as const;
    for (const emailNorm of emails) {
      await service.allowlist.add({ emailNorm, kind: 'exact', note: null }, context);
    }
    for (const emailNorm of emails.slice(0, 2)) {
      await service.accounts.create({ family: 'staff', emailNorm, personId: new ObjectId() });
    }
    await db()
      .collection(ACCOUNTS)
      .updateOne({ emailNorm: emails[1] }, { $set: { status: 'disabled' } });
    // An hour that no other test counts in.
    const hour = new Date('2026-12-04T14:10:00.000Z');
    const before = calls.codes.length;
    const written = await db().collection('outbox').countDocuments();

    /** What a page sees that asks for a code twice, and types only wrong ones. */
    const story = async (email: string) => {
      clock.set(hour);
      const ask = async () =>
        (await call('POST', '/password-reset/code', { email, app: 'master' })).json?.[
          'challengeId'
        ] as string;
      const finish = async (challengeId: string) => {
        const { status, retryAfter, json } = await call('POST', '/password-reset', {
          challengeId,
          emailCode: calls.codes.at(-1)?.code === '000000' ? '111111' : '000000',
          password: 'a long fine password',
          app: 'master',
          code: '123456',
        });
        const { code, message } = (json?.['error'] ?? {}) as { code?: string; message?: string };
        return { status, retryAfter, code, message };
      };
      const first = await ask();
      const seen = [await finish(first)];
      const second = await ask();
      // The second code ends the first; it has 5 tries of its own, and its 10 minutes.
      seen.push(await finish(first));
      for (let index = 0; index < CODE_ATTEMPTS + 1; index += 1) seen.push(await finish(second));
      const third = await ask();
      clock.advance(CODE_VALID_MINUTES * MINUTE);
      seen.push(await finish(third));
      return seen;
    };
    const known = await story(emails[0]);
    const wrong = 'IDENTITY_CODE_WRONG';
    const gone = 'IDENTITY_CHALLENGE_EXPIRED';
    expect(known.map(({ code }) => code)).toEqual([
      ...[wrong, gone],
      ...Array.from({ length: CODE_ATTEMPTS }, () => wrong),
      ...[gone, gone],
    ]);
    expect(await story(emails[1])).toEqual(known);
    expect(await story(emails[2])).toEqual(known);

    // Only the active account's email got codes, nothing went to audit, and no email is kept.
    expect(calls.codes.slice(before).map(({ to }) => to)).toEqual([
      emails[0],
      emails[0],
      emails[0],
    ]);
    expect(await db().collection('outbox').countDocuments()).toBe(written);
    const kept = await db().collection<CodeRecord>(CODES).find({ createdAt: hour }).toArray();
    expect(kept).toHaveLength(emails.length);
    expect(kept.filter(({ accountId }) => accountId.startsWith('none:'))).toHaveLength(2);
    expect(JSON.stringify(kept)).not.toContain('@');
    clock.set(START);
  });

  test('D-133: an email off the allowlist is a demo store; a bad email is a 400', async () => {
    const answer = await call('POST', '/password-reset/code', {
      email: 'stranger@example.net',
      app: 'master',
    });
    expect(answer.status).toBe(403);
    expect(answer.json).toMatchObject({ error: { code: 'IDENTITY_NOT_ALLOWLISTED' } });
    expect(
      (await call('POST', '/password-reset/code', { email: 'a@b', app: 'master' })).status,
    ).toBe(400);
    expect(
      (await call('POST', '/password-reset/code', { email: 'priya@example.org', app: 'customer' }))
        .status,
    ).toBe(400);
  });

  test('D-187: 5 codes an hour for one email, then a 429 with Retry-After, counted without the email', async () => {
    const context = { actor: null, requestId: 'laptop-4', ip: null, browser: null };
    await service.allowlist.add(
      { emailNorm: 'limit@example.org', kind: 'exact', note: null },
      context,
    );
    clock.set(new Date('2026-12-04T07:30:00.000Z'));
    for (let index = 0; index < 3; index += 1) {
      const ok = await call('POST', '/password-reset/code', {
        email: 'limit@example.org',
        app: 'master',
      });
      expect(ok.status).toBe(200);
    }
    // The fourth from the same network is over its 3.
    const refused = await call('POST', '/password-reset/code', {
      email: 'limit@example.org',
      app: 'master',
    });
    expect(refused.status).toBe(429);
    expect(refused.retryAfter).toBe(String(30 * 60));
    const keys = (await db().collection(CODE_COUNTS).find().toArray()).map((count) => count._id);
    expect(keys.join(' ')).not.toContain('limit@example.org');
    clock.set(START);
  });

  test('D-187: codes that one email asks for over its own limits take none of the others’', async () => {
    const context = { actor: null, requestId: 'laptop-5', ip: null, browser: null };
    for (const emailNorm of ['busy@example.org', 'quiet@example.org']) {
      await service.allowlist.add({ emailNorm, kind: 'exact', note: null }, context);
    }
    // An hour that no other test counts in.
    clock.set(new Date('2026-12-04T09:10:00.000Z'));
    const ask = async (email: string) =>
      (await call('POST', '/password-reset/code', { email, app: 'master' })).status;
    const answers = await Promise.all(Array.from({ length: 30 }, () => ask('busy@example.org')));
    expect(answers.filter((status) => status === 200)).toHaveLength(3);
    expect(answers.filter((status) => status === 429)).toHaveLength(27);
    expect(await ask('quiet@example.org')).toBe(200);
    const all = `all:${String(Date.parse('2026-12-04T09:00:00.000Z'))}`;
    expect(
      await db()
        .collection(CODE_COUNTS)
        .findOne({ _id: all as never }),
    ).toMatchObject({
      count: 4,
    });
    clock.set(START);
  });

  test('D-187: each limit refuses alone, and all emails together have theirs', async () => {
    const limiter = createCodeLimiter({
      db: db(),
      clock,
      blind: createBlindIndex({ keys: KEYS, service: 'identity' }),
      limits: () => ({ ...DEFAULT_CODE_LIMITS, perEmail: 4, perEmailNetwork: 2, all: 9 }),
    });
    const NETWORK = '198.51.100.';
    // The hour's last second: the wait is that second, and the next hour counts from nothing.
    clock.set(new Date('2026-12-04T11:59:59.000Z'));
    const hit = async (email: string, network: number, mailbox = email) => {
      try {
        await limiter.hit({
          emailNorm: `${email}@example.org`,
          mailboxKey: `${mailbox}@example.org`,
          network: `${NETWORK}${String(network)}`,
        });
        return 'ok';
      } catch (error) {
        return error;
      }
    };
    const refused = expect.objectContaining({ status: 429, retryAfterSeconds: 1 }) as unknown;
    // One email from one network, then from others up to its own limit.
    expect([await hit('a', 1), await hit('a', 1)]).toEqual(['ok', 'ok']);
    expect(await hit('a', 1)).toEqual(refused);
    expect(await hit('a', 2)).toBe('ok');
    expect(await hit('a', 3)).toEqual(refused);
    // Aliases of one mailbox share its limit.
    for (let alias = 1; alias <= 5; alias += 1) {
      expect(await hit(`b+${String(alias)}`, 1, 'b')).toBe('ok');
    }
    expect(await hit('b+6', 1, 'b')).toEqual(refused);
    // Eight have gone out: the ninth is the last of the hour for anyone.
    expect(await hit('c', 1)).toBe('ok');
    expect(await hit('d', 1)).toEqual(refused);
    clock.advance(1_000);
    expect([await hit('a', 1), await hit('d', 1)]).toEqual(['ok', 'ok']);
    clock.set(START);
  });

  test('AC-LOGS-4, D-494: the probe gives the age of the oldest pending outbox event and the pool wait', async () => {
    const outbox = db().collection<OutboxRecord>(OUTBOX_COLLECTION);
    const later = new Date(START.getTime() + 60 * MINUTE);
    const _id = new ObjectId();
    // Two hours old and waiting for its next try: the dispatcher leaves it, the probe counts it.
    await outbox.insertOne({
      _id,
      type: 'identity.audit.recorded',
      producer: 'identity',
      aggregateKey: `account:${new ObjectId().toHexString()}`,
      aggregateVersion: 1,
      occurredAt: new Date(START.getTime() - 120 * MINUTE),
      payload: '{}',
      deliveries: [
        {
          subscriber: 'audit',
          status: 'pending',
          attempts: 1,
          nextAttemptAt: later,
          deliveredAt: null,
          lastError: null,
        },
      ],
      pendingCount: 1,
      nextAttemptAt: later,
      doneAt: null,
    });
    try {
      const measures = await service.probe?.();
      expect(measures?.outboxAgeSeconds).toBe(2 * 60 * 60);
      expect(measures?.dbPoolWaitMs).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(measures?.dbPoolWaitMs)).toBe(true);
      expect(measures?.deadLetters).toBe(0);
      expect(Object.keys(measures ?? {}).sort()).toEqual([
        'dbPoolWaitMs',
        'deadLetters',
        'outboxAgeSeconds',
      ]);
    } finally {
      await outbox.deleteOne({ _id });
    }
    // The other events of this file were written at the clock's time.
    expect((await service.probe?.())?.outboxAgeSeconds).toBe(0);
  });
});

describe('AppError of the demo store', () => {
  test('is a 403 with its own code', async () => {
    const { notAllowlisted } = await import('../src/reset.ts');
    const error = notAllowlisted();
    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(403);
    expect(error.code).toBe('IDENTITY_NOT_ALLOWLISTED');
  });
});
