import { hashToken, randomToken } from '@beautinique/backend-crypto';
import { defineCollection, withTransaction } from '@beautinique/backend-mongo';
import { AppError, browserOf, networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, identityErrors, type App, type STAFF_APPS } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';

import { familyOf, type Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import type { Authenticators, Proof } from './authenticators.ts';
import { CHALLENGE_BYTES } from './codes.ts';
import type { Credentials } from './credentials.ts';
import { challengeExpired, codeWrong } from './errors.ts';
import type { Lockout } from './lockout.ts';
import { paced, type Sleep } from './pace.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';
import { SIGN_IN_TICKETS, type Sessions, type SessionTokens } from './sessions.ts';

// A challenge's id: CHALLENGE_BYTES random bytes in base64url.
const CHALLENGE = /^[A-Za-z0-9_-]{22}$/;

/** A ticket is good for 5 minutes: the time to type the authenticator's code (D-489 rule 1). */
export const TICKET_VALID_MS = 5 * 60_000;
/** Wrong codes a ticket takes before the sign-in starts again (D-491). */
export const TICKET_ATTEMPTS = 5;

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

export interface PasswordSignIn {
  email: string;
  password: string;
  app: (typeof STAFF_APPS)[number];
  /** The device the request came from, made if it is new: the ticket is good on it only. */
  device: () => Promise<string>;
  ip: string | null;
}

export interface SignInTicket {
  challengeId: string;
  next: 'authenticator';
}

export interface AuthenticatorSignIn {
  challengeId: string;
  app: (typeof STAFF_APPS)[number];
  /** The device of the request's cookie: the ticket is good on its own device only. */
  deviceId: string | undefined;
  proof: Proof;
  ip: string | null;
  /** The browser's `User-Agent`: the session keeps its name in a few words (D-535). */
  userAgent: string | null;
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
  clock: Clock;
  sleep: Sleep;
}

export interface SignIn {
  /** The first step of a staff sign-in: the password; the session comes after the authenticator. */
  password(request: PasswordSignIn): Promise<SignInTicket>;
  /** The account of a good ticket, once: on the device and in the app it was given for. */
  take(challengeId: string, deviceId: string, app: App): Promise<string | undefined>;
  /**
   * The second step (D-491): the ticket's account, still active and not locked, proves its
   * authenticator with a code or a recovery code; the ticket is taken and the session opens. Every
   * try takes one of the ticket's 5 before its code is checked, and a wrong code counts toward the
   * lock (D-182).
   */
  authenticator(request: AuthenticatorSignIn): Promise<SignedIn>;
}

/**
 * The staff sign-in's first step (TASK 08 §3.10 item 5, Q-413): an email on the allowlist, an
 * active staff account with no lock and its password give a ticket for the authenticator's step
 * (ST-4). Any other way is one 401, no sooner than 400 ms, and as late with no account (SR-019).
 */
export function createSignIn(deps: SignInDeps): SignIn {
  const tickets = deps.db.collection<SignInTicketRecord>(SIGN_IN_TICKETS);
  const live = (challengeId: string, deviceId: string, app: App, now: Date) => ({
    _id: hashToken(challengeId),
    usedAt: null,
    deviceId,
    app,
    expiresAt: { $gt: now },
    attempts: { $lt: TICKET_ATTEMPTS },
  });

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
    async password({ email, password, app, device, ip }: PasswordSignIn) {
      const { emailNorm } = emailOrRefuse(email);
      if (!(await deps.allowlist.isAllowed(emailNorm))) throw notAllowlisted();
      const ipText = ip ?? '';
      return paced(deps, async () => {
        const account = await deps.accounts.byEmail(emailNorm, familyOf(app));
        if (account?.status !== 'active') {
          await deps.credentials.checkNone(password);
          throw signInFailed();
        }
        const accountId = account._id.toHexString();
        if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) {
          await deps.credentials.checkNone(password);
          throw signInFailed();
        }
        const passwordChangedAt = await deps.credentials.check(accountId, password);
        if (passwordChangedAt === undefined) {
          await deps.lockout.recordFailure(accountId, ipText);
          throw signInFailed();
        }
        // Again after the password: of many sent at once, those before this one may have placed the
        // lock while it waited, and from then on no password is taken (D-182).
        if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) throw signInFailed();
        if ((await deps.credentials.recheckLeak(accountId, password)) === 'leaked') {
          throw resetRequired();
        }
        const challengeId = randomToken(CHALLENGE_BYTES);
        await tickets.insertOne({
          _id: hashToken(challengeId),
          accountId,
          app,
          deviceId: await device(),
          passwordChangedAt,
          attempts: 0,
          expiresAt: new Date(deps.clock.now().getTime() + TICKET_VALID_MS),
          usedAt: null,
        });
        return { challengeId, next: 'authenticator' as const };
      });
    },

    take,

    async authenticator(request: AuthenticatorSignIn) {
      const { challengeId, app, deviceId, proof, ip } = request;
      if (!CHALLENGE.test(challengeId) || deviceId === undefined) throw challengeExpired();
      // The try is taken before the code is checked, in one conditional write: of requests sent
      // at once, no more than the ticket's 5 ever reach a code check (D-182).
      const ticket = await tickets.findOneAndUpdate(
        live(challengeId, deviceId, app, deps.clock.now()),
        { $inc: { attempts: 1 } },
        { projection: { accountId: 1, passwordChangedAt: 1 } },
      );
      if (ticket === null) throw challengeExpired();
      const { accountId, passwordChangedAt } = ticket;
      const ipText = ip ?? '';
      const account = await deps.accounts.byId(accountId);
      if (
        account?.status !== 'active' ||
        (await deps.lockout.lockOf(accountId, ipText)) !== undefined
      ) {
        throw signInFailed();
      }
      const proved = await deps.authenticators.prove(accountId, proof);
      if (!proved.ok) {
        await deps.lockout.recordFailure(accountId, ipText);
        throw codeWrong();
      }
      // As the password's step: a lock placed while the code was checked holds for it too (D-182).
      if ((await deps.lockout.lockOf(accountId, ipText)) !== undefined) throw signInFailed();
      // One transaction with the new session: a change that ends the account's sessions takes the
      // ticket too (`endSignInsOf`), so it either comes first, and this ticket is gone, or finds
      // the session and ends it.
      const tokens = await withTransaction(
        deps.client,
        async (session) => {
          // This request's try is already counted, so the ticket's last try may be the one spent
          // now.
          const now = deps.clock.now();
          const spent = await tickets.updateOne(
            { ...live(challengeId, deviceId, app, now), attempts: { $lte: TICKET_ATTEMPTS } },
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
          return deps.sessions.openWithin(session, {
            owner: { accountId, personId: account.personId.toHexString(), family: account.family },
            app,
            deviceId,
            browser: browserOf(request.userAgent),
            network: networkOf(ipText),
            authenticator: true,
          });
        },
        { clock: deps.clock },
      );
      if (tokens === undefined) throw challengeExpired();
      await deps.sessions.endReplaced(deviceId, tokens.sessionId);
      return { accountId, tokens, recoveryCodesLeft: proved.recoveryCodesLeft };
    },
  });
}
