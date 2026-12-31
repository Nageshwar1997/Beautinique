import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { parseKeyring, totpCode, totpStep } from '@beautinique/backend-crypto';
import { killSwitchesFacadeOf, OUTBOX_COLLECTION } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  CLIENT_IP_HEADER,
  createFacadeClient,
  inProcessTransport,
  type FacadeResolver,
} from '@beautinique/backend-server-kit';
import { entryOfEvent } from '@beautinique/service-audit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  DATA_NOTICE_VERSIONS,
  identityAuditActions,
  identityKillSwitches,
  RECOVERY_CODE_COUNT,
  SELLER_NOTICE_VERSION,
  SESSION_COOKIES,
  SIGN_UP_FINISH_MINUTES,
  type App,
  type AuditActor,
} from '@beautinique/shared-contracts';
import express from 'express';
import { ObjectId, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { ACCOUNTS, type AccountRecord } from '../src/accounts.ts';
import { AUTHENTICATORS } from '../src/authenticators.ts';
import { CODE_COUNTS, CODE_VALID_MINUTES, CODES } from '../src/codes.ts';
import { CONSENTS, type ConsentRecord } from '../src/consents.ts';
import { DEVICES } from '../src/devices.ts';
import { POLICY_CHANGED_MESSAGE } from '../src/errors.ts';
import { identityFacade } from '../src/facade.ts';
import { runMasterOn } from '../src/master.ts';
import { UNIFORM_MIN_MS } from '../src/pace.ts';
import { POLICY_TEXTS, POLICY_VERSIONS, seedPolicies, type PolicyRecord } from '../src/policies.ts';
import { DEMO_STORE_MESSAGE } from '../src/reset.ts';
import { SELLERS_PAGE } from '../src/sellers.ts';
import { createIdentityService, type IdentityService } from '../src/service.ts';
import { SESSION_LIFETIMES } from '../src/sessions.ts';
import { DEFAULT_CODE_LIMITS, type CodeLimits } from '../src/settings.ts';
import { SETUP_TOKENS } from '../src/setup.ts';
import {
  NOTICE_CHANGED_MESSAGE,
  SIGN_UP_ATTEMPTS,
  SIGN_UPS,
  type SignUpRecord,
} from '../src/sign-up.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import {
  QUIET_TICKER,
  TEST_FIELD_KEYS,
  TEST_HOLD_KEY,
  TEST_SUBSCRIBERS,
} from './utils/service-options.ts';

const runs = await integrationRuns('sign-up.int.test.ts', [MONGO_PORT]);

