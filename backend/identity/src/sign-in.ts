import { hashToken, newTotpSecret, randomToken, verifyTotp } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, timeOf, withTransaction } from '@beautinique/backend-mongo';
import { AppError, browserOf, networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, identityErrors, type App, type PasswordApp } from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import { familyOf, type AccountRecord, type Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { appendAudit, contextOf, type RequestPlace } from './audit-trail.ts';
import type { NotifyClient } from './authenticator-flows.ts';
import type { Authenticators, Proof } from './authenticators.ts';
import { CHALLENGE_BYTES, CODE_VALID_MINUTES, type CodeLimiter, type Codes } from './codes.ts';
import type { Credentials } from './credentials.ts';
import { challengeExpired, codeWrong, noRoleHere } from './errors.ts';
import { mailboxKeyOf } from './email.ts';
import type { KnownBrowsers } from './known-browsers.ts';
import type { Lockout } from './lockout.ts';
import { paced, type Sleep } from './pace.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';
import { opensApp } from './grants.ts';
import {
  SIGN_IN_TICKETS,
  type GrantSource,
  type Sessions,
  type SessionTokens,
} from './sessions.ts';
import type { SignInStep, StoreStaff } from './store-staff.ts';

// A challenge's id: CHALLENGE_BYTES random bytes in base64url.
/** A ticket's id as the app sends it. */
export const CHALLENGE = /^[A-Za-z0-9_-]{22}$/;

/** A ticket is good for 5 minutes: the time to type the authenticator's code (D-489 rule 1). */
export const TICKET_VALID_MS = 5 * 60_000;
/** A ticket that waits for the email's code lasts as long as the code (D-554 rule 7). */
export const EMAIL_TICKET_VALID_MS = CODE_VALID_MINUTES * 60_000;
/** The time to set a new authenticator up: to install its app, scan and type the first code. */
export const ENROLL_TICKET_VALID_MS = 30 * 60_000;
/** Wrong codes a ticket takes before the sign-in starts again (D-491). */
export const TICKET_ATTEMPTS = 5;

/**
 * What a ticket waits for: the authenticator's code; the email's, of an account that needs no
 * authenticator, or of one whose role now does (`enroll`, D-554 rule 2); or the first code of an
 * authenticator that its signed-in owner adds by choice (`add`).
 */
export const TICKET_STEPS = ['authenticator', 'emailCode', 'enroll', 'add'] as const;
export type TicketStep = (typeof TICKET_STEPS)[number];

/** What the app shows for every failed sign-in, whatever failed (D-489 rule 8). */
export const SIGN_IN_FAILED_MESSAGE = 'The email or the password is not right.';
/** What the app shows when the password is in a leak: a reset comes first (SR-013). */
export const RESET_REQUIRED_MESSAGE =
  'This password has appeared in a data leak. Reset your password to sign in.';

export interface SignInTicketRecord {
  /** SHA-256 of the challenge's id: the id itself is only in the app. */
  _id: string;
  accountId: string;
  app: App;
  deviceId: string;
  /** When the password that was right was set; a ticket of an earlier version has none. */
  passwordChangedAt?: Date;
  /** Wrong codes so far: each one also counts toward the sign-in lock (D-491). */
  attempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  /** None on a ticket of an earlier version, which waits for the authenticator. */
  step?: TicketStep;
  /** The challenge of the email's code, in `codes`. */
  codeId?: string;
  /** The email's code was right: only the new authenticator's first code is left. */
  emailProved?: true;
  /** The new authenticator's secret, encrypted, while it waits for its first code. */
  pendingSecret?: string;
}

/** The sign-in's tickets (D-489 rule 1): a password that was right, for its next step, once. */
export const signInTicketsCollection = defineCollection({
  name: SIGN_IN_TICKETS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'app', 'deviceId', 'attempts', 'expiresAt', 'usedAt'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      app: { enum: [...APPS] },
      deviceId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      passwordChangedAt: { bsonType: 'date' },
      attempts: { bsonType: 'int', minimum: 0, maximum: TICKET_ATTEMPTS },
      expiresAt: { bsonType: 'date' },
      usedAt: { bsonType: ['date', 'null'] },
      step: { enum: [...TICKET_STEPS] },
      codeId: { bsonType: 'string' },
      emailProved: { enum: [true] },
      pendingSecret: { bsonType: 'string' },
    },
  },
  indexes: [{ name: 'expiresAt_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'expiresAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(SIGN_IN_TICKETS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** The answer to every failed sign-in: one, so it tells nothing of which (D-489 rule 8). */
export const signInFailed = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_SIGN_IN_FAILED,
    code: 'IDENTITY_SIGN_IN_FAILED',
    message: SIGN_IN_FAILED_MESSAGE,
  });

const resetRequired = (): AppError =>
  new AppError({
    status: identityErrors.IDENTITY_PASSWORD_RESET_REQUIRED,
    code: 'IDENTITY_PASSWORD_RESET_REQUIRED',
    message: RESET_REQUIRED_MESSAGE,
  });

/**
 * How a try at a staff sign-in went (SR-077): a security event of its own, good or bad (SR-100
 * rule 2). A wrong code has its own kind, for the password before it was right.
 */
export interface SignInTried {
  kind: 'identity.signIn.failed' | 'identity.signIn.codeFailed' | 'identity.signIn.succeeded';
  /** `null` for an email with no active account of the app; the email itself is in no event. */
  accountId: string | null;
  personId: string | null;
  sessionId: string | null;
  app: App;
}

export interface PasswordSignIn {
  email: string;
  password: string;
  app: PasswordApp;
  /** The device the request came from, made if it is new: the ticket is good on it only. */
  device: () => Promise<string>;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export interface SignInTicket {
  challengeId: string;
  /** What the app asks for next; `done` with the session's tokens (D-554 rule 7). */
  next: 'authenticator' | 'emailCode' | 'done';
  tokens?: SessionTokens;
}

/** A later step of a sign-in with no authenticator, on the ticket's own device. */
export interface TicketRequest {
  challengeId: string;
  app: PasswordApp;
  deviceId: string | undefined;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

/** The email's code was right: the session, or the authenticator to set up before it. */
export type EmailStepDone =
  | { tokens: SessionTokens }
  | { authenticator: { email: string; secret: string; otpauthUri: string } };

export interface AuthenticatorSignIn {
  challengeId: string;
  app: PasswordApp;
  /** The device of the request's cookie: the ticket is good on its own device only. */
  deviceId: string | undefined;
  proof: Proof;
  ip: string | null;
  /** The browser's `User-Agent`: the session keeps its name in a few words (D-535). */
  userAgent: string | null;
  requestId: string;
}

/** A sign-in that is done: the session's tokens, and the recovery codes left. */
export interface SignedIn {
  accountId: string;
  tokens: SessionTokens;
  recoveryCodesLeft: number;
}

export interface SignInDeps {
  client: MongoClient;
  db: Db;
  allowlist: Allowlist;
  accounts: Accounts;
  credentials: Credentials;
  lockout: Lockout;
  authenticators: Authenticators;
  sessions: Sessions;
  /** What the account may do now: a role of it must open the app (D-545 rule 5). */
  grants: GrantSource;
  /** What a sign-in of the sellers' family asks for after the password (D-554 rule 7). */
  storeStaff: Pick<StoreStaff, 'stepOf' | 'enrolled'>;
  browsers: KnownBrowsers;
  codes: Codes;
  limiter: Pick<CodeLimiter, 'hit'>;
  notify: Pick<NotifyClient, 'sendCode'>;
  outbox: Outbox;
  /** Records a try before its answer: it never throws, and waits no longer than its own limit. */
  onTried: (tried: SignInTried, place: RequestPlace) => Promise<void>;
  /** A recovery code was right and is used up, whatever comes of the sign-in (D-491). */
  onRecoveryCodeUsed: (accountId: string, app: App, place: RequestPlace) => Promise<void>;
  clock: Clock;
  sleep: Sleep;
}

export interface SignIn {
  /** The first step of a sign-in: the password; the session comes after the authenticator. */
  password(request: PasswordSignIn): Promise<SignInTicket>;
  /** The account of a good ticket, once: on the device and in the app it was given for. */
  take(challengeId: string, deviceId: string, app: App): Promise<string | undefined>;
  /**
   * The second step (D-491): the ticket's account, still active and not locked, proves its
   * authenticator with a code or a recovery code; the ticket is taken and the session opens. Every
   * try takes one of the ticket's 5 before its code is checked, and a wrong code counts toward the
   * lock (D-182). An account with no role in the app hears so only here, once its password and its
   * code were right (D-545 rule 5): before that, no answer tells which apps an account has.
   */
  authenticator(request: AuthenticatorSignIn): Promise<SignedIn>;
  /**
   * The second step of an account with no authenticator (D-554 rule 7): its email's code opens the
   * session and makes the browser a known one; of one whose role now needs an authenticator it gives
   * the secret of a new one, and no session yet. A wrong code counts toward the lock.
   */
  email(request: TicketRequest & { emailCode: string }): Promise<EmailStepDone>;
  /** A new code for the ticket, in place of the one before, within the limits of the codes (D-187). */
  sendCode(request: TicketRequest): Promise<void>;
  /** The last step of a new authenticator (D-554 rule 2): its first code sets it up and signs in. */
  enroll(
    request: TicketRequest & { code: string },
  ): Promise<{ accountId: string; tokens: SessionTokens; recoveryCodes: string[] }>;
}

/**
 * The sign-in's first step (TASK 08 §3.10 item 5, Q-413): an email on the allowlist, an active
 * account of the app with no lock and its password give a ticket for the authenticator's step
 * (ST-4). Any other way is one 401, no sooner than 400 ms, and as late with no account (SR-019).
 */
export function createSignIn(deps: SignInDeps): SignIn {
  const { clock } = deps;
  const tickets = deps.db.collection<SignInTicketRecord>(SIGN_IN_TICKETS);
  const live = (challengeId: string, deviceId: string, app: App, now: Date) => ({
    _id: hashToken(challengeId),
    usedAt: null,
    deviceId,
    app,
    expiresAt: { $gt: now },
    attempts: { $lt: TICKET_ATTEMPTS },
  });

  /** Sends a sign-in's code to the account's email, and says which challenge it is of. */
  async function sendCodeTo(
    account: AccountRecord,
    { app, ip, userAgent, requestId }: Omit<TicketRequest, 'challengeId' | 'deviceId'>,
  ): Promise<string> {
    const { emailNorm } = account;
    await deps.limiter.hit({
      emailNorm,
      mailboxKey: mailboxKeyOf(emailNorm),
      network: networkOf(ip ?? ''),
    });
    const { challengeId, code } = await deps.codes.issue({
      purpose: 'signIn',
      accountId: account._id.toHexString(),
    });
    // The password was right, so nothing is hidden from whoever typed it: a code that does not go is
    // said at once, and they try again.
    await deps.notify.sendCode(
      {
        to: emailNorm,
        app,
        purpose: 'signIn',
        code,
        validMinutes: CODE_VALID_MINUTES,
        requestedAt: clock.now().toISOString(),
        browser: browserOf(userAgent),
      },
      { actor: undefined, requestId },
    );
    return challengeId;
  }

  /** What the account's sign-in asks for after its password. */
  const stepOf = (account: AccountRecord): Promise<SignInStep> =>
    account.family === 'seller'
      ? deps.storeStaff.stepOf(account._id.toHexString())
      : Promise.resolve('authenticator');

  /**
   * Opens the session of a ticket whose every code was right. One transaction with the new session: a
   * change that ends the account's sessions takes the ticket too (`endSignInsOf`), so it either comes
   * first, and this ticket is gone, or finds the session and ends it. `within` is what else the last
   * step writes.
   */
  async function open<T>(
    account: AccountRecord,
    ticket: Pick<SignInTicketRecord, '_id' | 'app' | 'deviceId' | 'passwordChangedAt'>,
    request: { ip: string | null; userAgent: string | null; authenticator: boolean },
    within: (session: ClientSession) => Promise<T>,
  ): Promise<{ tokens: SessionTokens; more: T }> {
    const accountId = account._id.toHexString();
    const { _id, app, deviceId, passwordChangedAt } = ticket;
    const opened = await withTransaction(
      deps.client,
      async (session) => {
        // This request's try is already counted, so the ticket's last try may be the one spent
        // now.
        const now = clock.now();
        const spent = await tickets.updateOne(
          { _id, usedAt: null, deviceId, app, expiresAt: { $gt: now } },
          { $set: { usedAt: now } },
          { session },
        );
        if (spent.modifiedCount !== 1) return undefined;
        // Taken off the allowlist since the password's step: the same answer as when the removal
        // has already taken the ticket (D-133).
        if (!(await deps.allowlist.isAllowed(account.emailNorm, session))) return undefined;
        // Another password since the password's step: a reset that this ticket was written too
        // late for ends it here, with the same answer.
        if (!(await deps.credentials.countSignIn(accountId, passwordChangedAt, session))) {
          return undefined;
        }
        const more = await within(session);
        const tokens = await deps.sessions.openWithin(session, {
          owner: { accountId, personId: account.personId.toHexString(), family: account.family },
          app,
          deviceId,
          browser: browserOf(request.userAgent),
          network: networkOf(request.ip ?? ''),
          authenticator: request.authenticator,
        });
        return { tokens, more };
      },
      { clock },
    );
    if (opened === undefined) throw challengeExpired();
    await deps.sessions.endReplaced(deviceId, opened.tokens.sessionId);
    return opened;
  }

  const triedOf =
    (
      account: AccountRecord | undefined,
      accountId: string,
      { app, ip, userAgent, requestId }: Omit<TicketRequest, 'challengeId' | 'deviceId'>,
    ) =>
    (kind: SignInTried['kind'], sessionId: string | null = null) =>
      deps.onTried(
        { kind, accountId, personId: account?.personId.toHexString() ?? null, sessionId, app },
        { ip, userAgent, requestId },
      );

  /**
   * One try of a later step of a sign-in with no authenticator: the ticket, its account, still active
   * and with no lock, and what records the try. The try is taken before the code is checked, as the
   * authenticator's is (D-182).
   */
  async function tryStep(
    request: TicketRequest,
    waits: { step: { $in: TicketStep[] }; emailProved?: true | { $exists: false } },
  ) {
    const { challengeId, app, deviceId, ip } = request;
    if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
    const ticket = await tickets.findOneAndUpdate(
      { ...live(challengeId, deviceId, app, clock.now()), ...waits },
      { $inc: { attempts: 1 } },
      timeOf(),
    );
    if (ticket === null) throw challengeExpired();
    const { accountId } = ticket;
    const account = await deps.accounts.byId(accountId);
    const tried = triedOf(account, accountId, request);
    const refuseIfLocked = async () => {
      if ((await deps.lockout.lockOf(accountId, ip ?? '')) === undefined) return;
      await tried('identity.signIn.failed');
      throw signInFailed();
    };
    if (account?.status !== 'active') {
      await tried('identity.signIn.failed');
      throw signInFailed();
    }
    await refuseIfLocked();
    const wrong = async () => {
      await deps.lockout.recordFailure(accountId, ip ?? '');
      await tried('identity.signIn.codeFailed');
      throw codeWrong();
    };
    return { ticket, account, accountId, tried, refuseIfLocked, wrong };
  }

  async function refuseUnlessOpen(
    account: AccountRecord,
    app: App,
    tried: ReturnType<typeof triedOf>,
  ): Promise<void> {
    if (opensApp(await deps.grants(account._id.toHexString(), account.family), app)) return;
    await tried('identity.signIn.failed');
    throw noRoleHere();
  }

  async function take(challengeId: string, deviceId: string, app: App) {
    if (!CHALLENGE.test(challengeId)) return undefined;
    const now = deps.clock.now();
    const taken = await tickets.findOneAndUpdate(
      live(challengeId, deviceId, app, now),
      { $set: { usedAt: now } },
      { projection: { accountId: 1 } },
    );
    return taken?.accountId;
  }

  return Object.freeze({
    async password({ email, password, app, device, ip, userAgent, requestId }: PasswordSignIn) {
      const { emailNorm } = emailOrRefuse(email);
      if (!(await deps.allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      const ipText = ip ?? '';
      return paced(deps, async () => {
        const found = await deps.accounts.byEmail(emailNorm, familyOf(app));
        const account = found?.status === 'active' ? found : undefined;
        // The same event, by the same call, with an account and without one: neither the answer nor
        // its time says which it was (SR-019).
        const failed = () =>
          deps.onTried(
            {
              kind: 'identity.signIn.failed',
              accountId: account?._id.toHexString() ?? null,
              personId: account?.personId.toHexString() ?? null,
              sessionId: null,
              app,
            },
            { ip, userAgent, requestId },
          );
        if (account === undefined) {
          await deps.credentials.checkNone(password);
          await failed();
          throw signInFailed();
        }
        const accountId = account._id.toHexString();
        if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) {
          await deps.credentials.checkNone(password);
          await failed();
          throw signInFailed();
        }
        const passwordChangedAt = await deps.credentials.check(accountId, password);
        if (passwordChangedAt === undefined) {
          await deps.lockout.recordFailure(accountId, ipText);
          await failed();
          throw signInFailed();
        }
        // Again after the password: of many sent at once, those before this one may have placed the
        // lock while it waited, and from then on no password is taken (D-182).
        if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) {
          await failed();
          throw signInFailed();
        }
        if ((await deps.credentials.recheckLeak(accountId, password)) === 'leaked') {
          await failed();
          throw resetRequired();
        }
        const challengeId = randomToken(CHALLENGE_BYTES);
        const step = await stepOf(account);
        const deviceId = await device();
        const ticket = {
          _id: hashToken(challengeId),
          accountId,
          app,
          deviceId,
          passwordChangedAt,
          attempts: 0,
          usedAt: null,
          step,
        };
        const until = (ms: number) => new Date(clock.now().getTime() + ms);
        if (step === 'authenticator') {
          await tickets.insertOne({ ...ticket, expiresAt: until(TICKET_VALID_MS) });
          return { challengeId, next: 'authenticator' as const };
        }
        const from = { app, ip, userAgent, requestId };
        const tried = triedOf(account, accountId, from);
        await refuseUnlessOpen(account, app, tried);
        // A new authenticator is set up only by whoever reads the account's email, whatever the browser.
        if (step === 'emailCode' && (await deps.browsers.has(accountId, deviceId))) {
          await tickets.insertOne({ ...ticket, expiresAt: until(TICKET_VALID_MS) });
          const { tokens } = await open(
            account,
            ticket,
            { ip, userAgent, authenticator: false },
            (session) => deps.browsers.keep(accountId, deviceId, session),
          );
          await tried('identity.signIn.succeeded', tokens.sessionId);
          return { challengeId, next: 'done' as const, tokens };
        }
        const codeId = await sendCodeTo(account, from);
        await tickets.insertOne({ ...ticket, codeId, expiresAt: until(EMAIL_TICKET_VALID_MS) });
        return { challengeId, next: 'emailCode' as const };
      });
    },

    take,

    async authenticator(request: AuthenticatorSignIn) {
      const { challengeId, app, deviceId, proof, ip, userAgent, requestId } = request;
      if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
      // Of an account that has one alone: a ticket that waits for the email's code is not for here.
      const waits = { step: { $nin: ['emailCode', 'enroll', 'add'] as TicketStep[] } };
      // The try is taken before the code is checked, in one conditional write: of requests sent
      // at once, no more than the ticket's 5 ever reach a code check (D-182).
      const ticket = await tickets.findOneAndUpdate(
        { ...live(challengeId, deviceId, app, clock.now()), ...waits },
        { $inc: { attempts: 1 } },
        timeOf(),
      );
      if (ticket === null) throw challengeExpired();
      const { accountId } = ticket;
      const ipText = ip ?? '';
      const account = await deps.accounts.byId(accountId);
      const tried = triedOf(account, accountId, request);
      if (
        account?.status !== 'active' ||
        (await deps.lockout.lockOf(accountId, ipText)) !== undefined
      ) {
        await tried('identity.signIn.failed');
        throw signInFailed();
      }
      const proved = await deps.authenticators.prove(accountId, proof);
      if (!proved.ok) {
        await deps.lockout.recordFailure(accountId, ipText);
        await tried('identity.signIn.codeFailed');
        throw codeWrong();
      }
      if (proof.kind === 'recoveryCode') {
        await deps.onRecoveryCodeUsed(accountId, app, { ip, userAgent, requestId });
      }
      // As the password's step: a lock placed while the code was checked holds for it too (D-182).
      if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) {
        await tried('identity.signIn.failed');
        throw signInFailed();
      }
      await refuseUnlessOpen(account, app, tried);
      const { tokens } = await open(account, ticket, { ip, userAgent, authenticator: true }, () =>
        Promise.resolve(),
      );
      await tried('identity.signIn.succeeded', tokens.sessionId);
      return { accountId, tokens, recoveryCodesLeft: proved.recoveryCodesLeft };
    },

    async email(request: TicketRequest & { emailCode: string }) {
      const { app, ip, userAgent } = request;
      const { ticket, account, accountId, tried, refuseIfLocked, wrong } = await tryStep(request, {
        step: { $in: ['emailCode', 'enroll'] },
        emailProved: { $exists: false },
      });
      const checked = await deps.codes.check({
        purpose: 'signIn',
        challengeId: ticket.codeId ?? '',
        code: request.emailCode,
      });
      if (checked.result === 'wrong') return wrong();
      if (checked.result !== 'ok') throw challengeExpired();
      // Again after the code: a lock placed while it was checked holds for it too (D-182).
      await refuseIfLocked();
      await refuseUnlessOpen(account, app, tried);
      // The role changed since the password's step: what it asks for now starts from the password.
      if ((await stepOf(account)) !== ticket.step) throw challengeExpired();
      if (ticket.step === 'enroll') {
        const secret = newTotpSecret();
        const pendingSecret = deps.authenticators.sealPending(secret, {
          collection: SIGN_IN_TICKETS,
          recordId: ticket._id,
        });
        const kept = await tickets.updateOne(
          { _id: ticket._id, usedAt: null, emailProved: { $exists: false } },
          {
            $set: {
              emailProved: true as const,
              pendingSecret,
              attempts: 0,
              expiresAt: new Date(clock.now().getTime() + ENROLL_TICKET_VALID_MS),
            },
          },
        );
        if (kept.matchedCount !== 1) throw challengeExpired();
        const email = account.emailNorm;
        return {
          authenticator: { email, secret, otpauthUri: deps.authenticators.uriOf(secret, email) },
        };
      }
      const { tokens } = await open(
        account,
        ticket,
        { ip, userAgent, authenticator: false },
        (session) => deps.browsers.keep(accountId, ticket.deviceId, session),
      );
      await tried('identity.signIn.succeeded', tokens.sessionId);
      return { tokens };
    },

    async sendCode(request: TicketRequest) {
      const { challengeId, app, deviceId } = request;
      if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
      const waiting = {
        ...live(challengeId, deviceId, app, clock.now()),
        step: { $in: ['emailCode', 'enroll'] as TicketStep[] },
        emailProved: { $exists: false },
      };
      const ticket = await tickets.findOne(waiting, timeOf());
      const account = ticket === null ? undefined : await deps.accounts.byId(ticket.accountId);
      if (account?.status !== 'active') throw challengeExpired();
      const codeId = await sendCodeTo(account, request);
      const kept = await tickets.updateOne(waiting, {
        $set: { codeId, expiresAt: new Date(clock.now().getTime() + EMAIL_TICKET_VALID_MS) },
      });
      if (kept.matchedCount !== 1) throw challengeExpired();
    },

    async enroll(request: TicketRequest & { code: string }) {
      const { app, ip, userAgent, requestId } = request;
      const { ticket, account, accountId, tried, refuseIfLocked, wrong } = await tryStep(request, {
        step: { $in: ['enroll'] },
        emailProved: true,
      });
      const secret = deps.authenticators.openPending(ticket.pendingSecret ?? '', {
        collection: SIGN_IN_TICKETS,
        recordId: ticket._id,
      });
      // A new secret has used no code yet.
      const step = verifyTotp(secret, request.code, { now: clock.now().getTime(), after: 0 });
      if (step === undefined) return wrong();
      await refuseIfLocked();
      await refuseUnlessOpen(account, app, tried);
      if ((await stepOf(account)) !== 'enroll') throw challengeExpired();
      const { tokens, more: recoveryCodes } = await open(
        account,
        ticket,
        { ip, userAgent, authenticator: true },
        async (session) => {
          const codes = await deps.authenticators.enroll({ accountId, secret, step }, session);
          await deps.storeStaff.enrolled(accountId, session);
          await appendAudit(deps.outbox, deps.db, session, {
            name: 'authenticator.enrolled',
            target: { type: 'account', id: accountId },
            version: 0,
            before: null,
            after: { purpose: 'signIn' },
            context: contextOf({ ip, userAgent, requestId }, null),
            accountId,
          });
          return codes;
        },
      );
      await tried('identity.signIn.succeeded', tokens.sessionId);
      return { accountId, tokens, recoveryCodes };
    },
  });
}
