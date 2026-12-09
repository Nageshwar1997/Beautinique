import { randomUUID } from 'node:crypto';

import { createBlindIndex, createCodeHasher, type Keyring } from '@beautinique/backend-crypto';
import {
  createDispatcher,
  createOutbox,
  type DeliveryTransport,
  type Dispatcher,
} from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import {
  bindFacade,
  createServerKit,
  type FacadeResolver,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { auditFacade } from '@beautinique/service-audit/facade';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';

import { createAccounts, type Accounts } from './accounts.ts';
import { createAllowlist, type Allowlist, type AllowlistEntry } from './allowlist.ts';
import { browserOf } from './browser.ts';
import { createCodeLimiter, createCodes, type Codes } from './codes.ts';
import { identityCollections } from './collections.ts';
import type { IdentityKeys } from './config.ts';
import { createCredentials, type Credentials } from './credentials.ts';
import { createDevices, type Devices } from './devices.ts';
import { identityFacade } from './facade.ts';
import { fakeLeakCheck, hibpLeakCheck, type LeakCheck } from './leak-check.ts';
import { createLockout, type Lockout, type LockedEvent } from './lockout.ts';
import type { IdentityLogger } from './logger.ts';
import { sleep as realSleep, type Sleep } from './pace.ts';
import { createPasswordReset } from './reset.ts';
import { BROWSER_MAX, identityRegistrations, type RequestPlace } from './routes.ts';
import { createSessions, type GrantSource, type SessionRecord, type Sessions } from './sessions.ts';
import {
  DEFAULT_CODE_LIMITS,
  DEFAULT_LOCK_RULES,
  type CodeLimits,
  type LockRules,
} from './settings.ts';
import { createSignIn, type SignIn } from './sign-in.ts';
import { createTokenSigner } from './tokens.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const IDENTITY_POOL_SIZE = 3;

/** The fake that the leak check names while it is the fixed list: never live (SR-102). */
export const LEAK_CHECK_FAKE = 'identity:leakCheck';

/** Who takes identity's events: audit keeps its audited actions (D-486 rule 2). */
export const IDENTITY_SUBSCRIPTIONS = Object.freeze({ 'identity.audit.recorded': ['audit'] });

export interface IdentityServiceOptions {
  /** The app user's client: its data only. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  /** The `blind` keyring: the codes' hashes and the counts' keys. */
  blindKeys: Keyring;
  leakCheck: LeakCheck;
  clock: Clock;
  logger: IdentityLogger;
  /** Who asks a route: the gateway's checked session (its ST-3); `undefined` is a 401. */
  actorOf: ServerKitOptions['actorOf'];
  /** Told of every 403 of a signed-in actor, so audit keeps it (D-486 rule 5). */
  onDenied?: ServerKitOptions['onDenied'];
  /** The clients of notify's and audit's facades. */
  facades: FacadeResolver;
  /** How the dispatcher reaches audit's inbox (D-486 rule 2). */
  delivery: DeliveryTransport;
  /** The numbers now: the settings' defaults until their store is there. */
  lockRules?: () => LockRules;
  codeLimits?: () => CodeLimits;
  /** The grants of an account: Master's roles in ST-4, the others in ST-5; none until then. */
  grants?: GrantSource;
  /** The uniform answer's wait (SR-019); the tests give one with no real time. */
  sleep?: Sleep;
  /** This process, for the dispatcher's lease. */
  instance?: string;
}

export interface IdentityService extends ServiceModule {
  readonly accounts: Accounts;
  readonly allowlist: Allowlist;
  readonly credentials: Credentials;
  readonly lockout: Lockout;
  readonly codes: Codes;
  readonly signIn: SignIn;
  readonly devices: Devices;
  readonly sessions: Sessions;
}

/**
 * The identity service (docs/tasks/08-identity/TASK.md §3.9, §3.10; D-488, D-489): the accounts
 * and notify's resolver, the allowlist with its audit events, the passwords, the sign-in lock and
 * the codes with their limits, the first steps of a staff password reset and sign-in, and the
 * sessions with their tokens and the gateway's check. At start the release step makes its schema
 * with the release user, and the dispatcher starts.
 */
export function createIdentityService(options: IdentityServiceOptions): IdentityService {
  const { client, releaseClient, dbName, clock, logger } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const notify = options.facades(notifyFacade);
  const audit = options.facades(auditFacade);
  const outbox = createOutbox({
    service: 'identity',
    subscriptions: IDENTITY_SUBSCRIPTIONS,
    clock,
  });
  const dispatcher: Dispatcher = createDispatcher({
    db,
    clock,
    owner: instance,
    subscriptions: IDENTITY_SUBSCRIPTIONS,
    transport: options.delivery,
    logger,
  });
  const accounts = createAccounts(db, clock);
  const allowlist = createAllowlist({ client, db, clock, outbox });
  const credentials = createCredentials(db, clock, options.leakCheck);
  const hasher = createCodeHasher({ service: 'identity', keys: options.blindKeys });
  const codes = createCodes({ db, clock, hasher });
  const limiter = createCodeLimiter({
    db,
    clock,
    blind: createBlindIndex({ service: 'identity', keys: options.blindKeys }),
    limits: options.codeLimits ?? (() => DEFAULT_CODE_LIMITS),
  });
  const sleep = options.sleep ?? realSleep;
  const call = () => ({ actor: undefined, requestId: `identity-${randomUUID()}` });

  // A lock is a security event and the owner's alert (D-182, SR-014), written before the answer.
  const onLocked = async (lock: LockedEvent): Promise<void> => {
    await audit.recordSecurity(
      {
        kind: 'identity.signIn.locked',
        accountId: lock.accountId,
        personId: null,
        app: null,
        sessionId: null,
        ip: lock.network,
        browser: null,
        requestId: null,
        at: clock.now().toISOString(),
      },
      call(),
    );
    await notify.raiseAlert(
      {
        kind: 'identity.signIn.locked',
        service: 'identity',
        key: `${lock.scope}:${lock.accountId}`,
        details: { scope: lock.scope },
      },
      call(),
    );
  };
  const lockout = createLockout({
    db,
    clock,
    rules: options.lockRules ?? (() => DEFAULT_LOCK_RULES),
    onLocked,
    // One alert for every spray within the hour: the network is the owner's to find in audit.
    onSpray: async () => {
      await notify.raiseAlert({ kind: 'identity.signIn.spray', service: 'identity' }, call());
    },
  });
  const reset = createPasswordReset({
    allowlist,
    accounts,
    codes,
    limiter,
    notify,
    clock,
    sleep,
  });
  const signIn = createSignIn({ db, allowlist, accounts, credentials, lockout, clock, sleep });
  const signer = createTokenSigner(clock);
  const devices = createDevices(db, clock);
  const sessions = createSessions({
    db,
    clock,
    signer,
    grants: options.grants ?? (() => Promise.resolve([])),
    // The MAC's part of `c1.<keyId>.<mac>`: 32 bytes in base64url, like a random secret.
    nextSecret: (sessionId, secret, salt) => {
      const hashed = hasher.hash(`${secret}.${salt}`, { purpose: 'refresh_next', ref: sessionId });
      return hashed.slice(hashed.lastIndexOf('.') + 1);
    },
  });

  // A refresh token used again (SR-028): a security event, and an email to the account.
  const onReused = async (session: SessionRecord, place: RequestPlace): Promise<void> => {
    const at = clock.now().toISOString();
    await audit.recordSecurity(
      {
        kind: 'identity.session.reused',
        accountId: session.accountId,
        personId: session.personId,
        app: session.app,
        sessionId: session._id.toHexString(),
        ip: place.ip === '' ? null : place.ip,
        browser:
          place.userAgent === null || place.userAgent === ''
            ? null
            : place.userAgent.slice(0, BROWSER_MAX),
        requestId: place.requestId,
        at,
      },
      call(),
    );
    await notify.sendSecurity(
      {
        accountId: session.accountId,
        app: session.app,
        kind: 'sessionReused',
        at,
        browser: browserOf(place.userAgent),
      },
      call(),
    );
  };

  // The emails an entry let in that no entry lets in now: their sessions end (D-489).
  const onRemoved = async (entry: AllowlistEntry): Promise<void> => {
    const letIn = await accounts.letInBy(entry);
    const still = await Promise.all(letIn.map((account) => allowlist.isAllowed(account.emailNorm)));
    const out = letIn
      .filter((_, index) => still[index] !== true)
      .map((account) => account.accountId);
    await sessions.endAllOf(out, 'allowlist');
  };

  const kit = createServerKit({
    clock,
    logger,
    actorOf: options.actorOf,
    ...(options.onDenied === undefined ? {} : { onDenied: options.onDenied }),
  });
  let started = false;

  return {
    service: 'identity',
    router: kit.router(
      'identity',
      identityRegistrations({
        kit,
        allowlist,
        reset,
        signIn,
        sessions,
        devices,
        onReused,
        onRemoved,
      }),
    ),
    facades: [
      bindFacade(identityFacade, {
        emailOf: async ({ accountId }) => (await accounts.emailOf(accountId)) ?? null,
        authenticate: (input) => sessions.authenticate(input),
      }),
    ],
    calls: ['notify', 'audit'],
    readiness: [
      {
        name: 'mongo:identity',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:identity', check: () => Promise.resolve(started) },
      { name: 'identity:keys', check: () => Promise.resolve(signer.works()) },
    ],
    fakes: options.leakCheck.name === 'fake' ? [LEAK_CHECK_FAKE] : [],
    accounts,
    allowlist,
    credentials,
    lockout,
    codes,
    signIn,
    devices,
    sessions,
    async start() {
      try {
        const released = await releaseSchema(releaseClient.db(dbName), identityCollections, {
          clock,
          owner: instance,
        });
        if (released.kind === 'ran') {
          logger.info({ changes: released.changes }, 'The identity schema was released.');
        }
      } finally {
        await releaseClient.close();
      }
      dispatcher.start();
      started = true;
    },
    async stop() {
      if (started) await dispatcher.stop();
      started = false;
      await releaseClient.close();
      await client.close();
    },
  };
}

export interface OpenIdentityDeps {
  clock: Clock;
  logger: IdentityLogger;
  actorOf: ServerKitOptions['actorOf'];
  onDenied?: ServerKitOptions['onDenied'];
  facades: FacadeResolver;
  delivery: DeliveryTransport;
}

/** The leak check of the config: HIBP live, the fixed list on the laptop and in tests (D-488). */
export function leakCheckOf(config: IdentityKeys): LeakCheck {
  return config.IDENTITY_LEAK_CHECK === 'hibp' ? hibpLeakCheck() : fakeLeakCheck();
}

/** The service with its own clients of its cluster, from its config. */
export function openIdentityService(config: IdentityKeys, deps: OpenIdentityDeps): IdentityService {
  const client = createMongoClient({
    uri: config.IDENTITY_MONGO_URI,
    appName: 'bq-identity',
    maxPoolSize: IDENTITY_POOL_SIZE,
  });
  const releaseClient = createMongoClient({
    uri: config.IDENTITY_RELEASE_MONGO_URI,
    appName: 'bq-identity-release',
    maxPoolSize: 1,
  });
  return createIdentityService({
    ...deps,
    client,
    releaseClient,
    dbName: config.IDENTITY_MONGO_DB,
    blindKeys: config.IDENTITY_BLIND_KEYS,
    leakCheck: leakCheckOf(config),
  });
}
