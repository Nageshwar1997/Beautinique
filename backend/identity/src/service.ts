import { randomUUID } from 'node:crypto';

import {
  createBlindIndex,
  createCodeHasher,
  createFieldCipher,
  type Keyring,
  type SealingKey,
} from '@beautinique/backend-crypto';
import {
  createDispatcher,
  createKillSwitches,
  createOutbox,
  createSettings,
  createTicker,
  openDeadLetters,
  killSwitchesFacadeOf,
  killSwitchesImplementation,
  outboxAgeSeconds,
  settingsFacadeOf,
  settingsImplementation,
  type Alert,
  type DeliveryTransport,
  type Dispatcher,
  type KillSwitches,
  type Settings,
  type Ticker,
  opsFacadeOf,
  opsImplementation,
} from '@beautinique/backend-events';
import { createMongoClient, releaseSchema, watchPoolWait } from '@beautinique/backend-mongo';
import {
  bindFacade,
  browserOf,
  createServerKit,
  type FacadeResolver,
  type ServerKitOptions,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { auditFacade } from '@beautinique/service-audit/facade';
import { logisticsFacade } from '@beautinique/service-logistics/facade';
import { notifyFacade } from '@beautinique/service-notify/facade';
import type { Clock } from '@beautinique/shared-clock';
import {
  baseRoleOf,
  identityAuditActions,
  identityKillSwitches,
  STAFF_ROLE_APPS,
} from '@beautinique/shared-contracts';
import type { MongoClient } from 'mongodb';

import { createAccounts, type Accounts } from './accounts.ts';
import { createAllowlist, type Allowlist } from './allowlist.ts';
import { createAreaStaff } from './area-staff.ts';
import { contextOf } from './audit-trail.ts';
import {
  createAuthenticatorFlows,
  type AuthenticatorFlows,
  type NotifyClient,
} from './authenticator-flows.ts';
import { createEndAll } from './end-all.ts';
import { createAuthenticators, type Authenticators } from './authenticators.ts';
import { closedEmailOf } from './closed-accounts.ts';
import { createClosing, storeRolesEndedJob, type Closing } from './closing.ts';
import { createCodeLimiter, createCodes, type Codes } from './codes.ts';
import { identityCollections } from './collections.ts';
import type { IdentityKeys } from './config.ts';
import { createCredentials, type Credentials } from './credentials.ts';
import { createDevices, type Devices } from './devices.ts';
import { identityFacade } from './facade.ts';
import {
  createGrants,
  endingId,
  grantsEndingJob,
  lastDayOf,
  masterEndingJob,
  ownGrantsOf,
  seedRoles,
  type Grants,
} from './grants.ts';
import { createIdentityInbox } from './inbox.ts';
import { createInvites, type Invites } from './invites.ts';
import { createConsents } from './consents.ts';
import { fakeLeakCheck, hibpLeakCheck, type LeakCheck } from './leak-check.ts';
import { createPolicies, seedPolicies } from './policies.ts';
import { createKnownBrowsers } from './known-browsers.ts';
import { createLockout, type Lockout, type LockedEvent } from './lockout.ts';
import type { IdentityLogger } from './logger.ts';
import { createMyDevices } from './my-devices.ts';
import { sleep as realSleep, type Sleep } from './pace.ts';
import { createOwnAuthenticator } from './own-authenticator.ts';
import { createPasswordReset } from './reset.ts';
import { BROWSER_MAX, identityRegistrations, type RequestPlace } from './routes.ts';
import { createSessionCache, noSessionCache, type CacheClient } from './session-cache.ts';
import { createSellers } from './sellers.ts';
import { createSetup, type Setup } from './setup.ts';
import { createSessions, type GrantSource, type SessionRecord, type Sessions } from './sessions.ts';
import {
  codeLimitsOf,
  IDENTITY_SETTINGS,
  lockRulesOf,
  storeStaffLimitsOf,
  type CodeLimits,
  type LockRules,
} from './settings.ts';
import { createSignIn, type SignIn, type SignInTried } from './sign-in.ts';
import { createSignUp } from './sign-up.ts';
import { createStaffPlaces } from './staff-places.ts';
import { createStaffWatch } from './staff-watch.ts';
import { createStaff, placeText, roleTextOf, type Staff } from './staff.ts';
import { createStoreStaff, storeRolesEndingJob, type StoreStaff } from './store-staff.ts';
import { createSubRoles } from './sub-roles.ts';
import { createTokenSigner } from './tokens.ts';

/** A small pool: the one process holds a client for each of the services' clusters (D-479). */
export const IDENTITY_POOL_SIZE = 3;

/** The fake that the leak check names while it is the fixed list: never live (SR-102). */
export const LEAK_CHECK_FAKE = 'identity:leakCheck';

/**
 * Who takes identity's events: audit keeps its audited actions (D-486 rule 2), and notify tells an
 * Account Owner of a role in their store that ends soon (D-554 rule 8). A closed account is news to
 * everyone who keeps something of a seller, and to identity's own session cache (rule 12).
 */
export const IDENTITY_SUBSCRIPTIONS = Object.freeze({
  'identity.audit.recorded': ['audit'],
  'identity.storeRole.ending': ['notify'],
  'identity.account.erased': ['identity', 'catalog', 'media', 'notify'],
});

/** How long a sign-in waits for its news (a security event, an alert): its answer goes out even if not. */
export const SIGN_IN_EVENT_WAIT_MS = 2_000;

export interface IdentityServiceOptions {
  /** The app user's client: its data only. */
  client: MongoClient;
  /** The release user's client, for the schema at start only (docs/ARCHITECTURE.md §10.4 rule 5). */
  releaseClient: MongoClient;
  dbName: string;
  /** The `blind` keyring: the codes' hashes and the counts' keys. */
  blindKeys: Keyring;
  /** The `field` keyring: the authenticators' secrets (Q-416). */
  fieldKeys: Keyring;
  /** The public key of the legal hold's sealed copies (D-399). */
  holdKey: SealingKey;
  leakCheck: LeakCheck;
  clock: Clock;
  logger: IdentityLogger;
  /** Who asks a route: the gateway's checked session (its ST-3); `undefined` is a 401. */
  actorOf: ServerKitOptions['actorOf'];
  /** Told of every 403 of a signed-in actor, so audit keeps it (D-486 rule 5). */
  onDenied?: ServerKitOptions['onDenied'];
  /** The clients of notify's, audit's and logistics' facades. */
  facades: FacadeResolver;
  /** How the dispatcher reaches audit's inbox (D-486 rule 2). */
  delivery: DeliveryTransport;
  /** The ops alerts of the daily job's timers (a timer that failed). */
  alert: Alert;
  /** The numbers now: its settings' copy (D-522), unless a test gives its own. */
  lockRules?: () => LockRules;
  codeLimits?: () => CodeLimits;
  /**
   * The grants of an account; its family's own and the `grants` collection's when not given (the
   * tests give their own).
   */
  grants?: GrantSource;
  /** The uniform answer's wait (SR-019); the tests give one with no real time. */
  sleep?: Sleep;
  /** This process, for the dispatcher's lease. */
  instance?: string;
  /** The ticker's waits; the tests give short ones. */
  tickMs?: number;
  bootDelayMs?: number;
  /**
   * The Valkey of the process, for the fast cache of the checked sessions (D-492, TASK 08 §3.12);
   * without it every check reads the database.
   */
  cacheClient?: CacheClient;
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
  readonly authenticators: Authenticators;
  readonly setup: Setup;
  readonly grants: Grants;
  readonly staff: Staff;
  readonly invites: Invites;
  readonly storeStaff: StoreStaff;
  readonly closing: Closing;
  readonly flows: AuthenticatorFlows;
  /** Its kill switches: sign-ups (SR-009, D-551). */
  readonly killSwitches: KillSwitches;
  /** Its settings, which Master changes (D-522): the process's copy and the store. */
  readonly settings: Settings;
  /** One tick of the daily job's timers (the tests). */
  tick(): Promise<void>;
}

/**
 * The identity service (docs/tasks/08-identity/TASK.md §3.9 to §3.11; D-488, D-489, D-491): the
 * accounts and notify's resolver, the allowlist with its audit events, the passwords, the sign-in
 * lock and the codes with their limits, a password reset and sign-in with the authenticator, a
 * seller's sign-up with its consents and its kill switch (D-551), a seller's own staff (D-554), the setup tokens, the step-up and the recovery codes, Master's role and grants, and the sessions
 * with their tokens and the gateway's check. At start the release step makes its schema with the
 * release user and writes the system roles and the policies; then the dispatcher and the daily job's ticker start.
 */
export function createIdentityService(options: IdentityServiceOptions): IdentityService {
  const { client, releaseClient, dbName, clock, logger } = options;
  const instance = options.instance ?? randomUUID();
  const db = client.db(dbName);
  const poolWait = watchPoolWait(client);
  const notify = options.facades(notifyFacade);
  const audit = options.facades(auditFacade);
  const logistics = options.facades(logisticsFacade);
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
  const settings = createSettings({
    service: 'identity',
    client,
    db,
    clock,
    outbox,
    audit: identityAuditActions,
    settings: IDENTITY_SETTINGS,
    logger,
  });
  const killSwitches = createKillSwitches({
    service: 'identity',
    client,
    db,
    clock,
    outbox,
    audit: identityAuditActions,
    switches: Object.values(identityKillSwitches),
  });
  const accounts = createAccounts(db, clock);
  const allowlist = createAllowlist({ client, db, clock, accounts, outbox });
  const credentials = createCredentials(db, clock, options.leakCheck);
  const hasher = createCodeHasher({ service: 'identity', keys: options.blindKeys });
  const codes = createCodes({ db, clock, hasher });
  const blind = createBlindIndex({ service: 'identity', keys: options.blindKeys });
  const limiter = createCodeLimiter({
    db,
    clock,
    blind,
    limits: options.codeLimits ?? (() => codeLimitsOf(settings)),
  });
  const sleep = options.sleep ?? realSleep;
  const call = () => ({ actor: undefined, requestId: `identity-${randomUUID()}` });

  // News of a change that is made already: an email, an alert or a security event. One that does
  // not go is logged and stops neither the answer nor the news after it; the change stands.
  const told = async (news: string, requestId: string, send: () => Promise<unknown>) => {
    try {
      await send();
    } catch (error) {
      // Only the message: the error's details could carry what was sent (SR-077).
      logger.error(
        { news, requestId, error: error instanceof Error ? error.message : String(error) },
        'News of a change that was made did not go.',
      );
    }
    return null;
  };
  // A sign-in's news go before its answer, like a denied call (D-486): a slow or silent service holds
  // the answer no longer than this, and the news itself goes on.
  const inTime = async (...news: Promise<unknown>[]): Promise<void> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(news),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, SIGN_IN_EVENT_WAIT_MS);
      }),
    ]);
    clearTimeout(timer);
  };
  const recordSecurity = (...[event, context]: Parameters<typeof audit.recordSecurity>) =>
    told(event.kind, context.requestId, () => audit.recordSecurity(event, context));
  // What every step tells the account and the owner with. The daily job alone calls `notify`
  // itself: when its alert does not go, the ticker tries the job again.
  const news: NotifyClient = {
    ...notify,
    sendSecurity: (input, context) =>
      told(input.kind, context.requestId, () => notify.sendSecurity(input, context)),
    raiseAlert: (input, context) =>
      told(input.kind, context.requestId, () => notify.raiseAlert(input, context)),
  };
  const authenticators = createAuthenticators({
    db,
    clock,
    fields: createFieldCipher({ service: 'identity', keys: options.fieldKeys }),
    hasher,
  });
  const grants = createGrants(db, clock);
  const grantsOf: GrantSource =
    options.grants ??
    (async (accountId, family) =>
      family === 'seller'
        ? grants.ofSeller(accountId)
        : [...ownGrantsOf(family), ...(await grants.of(accountId))]);

  // A lock is a security event and the owner's alert (D-182, SR-014).
  const onLocked = (lock: LockedEvent): Promise<void> =>
    inTime(
      recordSecurity(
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
      ),
      news.raiseAlert(
        {
          kind: 'identity.signIn.locked',
          service: 'identity',
          key: `${lock.scope}:${lock.accountId}`,
          details: { scope: lock.scope },
        },
        call(),
      ),
    );
  const lockout = createLockout({
    db,
    clock,
    rules: options.lockRules ?? (() => lockRulesOf(settings)),
    onLocked,
    // One alert for every spray within the hour: the network is the owner's to find in audit.
    onSpray: () =>
      inTime(news.raiseAlert({ kind: 'identity.signIn.spray', service: 'identity' }, call())),
  });
  const signer = createTokenSigner(clock);
  const devices = createDevices(db, clock);
  const sessions = createSessions({
    db,
    clock,
    signer,
    cache:
      options.cacheClient === undefined
        ? noSessionCache
        : createSessionCache({
            client: options.cacheClient,
            clock,
            onFailure: (error) => {
              logger.warn(
                { err: error },
                'Valkey did not take a session mark: the session cache is left alone for a minute.',
              );
            },
          }),
    grants: grantsOf,
    // The MAC's part of `c1.<keyId>.<mac>`: 32 bytes in base64url, like a random secret.
    nextSecret: (sessionId, secret, salt) => {
      const hashed = hasher.hash(`${secret}.${salt}`, { purpose: 'refresh_next', ref: sessionId });
      return hashed.slice(hashed.lastIndexOf('.') + 1);
    },
    // The whole `c1.<keyId>.<mac>`: a seal is good for as long as its key is in the keyring.
    seal: {
      of: (sessionId, secret) => hasher.hash(secret, { purpose: 'refresh_seal', ref: sessionId }),
      isGood: (sessionId, secret, seal) =>
        hasher.verify(secret, seal, { purpose: 'refresh_seal', ref: sessionId }),
    },
  });
  // The events that change an account here (D-553 rule 7, D-554 rule 12).
  const events = createIdentityInbox({
    client,
    db,
    clock,
    accounts,
    grants,
    sessions,
    outbox,
    logger,
    alert: options.alert,
  });
  const subRoles = createSubRoles({ client, db, clock, sessions, outbox });
  const places = createStaffPlaces(logistics, logger);
  const invites = createInvites({
    client,
    db,
    clock,
    accounts,
    allowlist,
    grants,
    credentials,
    authenticators,
    places,
    subRoles,
    outbox,
    // An invite's email tells whether it went: its list says so (D-545).
    notify: { sendCode: notify.sendCode, raiseAlert: news.raiseAlert },
    onNotSent: (requestId, error) => {
      logger.error(
        { requestId, error: error instanceof Error ? error.message : String(error) },
        'The email of an invite did not go: it is sent again from the staff page.',
      );
    },
  });
  const refuseIfPaused = () => killSwitches.refuseIfOn(identityKillSwitches.signUps);
  const browsers = createKnownBrowsers(db, clock);
  const storeStaff = createStoreStaff({
    client,
    db,
    clock,
    accounts,
    allowlist,
    grants,
    credentials,
    authenticators,
    sessions,
    outbox,
    notify: { sendCode: notify.sendCode },
    limits: () => storeStaffLimitsOf(settings),
    refuseIfPaused,
    onNotSent: (requestId, error) => {
      logger.error(
        { requestId, error: error instanceof Error ? error.message : String(error) },
        "The email of a store's invite did not go: it is sent again from the store's staff page.",
      );
    },
  });
  const setup = createSetup({
    client,
    db,
    clock,
    accounts,
    credentials,
    authenticators,
    lockout,
    outbox,
    invites,
    storeStaff,
  });
  const reset = createPasswordReset({
    client,
    db,
    allowlist,
    accounts,
    codes,
    blind,
    limiter,
    credentials,
    authenticators,
    storeStaff,
    browsers,
    lockout,
    sessions,
    outbox,
    notify: news,
    clock,
    sleep,
    logger,
  });
  const signUp = createSignUp({
    client,
    db,
    clock,
    allowlist,
    accounts,
    codes,
    blind,
    limiter,
    credentials,
    authenticators,
    outbox,
    notify: { sendCode: notify.sendCode, sendSecurity: notify.sendSecurity },
    refuseIfPaused,
    sleep,
    logger,
  });
  // For an account and for an unknown email alike (SR-019).
  const onTried = (tried: SignInTried, place: RequestPlace): Promise<void> => {
    const { ip, browser, requestId } = contextOf(place, null);
    const at = clock.now().toISOString();
    return inTime(
      recordSecurity({ ...tried, ip, browser, requestId, at }, { actor: undefined, requestId }),
    );
  };
  // The account's security email of a step of its own (D-491).
  const tell = async (
    accountId: string,
    app: SessionRecord['app'],
    kind: 'authenticatorAdded' | 'recoveryCodeUsed',
    place: RequestPlace,
  ): Promise<void> => {
    await news.sendSecurity(
      {
        accountId,
        app,
        kind,
        at: clock.now().toISOString(),
        browser: browserOf(place.userAgent),
      },
      { actor: undefined, requestId: place.requestId },
    );
  };
  const signIn = createSignIn({
    client,
    db,
    allowlist,
    accounts,
    credentials,
    lockout,
    authenticators,
    sessions,
    grants: grantsOf,
    storeStaff,
    browsers,
    codes,
    limiter,
    // A code of a sign-in that does not go is said at once: its password was right.
    notify: { sendCode: notify.sendCode },
    outbox,
    onTried,
    onRecoveryCodeUsed: (accountId, app, place) =>
      inTime(tell(accountId, app, 'recoveryCodeUsed', place)),
    clock,
    sleep,
  });
  const flows = createAuthenticatorFlows({
    client,
    db,
    clock,
    accounts,
    grants,
    authenticators,
    sessions,
    lockout,
    outbox,
    notify: news,
  });
  const ownAuthenticator = createOwnAuthenticator({
    client,
    db,
    clock,
    accounts,
    credentials,
    authenticators,
    lockout,
    sessions,
    storeStaff,
    outbox,
  });
  const endAll = createEndAll({ client, db, clock, sessions, outbox, notify: news });
  const myDevices = createMyDevices({ client, db, clock, sessions, outbox });
  const staffWatch = createStaffWatch({ clock, accounts, grants, places });
  const areaStaff = createAreaStaff(grants);
  const staff = createStaff({
    client,
    db,
    clock,
    accounts,
    grants,
    sessions,
    places,
    subRoles,
    outbox,
    notify: news,
  });

  const closing = createClosing({ client, db, clock, outbox, holdKey: options.holdKey });

  const dailyJobs = [
    masterEndingJob(grants, clock, async (grant) => {
      await notify.raiseAlert(
        {
          kind: 'identity.master.ending',
          service: 'identity',
          key: grant._id.toHexString(),
          details: { validUntil: grant.validUntil.toISOString() },
        },
        call(),
      );
    }),
    grantsEndingJob(grants, async (grant, day) => {
      const { view } = (await places.known([grant.scope], call()))(grant.scope);
      const subRoleOf = await subRoles.among([grant.role]);
      await notify.sendSecurity(
        {
          id: endingId(grant, day),
          accountId: grant.accountId,
          app: STAFF_ROLE_APPS[baseRoleOf(grant.role)][0],
          kind: 'roleEnding',
          at: grant.validUntil.toISOString(),
          place:
            view === null
              ? 'All of India'
              : [view.name, view.within].filter((part) => part !== '').join(', '),
        },
        call(),
      );
      await notify.raiseAlert(
        {
          kind: 'identity.grant.ending',
          service: 'identity',
          key: grant._id.toHexString(),
          details: {
            accountId: grant.accountId,
            role: roleTextOf(grant.role, subRoleOf(grant.role)),
            place: placeText(grant.scope),
            lastDay: lastDayOf(grant.validUntil),
          },
        },
        call(),
      );
    }),
    storeRolesEndingJob(storeStaff, async (grant, day) => {
      const context = call();
      await notify.sendSecurity(
        {
          id: endingId(grant, day),
          accountId: grant.accountId,
          app: 'seller',
          kind: 'roleEnding',
          at: grant.validUntil.toISOString(),
        },
        context,
      );
      await storeStaff.reminded(grant, context.requestId);
    }),
    storeRolesEndedJob(closing, () => call().requestId),
  ];
  let ticker: Ticker | undefined;

  // A refresh token used again (SR-028): a security event, an email to the account and the owner's
  // alert (SR-078), one for an account however often its copies come back.
  const onReused = async (session: SessionRecord, place: RequestPlace): Promise<void> => {
    const at = clock.now().toISOString();
    await recordSecurity(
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
    await news.sendSecurity(
      {
        accountId: session.accountId,
        app: session.app,
        kind: 'sessionReused',
        at,
        browser: browserOf(place.userAgent),
      },
      call(),
    );
    await news.raiseAlert(
      { kind: 'identity.session.reused', service: 'identity', key: session.accountId },
      call(),
    );
  };

  const policies = createPolicies(db);
  const consents = createConsents({ client, db, clock, policies });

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
        clock,
        accounts,
        allowlist,
        reset,
        signIn,
        signUp,
        signUpsPaused: async () =>
          (await killSwitches.isOn(identityKillSwitches.signUps))
            ? identityKillSwitches.signUps.message
            : null,
        sellers: createSellers({ accounts, authenticators, storeStaff }),
        policies,
        consents,
        sessions,
        devices,
        setup,
        flows,
        ownAuthenticator,
        storeStaff,
        endAll,
        myDevices,
        staff,
        staffWatch,
        invites,
        subRoles,
        onReused,
        // The browser gets no more news of who signed out (SR-074). The sign-out stands without it:
        // notify asks which sessions are live before every push.
        onSignedOut: async (sessionId) => {
          await notify.forgetPush({ sessionId }, call()).catch((error: unknown) => {
            logger.warn({ err: error }, "A signed-out browser's push was not taken away yet.");
          });
        },
        onEnrolled: (accountId, app, place) => tell(accountId, app, 'authenticatorAdded', place),
      }),
    ),
    facades: [
      bindFacade(identityFacade, {
        // A closed account's last email, which tells of it, still finds its way for a few days.
        emailOf: async ({ accountId }) =>
          (await accounts.emailOf(accountId)) ??
          (await closedEmailOf(db, clock, accountId)) ??
          null,
        authenticate: (input) => sessions.authenticate(input),
        liveSessions: ({ sessionIds }) => sessions.liveOf(sessionIds),
        areaStaff: ({ places: asked }) => areaStaff(asked),
        sellerConsents: ({ accountId }) => consents.ofSeller(accountId),
        isStoreStaff: ({ personId }) => storeStaff.isStaff(personId),
      }),
      // Its part of the owner's ops page, which only the gateway asks for (D-508).
      bindFacade(
        opsFacadeOf('identity'),
        opsImplementation({
          service: 'identity',
          db,
          clock,
          timers: dailyJobs,
          ticker: () => ticker,
          outbox: true,
        }),
      ),
      // Its kill switches, which only the gateway asks for (D-521).
      bindFacade(killSwitchesFacadeOf('identity'), killSwitchesImplementation(killSwitches)),
      // Its settings on Master's page, which only the gateway asks for (D-522).
      bindFacade(settingsFacadeOf('identity'), settingsImplementation(settings)),
    ],
    calls: ['notify', 'audit', 'logistics'],
    readiness: [
      {
        name: 'mongo:identity',
        check: async () => (await db.command({ ping: 1 }))['ok'] === 1,
      },
      { name: 'dispatcher:identity', check: () => Promise.resolve(started) },
      { name: 'identity:keys', check: () => Promise.resolve(signer.works()) },
      { name: 'ticker:identity', check: () => Promise.resolve(ticker !== undefined) },
    ],
    fakes: options.leakCheck.name === 'fake' ? [LEAK_CHECK_FAKE] : [],
    inboxes: [events],
    // Its part of the ops snapshot: its outbox's age, its dead letters and its pool's longest wait
    // (D-494).
    probe: async () => ({
      outboxAgeSeconds: await outboxAgeSeconds(db, clock.now()),
      deadLetters: await openDeadLetters(db),
      dbPoolWaitMs: poolWait.take(),
    }),
    accounts,
    allowlist,
    credentials,
    lockout,
    codes,
    signIn,
    devices,
    sessions,
    authenticators,
    setup,
    grants,
    staff,
    invites,
    storeStaff,
    closing,
    flows,
    killSwitches,
    settings,
    async tick() {
      if (ticker === undefined) throw new Error('The identity service has not started.');
      await ticker.tick();
    },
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
      await seedRoles(db);
      await seedPolicies(db, clock);
      await settings.start();
      dispatcher.start();
      started = true;
      ticker = createTicker({
        client,
        db,
        clock,
        owner: instance,
        service: 'identity',
        handlers: dailyJobs,
        logger,
        alert: options.alert,
        ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
        ...(options.bootDelayMs === undefined ? {} : { bootDelayMs: options.bootDelayMs }),
      });
      ticker.start();
    },
    async stop() {
      const running = ticker;
      ticker = undefined;
      await running?.stop();
      settings.stop();
      if (started) await dispatcher.stop();
      started = false;
      poolWait.stop();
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
  alert: Alert;
  /** The Valkey of the process, for the session cache (D-492). */
  cacheClient?: CacheClient;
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
    socketTimeoutMS: 0,
  });
  return createIdentityService({
    ...deps,
    client,
    releaseClient,
    dbName: config.IDENTITY_MONGO_DB,
    blindKeys: config.IDENTITY_BLIND_KEYS,
    fieldKeys: config.IDENTITY_FIELD_KEYS,
    holdKey: config.IDENTITY_HOLD_PUBLIC_KEY,
    leakCheck: leakCheckOf(config),
  });
}