const KEYS = parseKeyring(`t1:${Buffer.alloc(32, 5).toString('base64url')}`, 'IDENTITY_BLIND_KEYS');
// 11:30 in India: the day of the limits ends at 18:30 UTC.
const START = new Date('2026-12-29T06:00:00.000Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36';
// Phrases the fake leak check lets through, never real ones.
const PHRASE = 'amber kettle orchard sky';
const NEW_PHRASE = 'silver lantern meadow tide';
const OWNER_EMAIL = 'owner+master@example.com';

interface SentCode {
  to: string;
  app: string;
  purpose: string;
  code: string;
  browser: string;
  validMinutes: number;
}
interface SentNews {
  accountId: string;
  app: string;
  kind: string;
  browser?: string;
}

interface SentAlert {
  kind: string;
  key: string;
  details?: Record<string, unknown>;
}

interface Answer {
  status: number;
  json: Record<string, unknown> | undefined;
  cookies: Map<string, string>;
  retryAfter: string | null;
}

describe.skipIf(!runs)('the sign-up of a seller (TASK 08 §3.7, D-551)', () => {
  const clock = createFakeClock(START);
  const dbName = `bq_test_sign_up_${randomUUID().slice(0, 8)}`;
  const sent: { codes: SentCode[]; news: SentNews[]; alerts: SentAlert[] } = {
    codes: [],
    news: [],
    alerts: [],
  };
  const errors: Readonly<Record<string, unknown>>[] = [];
  const waits: number[] = [];
  let mailDown = false;
  let limits: CodeLimits = DEFAULT_CODE_LIMITS;
  let admin: MongoClient;
  let service: IdentityService;
  let server: Server;
  let base: string;

  const facades = ((facade: { service: string }) =>
    ({
      notify: {
        sendCode: (input: SentCode) => {
          if (mailDown) return Promise.reject(new Error('the provider does not answer'));
          sent.codes.push(input);
          return Promise.resolve(null);
        },
        sendSecurity: (input: SentNews) => {
          if (mailDown) return Promise.reject(new Error('the provider does not answer'));
          sent.news.push(input);
          return Promise.resolve(null);
        },
        raiseAlert: (input: SentAlert) => {
          sent.alerts.push(input);
          return Promise.resolve(null);
        },
        forgetPush: () => Promise.resolve(null),
      },
      audit: { recordSecurity: () => Promise.resolve(null) },
      logistics: { placesOf: () => Promise.resolve([]) },
    })[facade.service]) as unknown as FacadeResolver;

  const db = () => admin.db(dbName);
  const laptop = { actor: null, requestId: 'laptop-1', ip: null, browser: null };
  const codeNow = (secret: string) => totpCode(secret, totpStep(clock.now().getTime()));
  const problemOf = (answer: Answer) =>
    answer.json?.['error'] as
      | { code: string; message: string; details?: { issues: { path: string; message: string }[] } }
      | undefined;

  async function call(
    method: string,
    path: string,
    ask: { body?: unknown; cookies?: Record<string, string> } = {},
  ): Promise<Answer> {
    const headers: Record<string, string> = {
      'user-agent': CHROME,
      [CLIENT_IP_HEADER]: '203.0.113.40',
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
    return {
      status: answer.status,
      json: text === '' ? undefined : (JSON.parse(text) as Record<string, unknown>),
      cookies: new Map(
        answer.headers.getSetCookie().map((line) => {
          const pair = line.split(';')[0] ?? '';
          const at = pair.indexOf('=');
          return [pair.slice(0, at), pair.slice(at + 1)] as const;
        }),
      ),
      retryAfter: answer.headers.get('retry-after'),
    };
  }

  const allow = (email: string) =>
    service.allowlist.add({ emailNorm: email, kind: 'aliases', note: null }, laptop);
  const newEmail = () => `${randomUUID().slice(0, 8)}@example.com`;
  /** Until what goes after an answer has gone. */
  const settled = () => new Promise((resolve) => setTimeout(resolve, 25));

  const askCode = (email: string, extra: Record<string, unknown> = {}, device?: string) =>
    call('POST', '/sign-up/code', {
      body: {
        name: 'Asha Rao',
        email,
        app: 'seller',
        adult: true,
        noticeVersion: DATA_NOTICE_VERSIONS.seller,
        ...extra,
      },
      ...(device === undefined ? {} : { cookies: { [SESSION_COOKIES.device]: device } }),
    });

  /** The first step for an email of the allowlist: its challenge, its browser and the code sent. */
  async function begun(email: string, device?: string) {
    const answer = await askCode(email, {}, device);
    expect(answer.status).toBe(200);
    await settled();
    return {
      challengeId: answer.json?.['challengeId'] as string,
      device: answer.cookies.get(SESSION_COOKIES.device) as string,
      code: sent.codes.at(-1)?.code ?? '',
    };
  }
  type Begun = Awaited<ReturnType<typeof begun>>;

  const confirm = ({ challengeId, device }: Begun, emailCode: string) =>
    call('POST', '/sign-up/email', {
      body: { challengeId, emailCode, app: 'seller' },
      cookies: { [SESSION_COOKIES.device]: device },
    });
  const finish = ({ challengeId, device }: Begun, code: string, password = PHRASE) =>
    call('POST', '/sign-up/finish', {
      body: { challengeId, password, code, app: 'seller' },
      cookies: { [SESSION_COOKIES.device]: device },
    });

  /** The first two steps: the new authenticator's secret with them. */
  async function confirmed(email: string) {
    const its = await begun(email);
    const answer = await confirm(its, its.code);
    expect(answer.status).toBe(200);
    return { ...its, secret: answer.json?.['secret'] as string };
  }

  /** A whole sign-up: the account, with its secret for the next codes. */
  async function signedUp(email = newEmail()) {
    await allow(email);
    const its = await confirmed(email);
    const answer = await finish(its, codeNow(its.secret));
    expect(answer.status).toBe(200);
    clock.advance(30 * SECOND);
    const account = await accountOf(email);
    return { email, ...its, accountId: account?._id.toHexString() ?? '' };
  }

  const accountOf = (email: string, family = 'seller') =>
    db()
      .collection<AccountRecord>(ACCOUNTS)
      .findOne({ emailNorm: email, family: family as AccountRecord['family'] });

  async function signIn(email: string, secret: string, app: App, password = PHRASE) {
    const first = await call('POST', '/sign-in', { body: { email, password, app } });
    if (first.status !== 200) return first;
    const device = first.cookies.get(SESSION_COOKIES.device) as string;
    const second = await call('POST', '/sign-in/authenticator', {
      body: { challengeId: first.json?.['challengeId'], app, code: codeNow(secret) },
      cookies: { [SESSION_COOKIES.device]: device },
    });
    clock.advance(30 * SECOND);
    return second;
  }

  const accessOf = (answer: Answer) => ({
    [SESSION_COOKIES.access]: answer.cookies.get(SESSION_COOKIES.access) as string,
  });

  const owner = { secret: '' };
  const theSwitch = (on: boolean) => {
    const facade = killSwitchesFacadeOf('identity');
    const bound = service.facades.find((one) => one.facade === facade);
    return createFacadeClient(
      facade,
      inProcessTransport(facade, bound?.implementation as never),
    ).setKillSwitch(
      {
        key: identityKillSwitches.signUps.key,
        on,
        actor: {
          accountId: 'a'.repeat(24),
          personId: 'b'.repeat(24),
          role: 'master',
          app: 'master',
          sessionId: 'c'.repeat(24),
        } satisfies AuditActor,
        requestId: 'switch-1',
        ip: null,
        browser: null,
      },
      { actor: undefined, requestId: 'switch-1' },
    );
  };

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-sign-up', maxPoolSize: 3 });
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
      leakCheck: { name: 'fake', check: () => Promise.resolve('clean') },
      clock,
      codeLimits: () => limits,
      logger: {
        error: (fields) => {
          errors.push(fields);
        },
        warn: () => undefined,
        info: () => undefined,
      },
      // The gateway's check: the access cookie's session, in the app its token is for.
      actorOf: async (request) => {
        const token = new RegExp(`${SESSION_COOKIES.access}=([^;]+)`).exec(
          request.get('cookie') ?? '',
        )?.[1];
        if (token === undefined) return undefined;
        for (const app of ['seller', 'master'] as const) {
          const checked = await service.sessions.authenticate({ token, app, background: false });
          if ('actor' in checked) return checked.actor;
        }
        return undefined;
      },
      facades,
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
    await holdTtls(admin.db(dbName));
    const app = express();
    if (service.router !== undefined) app.use(service.router);
    server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

    // The owner's account, for what Master does with the sellers' accounts.
    const lines = await runMasterOn(
      admin,
      db(),
      { kind: 'setup', email: OWNER_EMAIL },
      { clock, owner: 'master-test' },
    );
    const token = lines.find((line) => line.startsWith('Setup code'))?.split(': ')[1] ?? '';
    const started = await call('POST', '/setup/authenticator', { body: { token, app: 'master' } });
    owner.secret = started.json?.['secret'] as string;
    const done = await call('POST', '/setup/finish', {
      body: { token, password: PHRASE, code: codeNow(owner.secret), app: 'master' },
    });
    expect(done.status).toBe(200);
    clock.advance(30 * SECOND);
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await service.stop();
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  beforeEach(async () => {
    // Each test has the day's sign-ups to itself.
    await db().collection(CODE_COUNTS).deleteMany({});
    limits = DEFAULT_CODE_LIMITS;
    mailDown = false;
    for (const list of [sent.codes, sent.news, sent.alerts, errors, waits]) list.length = 0;
  });

  test('AC-IDENTITY-11: from the form to the account, which signs in to the Seller app and may do only what is its own', async () => {
    const email = newEmail();
    await allow(email);
    expect((await call('GET', '/sign-up')).json).toEqual({ paused: null });

    const its = await begun(email);
    expect(sent.codes).toEqual([
      expect.objectContaining({
        to: email,
        app: 'seller',
        purpose: 'signUp',
        browser: 'Chrome on Windows',
        validMinutes: CODE_VALID_MINUTES,
      }),
    ]);
    // Nothing is there before the last step.
    expect(await accountOf(email)).toBeNull();

    const secret = await confirm(its, its.code);
    expect(secret.status).toBe(200);
    expect(secret.json).toEqual({
      email,
      secret: expect.stringMatching(/^[A-Z2-7]{32}$/) as unknown,
      otpauthUri: expect.stringContaining('otpauth://totp/') as unknown,
    });
    const waiting = await db().collection<SignUpRecord>(SIGN_UPS).findOne({ emailNorm: email });
    expect(waiting?.pendingSecret).not.toContain(secret.json?.['secret']);
    expect(waiting?._id).not.toBe(its.challengeId);
    expect(waiting?.expiresAt.getTime()).toBe(
      clock.now().getTime() + SIGN_UP_FINISH_MINUTES * MINUTE,
    );

    const agreedAt = clock.now();
    clock.advance(MINUTE);
    const done = await finish(its, codeNow(secret.json?.['secret'] as string));
    expect(done.status).toBe(200);
    expect(done.json?.['recoveryCodes']).toHaveLength(RECOVERY_CODE_COUNT);
    // It signs nobody in by itself: the sign-in is next.
    expect(done.cookies.has(SESSION_COOKIES.access)).toBe(false);
    expect(sent.news).toEqual([expect.objectContaining({ kind: 'authenticatorAdded' })]);

    const account = await accountOf(email);
    const accountId = account?._id.toHexString() ?? '';
    expect(account).toMatchObject({ family: 'seller', name: 'Asha Rao', status: 'active' });
    expect(await db().collection(SIGN_UPS).countDocuments({ emailNorm: email })).toBe(0);
    expect(
      await db()
        .collection(CONSENTS)
        .find({ accountId }, { projection: { _id: 0 }, sort: { kind: 1 } })
        .toArray(),
    ).toEqual([
      { accountId, kind: 'adult', version: null, app: 'seller', way: 'signUp', at: agreedAt },
      {
        accountId,
        kind: 'dataNotice',
        version: DATA_NOTICE_VERSIONS.seller,
        app: 'seller',
        way: 'signUp',
        at: agreedAt,
      },
    ]);

    // Audit takes the event: the app and the notice, and nothing of who the person is.
    const [event] = await db()
      .collection<{ payload: string }>(OUTBOX_COLLECTION)
      .find({ aggregateKey: `account:${accountId}` })
      .toArray();
    const payload = event?.payload ?? '';
    const recorded = identityAuditActions.event.schema.parse(JSON.parse(payload));
    expect(() => entryOfEvent(recorded, clock.now())).not.toThrow();
    expect(recorded.data).toMatchObject({
      action: 'identity.signUp.finished',
      actor: null,
      target: { type: 'account', id: accountId },
      changes: [
        { field: 'app', shown: true, before: null, after: 'seller' },
        { field: 'notice', shown: true, before: null, after: DATA_NOTICE_VERSIONS.seller },
      ],
    });
    expect(payload).not.toContain(email);
    expect(payload).not.toContain('Asha');

    clock.advance(30 * SECOND);
    const session = await signIn(email, secret.json?.['secret'] as string, 'seller');
    expect(session.status).toBe(200);
    const me = await call('GET', '/me', { cookies: accessOf(session) });
    expect(me.json).toMatchObject({ accountId, email, app: 'seller' });
    expect([...(me.json?.['permissions'] as string[])].sort()).toEqual([
      'catalog.application.manage',
      'identity.authenticator.use',
      'identity.consent.give',
      'identity.session.manage',
      'identity.session.read',
      'notify.inbox.read',
    ]);
    // Seven days without an act, and thirty at most (D-181).
    const signedInAt = clock.now().getTime() - 30 * SECOND;
    expect(Date.parse(me.json?.['endsAt'] as string)).toBe(
      signedInAt + SESSION_LIFETIMES.seller.maxMs,
    );
    // Of the staff's apps, none knows the account.
    const elsewhere = await signIn(email, secret.json?.['secret'] as string, 'admin');
    expect([elsewhere.status, problemOf(elsewhere)?.code]).toEqual([
      401,
      'IDENTITY_SIGN_IN_FAILED',
    ]);
  });

  test('SR-019: an email with an account gets the same answer as late, and the news in place of a code', async () => {
    const { email, accountId } = await signedUp();
    const other = newEmail();
    await allow(other);
    for (const list of [sent.codes, sent.news, waits]) list.length = 0;

    const known = await askCode(email);
    const unknown = await askCode(other);
    await settled();
    expect([known.status, unknown.status]).toEqual([200, 200]);
    expect(Object.keys(known.json ?? {})).toEqual(Object.keys(unknown.json ?? {}));
    expect([...known.cookies.keys()]).toEqual([...unknown.cookies.keys()]);
    expect(waits).toEqual([UNIFORM_MIN_MS, UNIFORM_MIN_MS]);
    expect(sent.codes.map((code) => code.to)).toEqual([other]);
    expect(sent.news).toEqual([
      expect.objectContaining({ accountId, app: 'seller', kind: 'accountExists' }),
    ]);

    // Its next step is refused as a wrong code is, for as many tries.
    const its = {
      challengeId: known.json?.['challengeId'] as string,
      device: known.cookies.get(SESSION_COOKIES.device) as string,
      code: '',
    };
    for (let tries = 1; tries <= 5; tries += 1) {
      expect(problemOf(await confirm(its, '000000'))?.code).toBe('IDENTITY_CODE_WRONG');
    }
    expect(problemOf(await confirm(its, '000000'))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
  });

  test('SR-019: even the right code of an email with an account goes no further', async () => {
    const email = newEmail();
    await allow(email);
    const its = await begun(email);
    // As a lucky guess would be: the code is right, and the email has an account.
    await db()
      .collection(SIGN_UPS)
      .updateOne({ emailNorm: email }, { $set: { taken: true } });
    expect(problemOf(await confirm(its, its.code))?.code).toBe('IDENTITY_CODE_WRONG');
    const record = await db().collection<SignUpRecord>(SIGN_UPS).findOne({ emailNorm: email });
    expect(record?.pendingSecret).toBeNull();
  });

  test('D-133, D-255: an email outside the allowlist, an old notice, a child and a bad email start nothing', async () => {
    const outside = await askCode(newEmail());
    expect([outside.status, problemOf(outside)?.message]).toEqual([403, DEMO_STORE_MESSAGE]);
    const email = newEmail();
    await allow(email);
    const old = await askCode(email, { noticeVersion: 'v0.9.0' });
    expect(old.status).toBe(400);
    expect(problemOf(old)?.details?.issues).toEqual([
      { path: 'noticeVersion', message: NOTICE_CHANGED_MESSAGE },
    ]);
    expect((await askCode(email, { adult: false })).status).toBe(400);
    expect((await askCode('not an email')).status).toBe(400);
    await settled();
    expect(sent.codes).toEqual([]);
    expect([outside, old].map((answer) => answer.cookies.size)).toEqual([0, 0]);
    expect(await db().collection(SIGN_UPS).countDocuments({ emailNorm: email })).toBe(0);
    // None of them took one of the day's codes.
    expect(await db().collection(CODE_COUNTS).countDocuments({})).toBe(0);
  });

  test('the steps go on only in the browser that asked, and in time', async () => {
    const email = newEmail();
    await allow(email);
    const its = await begun(email);
    const elsewhere = await service.devices.ensure(undefined, 'seller');
    for (const device of [elsewhere.cookie, 'x']) {
      const answer = await confirm({ ...its, device }, its.code);
      expect(problemOf(answer)?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    }
    expect(
      problemOf(await confirm({ ...its, challengeId: 'not-a-challenge' }, its.code))?.code,
    ).toBe('IDENTITY_CHALLENGE_EXPIRED');
    // The last step before the email's code: there is no authenticator yet.
    expect(problemOf(await finish(its, '000000'))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');

    clock.advance(CODE_VALID_MINUTES * MINUTE - SECOND);
    const inTime = await confirm(its, its.code);
    expect(inTime.status).toBe(200);
    const secret = inTime.json?.['secret'] as string;
    const stranger = await finish({ ...its, device: elsewhere.cookie }, codeNow(secret));
    expect(problemOf(stranger)?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    clock.advance(SIGN_UP_FINISH_MINUTES * MINUTE);
    expect(problemOf(await finish(its, codeNow(secret)))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect(await accountOf(email)).toBeNull();
  });

  test('a code that is late is refused; one asked for again in the same browser takes its place', async () => {
    const email = newEmail();
    await allow(email);
    const first = await begun(email);
    const second = await begun(email, first.device);
    expect(second.device).toBe(first.device);
    expect(problemOf(await confirm(first, first.code))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    // Another browser that asks for the same email leaves this one's code as it is.
    await begun(email);
    expect((await confirm(second, second.code)).status).toBe(200);
    clock.advance(CODE_VALID_MINUTES * MINUTE);
    expect(problemOf(await confirm(second, second.code))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
  });

  test('a lost answer is asked for again with the same code: a new secret, and the old one is over', async () => {
    const email = newEmail();
    await allow(email);
    const its = await begun(email);
    const lost = (await confirm(its, its.code)).json?.['secret'] as string;
    const secret = (await confirm(its, its.code)).json?.['secret'] as string;
    expect(secret).not.toBe(lost);
    expect(problemOf(await finish(its, codeNow(lost)))?.code).toBe('IDENTITY_CODE_WRONG');
    expect((await finish(its, codeNow(secret))).status).toBe(200);
    // The last step's own lost answer: the sign-up is over, and the account is there.
    clock.advance(30 * SECOND);
    expect(problemOf(await finish(its, codeNow(secret)))?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect((await signIn(email, secret, 'seller')).status).toBe(200);
  });

  test('SR-013: a bad password takes no try; wrong codes of the authenticator take five', async () => {
    const email = newEmail();
    await allow(email);
    const its = await confirmed(email);
    expect((await finish(its, codeNow(its.secret), 'short')).status).toBe(400);
    for (let tries = 1; tries <= SIGN_UP_ATTEMPTS; tries += 1) {
      expect(problemOf(await finish(its, '000000'))?.code).toBe('IDENTITY_CODE_WRONG');
    }
    expect(problemOf(await finish(its, codeNow(its.secret)))?.code).toBe(
      'IDENTITY_CHALLENGE_EXPIRED',
    );
    expect(await accountOf(email)).toBeNull();
  });

  test('AC-IDENTITY-13, D-187, SR-020, SR-092: 3 codes to a mailbox and 20 in all in an IST day; a reset’s codes still go', async () => {
    const box = randomUUID().slice(0, 8);
    await allow(`${box}@example.com`);
    // The aliases of one mailbox share its limit.
    for (const alias of ['', '+a', '+b']) {
      expect((await askCode(`${box}${alias}@example.com`)).status).toBe(200);
    }
    const refused = await askCode(`${box}+c@example.com`);
    expect(refused.status).toBe(429);
    // Until midnight in India: 18:30 UTC.
    const midnight = Date.parse('2026-12-29T18:30:00.000Z');
    expect(refused.retryAfter).toBe(String((midnight - clock.now().getTime()) / 1000));

    // One refused by its own mailbox is not in the count of all.
    limits = { ...DEFAULT_CODE_LIMITS, signUpAllDay: 4 };
    const [last, over] = [newEmail(), newEmail()];
    await allow(last);
    await allow(over);
    expect([(await askCode(last)).status, (await askCode(over)).status]).toEqual([200, 429]);
    sent.codes.length = 0;
    const reset = await call('POST', '/password-reset/code', {
      body: { email: OWNER_EMAIL, app: 'master' },
    });
    await settled();
    expect([reset.status, sent.codes.at(-1)?.purpose]).toEqual([200, 'passwordReset']);

    const now = clock.now();
    clock.set(new Date(midnight));
    expect((await askCode(over)).status).toBe(200);
    clock.set(now);
    expect([DEFAULT_CODE_LIMITS.signUpPerMailboxDay, DEFAULT_CODE_LIMITS.signUpAllDay]).toEqual([
      3, 20,
    ]);
  });

  test('SR-009, D-521: the kill switch stops every step, says so to the page, and leaves the sign-in', async () => {
    const seller = await signedUp();
    const email = newEmail();
    await allow(email);
    const its = await confirmed(email);
    expect((await theSwitch(true)).changed).toBe(true);
    expect((await call('GET', '/sign-up')).json).toEqual({ paused: 'New sign-ups are paused.' });
    const paused = [
      await askCode(email),
      await confirm(its, its.code),
      await finish(its, codeNow(its.secret)),
    ];
    for (const answer of paused) {
      expect([answer.status, problemOf(answer)]).toEqual([
        503,
        expect.objectContaining({
          code: 'IDENTITY_SIGN_UPS_PAUSED',
          message: 'New sign-ups are paused.',
        }),
      ]);
    }
    expect((await signIn(seller.email, seller.secret, 'seller')).status).toBe(200);
    // Off again, the one under way goes on.
    await theSwitch(false);
    expect((await finish(its, codeNow(its.secret))).status).toBe(200);
  });

  test('SR-018: an email taken off the allowlist meanwhile gets no account', async () => {
    const email = newEmail();
    const entry = await allow(email);
    const its = await confirmed(email);
    await service.allowlist.remove(entry._id.toHexString(), laptop, OWNER_EMAIL);
    const answer = await finish(its, codeNow(its.secret));
    expect([answer.status, problemOf(answer)?.code]).toEqual([403, 'IDENTITY_NOT_ALLOWLISTED']);
    expect(await accountOf(email)).toBeNull();
  });

  test('D-304: of two browsers with one email, one gets the account; it is one person with the staff one', async () => {
    const email = newEmail();
    await allow(email);
    const personId = new ObjectId();
    await service.accounts.create({ family: 'staff', emailNorm: email, personId });
    const [one, two] = [await confirmed(email), await confirmed(email)];
    const answers = await Promise.all([
      finish(one, codeNow(one.secret)),
      finish(two, codeNow(two.secret)),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 400]);
    expect(problemOf(answers.find((answer) => answer.status === 400) as Answer)?.code).toBe(
      'IDENTITY_CHALLENGE_EXPIRED',
    );
    expect((await accountOf(email))?.personId).toEqual(personId);
    const accountId = (await accountOf(email))?._id.toHexString() ?? '';
    expect(await db().collection(CONSENTS).countDocuments({ accountId })).toBe(2);
    expect(
      await db().collection<{ _id: string }>(AUTHENTICATORS).countDocuments({ _id: accountId }),
    ).toBe(1);
  });

  test('an email that does not go is logged, without the code or the address', async () => {
    const email = newEmail();
    await allow(email);
    mailDown = true;
    expect((await askCode(email)).status).toBe(200);
    await settled();
    expect(errors).toEqual([
      { requestId: expect.any(String) as unknown, error: 'the provider does not answer' },
    ]);
  });

  test('the password reset of a seller: the Seller app’s code, and its own account only', async () => {
    const { accountId, email, secret } = await signedUp();
    sent.codes.length = 0;
    // The Master app has no account of this email: the same answer, and no email.
    const staffApp = await call('POST', '/password-reset/code', { body: { email, app: 'master' } });
    await settled();
    expect([staffApp.status, sent.codes.length]).toEqual([200, 0]);
    const asked = await call('POST', '/password-reset/code', { body: { email, app: 'seller' } });
    await settled();
    expect(sent.codes).toEqual([
      expect.objectContaining({ to: email, app: 'seller', purpose: 'passwordReset' }),
    ]);
    const body = {
      challengeId: asked.json?.['challengeId'],
      emailCode: sent.codes[0]?.code,
      password: NEW_PHRASE,
      code: codeNow(secret),
    };
    const wrongApp = await call('POST', '/password-reset', { body: { ...body, app: 'master' } });
    expect(problemOf(wrongApp)?.code).toBe('IDENTITY_CHALLENGE_EXPIRED');
    expect(
      (await call('POST', '/password-reset', { body: { ...body, app: 'seller' } })).status,
    ).toBe(204);
    // The owner's alert says whose app it was: its title is the same for the staff.
    expect(sent.alerts).toEqual([
      expect.objectContaining({
        kind: 'identity.password.reset',
        key: accountId,
        details: { app: 'seller' },
      }),
    ]);
    clock.advance(30 * SECOND);
    expect((await signIn(email, secret, 'seller', NEW_PHRASE)).status).toBe(200);
  });

  test('D-551 rule 5: Master finds a seller by the email, and resets the authenticator with a token for the Seller app', async () => {
    const seller = await signedUp();
    const master = await signIn(OWNER_EMAIL, owner.secret, 'master');
    expect(master.status).toBe(200);
    const cookies = accessOf(master);
    const found = await call('GET', `/sellers?find=${encodeURIComponent(seller.email)}`, {
      cookies,
    });
    const account = await accountOf(seller.email);
    expect(found.json).toEqual({
      sellers: [
        {
          accountId: seller.accountId,
          name: 'Asha Rao',
          email: seller.email,
          joinedAt: account?.createdAt.toISOString(),
          storeRole: null,
          authenticator: true,
        },
      ],
      next: null,
    });

    sent.news.length = 0;
    const stepped = await call('POST', '/step-up', {
      body: { code: codeNow(owner.secret) },
      cookies,
    });
    expect(stepped.status).toBe(200);
    // A customer has no authenticator: nothing to take away, and no setup token (RT-20).
    const customer = await service.accounts.create({
      family: 'customer',
      emailNorm: newEmail(),
      personId: new ObjectId(),
    });
    const refused = await call(
      'POST',
      `/accounts/${customer._id.toHexString()}/authenticator/reset`,
      {
        cookies,
        body: {},
      },
    );
    expect([refused.status, sent.news.length, sent.alerts.length]).toEqual([404, 0, 0]);
    expect(
      await db().collection(SETUP_TOKENS).countDocuments({ accountId: customer._id.toHexString() }),
    ).toBe(0);
    const reset = await call('POST', `/accounts/${seller.accountId}/authenticator/reset`, {
      cookies,
      body: {},
    });
    expect(reset.status).toBe(200);
    clock.advance(30 * SECOND);
    expect(sent.news).toEqual([
      expect.objectContaining({
        accountId: seller.accountId,
        app: 'seller',
        kind: 'authenticatorReset',
      }),
    ]);
    expect(sent.alerts).toEqual([
      expect.objectContaining({
        kind: 'identity.authenticator.reset',
        key: seller.accountId,
        details: { app: 'seller' },
      }),
    ]);

    // A seller's token opens nothing in a staff app; in the Seller app it sets a new one up.
    const token = reset.json?.['setupToken'] as string;
    const inMaster = await call('POST', '/setup/authenticator', { body: { token, app: 'master' } });
    expect(problemOf(inMaster)?.code).toBe('IDENTITY_SETUP_INVALID');
    const started = await call('POST', '/setup/authenticator', { body: { token, app: 'seller' } });
    expect(started.json?.['email']).toBe(seller.email);
    const secret = started.json?.['secret'] as string;
    const last = { token, password: NEW_PHRASE, code: codeNow(secret) };
    const wrongApp = await call('POST', '/setup/finish', { body: { ...last, app: 'admin' } });
    expect(problemOf(wrongApp)?.code).toBe('IDENTITY_SETUP_INVALID');
    expect((await call('POST', '/setup/finish', { body: { ...last, app: 'seller' } })).status).toBe(
      200,
    );
    clock.advance(30 * SECOND);
    expect((await signIn(seller.email, secret, 'seller', NEW_PHRASE)).status).toBe(200);
  });

  test('the sellers’ list is Master’s, the newest first, a page at a time, with no staff on it', async () => {
    const family = 'seller' as const;
    const stamp = randomUUID().slice(0, 8);
    for (let index = 0; index <= SELLERS_PAGE; index += 1) {
      await service.accounts.create({
        family,
        emailNorm: `${stamp}-${String(index)}@example.com`,
        personId: new ObjectId(),
      });
    }
    await service.accounts.create({
      family: 'staff',
      emailNorm: `${stamp}-staff@example.com`,
      personId: new ObjectId(),
    });
    const cookies = accessOf(await signIn(OWNER_EMAIL, owner.secret, 'master'));
    const first = await call('GET', `/sellers?find=${stamp}`, { cookies });
    const page = first.json?.['sellers'] as { email: string; name: string | null }[];
    expect(page).toHaveLength(SELLERS_PAGE);
    expect(page[0]).toMatchObject({
      email: `${stamp}-${String(SELLERS_PAGE)}@example.com`,
      name: null,
    });
    const next = await call(
      'GET',
      `/sellers?find=${stamp}&cursor=${String(first.json?.['next'])}`,
      {
        cookies,
      },
    );
    expect(next.json).toMatchObject({ sellers: [{ email: `${stamp}-0@example.com` }], next: null });

    const seller = await signedUp();
    const own = accessOf(await signIn(seller.email, seller.secret, 'seller'));
    expect((await call('GET', '/sellers', { cookies: own })).status).toBe(403);
    expect((await call('GET', '/sellers')).status).toBe(401);
  });

  /** A signed-up seller, signed in: the cookies of a call of theirs. */
  async function sellerSignedIn() {
    const its = await signedUp();
    const signedInNow = await signIn(its.email, its.secret, 'seller');
    expect(signedInNow.status).toBe(200);
    return { ...its, cookies: accessOf(signedInNow) };
  }
  const consentsOf = (accountId: string) =>
    db()
      .collection<ConsentRecord>(CONSENTS)
      .find({ accountId, way: 'onboarding' }, { projection: { _id: 0 }, sort: { kind: 1 } })
      .toArray();
  const sellerConsents = (accountId: string) => {
    const bound = service.facades.find((one) => one.facade === identityFacade);
    return createFacadeClient(
      identityFacade,
      inProcessTransport(identityFacade, bound?.implementation as never),
    ).sellerConsents({ accountId }, { actor: undefined, requestId: 'catalog-1' });
  };

  test('D-552 rule 6: anyone in the Seller app reads the agreement of now; a seller agrees to it once, with its undertaking', async () => {
    const [text] = POLICY_TEXTS.sellerAgreement;
    const read = await call('GET', '/policies/sellerAgreement');
    expect(read.status).toBe(200);
    expect(read.json).toEqual({
      ...text,
      policy: 'sellerAgreement',
      publishedAt: expect.stringMatching(/^2026-12-29T/) as unknown,
    });
    expect((await call('GET', '/policies/terms')).status).toBe(400);

    const seller = await sellerSignedIn();
    expect(await sellerConsents(seller.accountId)).toEqual({
      agreement: { current: 'v1.0.0', agreed: null },
      noticeAgreed: false,
    });
    const agree = (body: unknown, cookies = seller.cookies) =>
      call('POST', '/policies/sellerAgreement/agree', { body, cookies });
    const body = { version: 'v1.0.0', agreed: true, undertaking: true };

    // Each tick is its own, and nothing is kept of one alone.
    for (const missing of [{ agreed: false }, { undertaking: false }]) {
      expect((await agree({ ...body, ...missing })).status).toBe(400);
    }
    const old = await agree({ ...body, version: 'v0.9.0' });
    expect(old.status).toBe(409);
    expect(problemOf(old)).toMatchObject({
      code: 'IDENTITY_POLICY_CHANGED',
      message: POLICY_CHANGED_MESSAGE,
    });
    expect(await consentsOf(seller.accountId)).toEqual([]);

    const at = clock.now();
    expect((await agree(body)).status).toBe(204);
    clock.advance(MINUTE);
    expect((await agree(body)).status).toBe(204);
    const given = {
      accountId: seller.accountId,
      version: 'v1.0.0',
      app: 'seller',
      way: 'onboarding',
      at,
    };
    expect(await consentsOf(seller.accountId)).toEqual([
      { ...given, kind: 'sellerAgreement' },
      { ...given, kind: 'sellerUndertaking' },
    ]);
    expect(await sellerConsents(seller.accountId)).toEqual({
      agreement: { current: 'v1.0.0', agreed: { version: 'v1.0.0', at: at.toISOString() } },
      noticeAgreed: false,
    });
    // Another seller has agreed to nothing by that.
    const other = await signedUp();
    expect((await sellerConsents(other.accountId)).agreement.agreed).toBeNull();
  });

  test('D-552 rule 7: the notice about a business’s details is agreed to on its own, in the version of now', async () => {
    const seller = await sellerSignedIn();
    const agree = (version: string) =>
      call('POST', '/seller-notice/agree', {
        body: { version, agreed: true },
        cookies: seller.cookies,
      });
    expect(problemOf(await agree('v0.0.1'))?.code).toBe('IDENTITY_POLICY_CHANGED');
    expect((await sellerConsents(seller.accountId)).noticeAgreed).toBe(false);
    expect((await agree(SELLER_NOTICE_VERSION)).status).toBe(204);
    expect((await agree(SELLER_NOTICE_VERSION)).status).toBe(204);
    expect(
      (await consentsOf(seller.accountId)).map(({ kind, version }) => [kind, version]),
    ).toEqual([['sellerNotice', SELLER_NOTICE_VERSION]]);
    expect(await sellerConsents(seller.accountId)).toEqual({
      agreement: { current: 'v1.0.0', agreed: null },
      noticeAgreed: true,
    });
  });

  test('only a seller agrees: no session is a 401, and Master in another app a 403', async () => {
    const body = { version: 'v1.0.0', agreed: true, undertaking: true };
    expect((await call('POST', '/policies/sellerAgreement/agree', { body })).status).toBe(401);
    const master = await signIn(OWNER_EMAIL, owner.secret, 'master');
    expect(master.status).toBe(200);
    const denied = await call('POST', '/policies/sellerAgreement/agree', {
      body,
      cookies: accessOf(master),
    });
    expect(denied.status).toBe(403);
  });

  test('a start writes the versions that are new, and leaves the text that people agreed to', async () => {
    const versions = db().collection<PolicyRecord>(POLICY_VERSIONS);
    const before = await versions.find().toArray();
    const [first] = POLICY_TEXTS.sellerAgreement;
    if (first === undefined) throw new Error('The agreement has no version.');
    const seller = await sellerSignedIn();
    const agree = (version: string) =>
      call('POST', '/policies/sellerAgreement/agree', {
        body: { version, agreed: true, undertaking: true },
        cookies: seller.cookies,
      });
    expect((await agree('v1.0.0')).status).toBe(204);
    clock.advance(MINUTE);
    const second = { ...first, version: 'v1.1.1', title: 'Seller agreement, again' };
    try {
      await seedPolicies(db(), clock, {
        sellerAgreement: [{ ...first, title: 'Edited after it was agreed to' }, second],
      });
      const after = await versions.find({}, { sort: { order: 1 } }).toArray();
      expect(after.map(({ _id, order, title }) => [_id, order, title])).toEqual([
        ['sellerAgreement@v1.0.0', 1, first.title],
        ['sellerAgreement@v1.1.1', 2, second.title],
      ]);
      expect(after[0]).toEqual(before[0]);
      expect(after[1]?.publishedAt).toEqual(clock.now());
      // What they agreed to stays, and is not the one of now any more.
      expect((await sellerConsents(seller.accountId)).agreement).toMatchObject({
        current: 'v1.1.1',
        agreed: { version: 'v1.0.0' },
      });
      expect((await agree('v1.0.0')).status).toBe(409);
      expect((await agree('v1.1.1')).status).toBe(204);
      expect((await sellerConsents(seller.accountId)).agreement).toMatchObject({
        current: 'v1.1.1',
        agreed: { version: 'v1.1.1' },
      });
      expect(await consentsOf(seller.accountId)).toHaveLength(4);
    } finally {
      await versions.deleteOne({ _id: 'sellerAgreement@v1.1.1' });
    }
  });

  test('the records of a sign-up go by themselves, and hold no code and no email outside their own', async () => {
    const indexes = await db().collection(SIGN_UPS).indexes();
    expect(indexes.map((index) => index.name)).toContain('expiresAt_ttl');
    const email = newEmail();
    await allow(email);
    const its = await begun(email);
    const codes = JSON.stringify(await db().collection(CODES).find({}).toArray());
    const counts = JSON.stringify(await db().collection(CODE_COUNTS).find({}).toArray());
    const devices = JSON.stringify(await db().collection(DEVICES).find({}).toArray());
    for (const text of [codes, counts, devices]) expect(text).not.toContain(email);
    expect(codes).not.toContain(`"${its.code}"`);
    expect(HOUR).toBeGreaterThan(SIGN_UP_FINISH_MINUTES * MINUTE);
  });
});
