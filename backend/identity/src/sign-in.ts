import { hashToken, randomToken } from '@beautinique/backend-crypto';
import { defineCollection } from '@beautinique/backend-mongo';
import { AppError } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, identityErrors, type App, type STAFF_APPS } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import { familyOf, type Accounts } from './accounts.ts';
import type { Allowlist } from './allowlist.ts';
import { CHALLENGE_BYTES } from './codes.ts';
import type { Credentials } from './credentials.ts';
import type { Lockout } from './lockout.ts';
import { paced, type Sleep } from './pace.ts';
import { emailOrRefuse, notAllowlisted } from './reset.ts';

export const SIGN_IN_TICKETS = 'sign_in_tickets';

// A challenge's id: CHALLENGE_BYTES random bytes in base64url.
const CHALLENGE = /^[A-Za-z0-9_-]{22}$/;

/** A ticket is good for 5 minutes: the time to type the authenticator's code (D-489 rule 1). */
export const TICKET_VALID_MS = 5 * 60_000;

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
  expiresAt: Date;
  usedAt: Date | null;
}

/** The sign-in's tickets (D-489 rule 1): a password that was right, for its next step, once. */
export const signInTicketsCollection = defineCollection({
  name: SIGN_IN_TICKETS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'app', 'deviceId', 'expiresAt', 'usedAt'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      app: { enum: [...APPS] },
      deviceId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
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

export interface SignInDeps {
  db: Db;
  allowlist: Allowlist;
  accounts: Accounts;
  credentials: Credentials;
  lockout: Lockout;
  clock: Clock;
  sleep: Sleep;
}

export interface SignIn {
  /** The first step of a staff sign-in: the password; the session comes after the authenticator. */
  password(request: PasswordSignIn): Promise<SignInTicket>;
  /** The account of a good ticket, once: on the device and in the app it was given for. */
  take(challengeId: string, deviceId: string, app: App): Promise<string | undefined>;
}

/**
 * The staff sign-in's first step (TASK 08 §3.10 item 5, Q-413): an email on the allowlist, an
 * active staff account with no lock and its password give a ticket for the authenticator's step
 * (ST-4). Any other way is one 401, no sooner than 400 ms, and as late with no account (SR-019).
 */
export function createSignIn(deps: SignInDeps): SignIn {
  const tickets = deps.db.collection<SignInTicketRecord>(SIGN_IN_TICKETS);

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
        if (!(await deps.credentials.check(accountId, password))) {
          await deps.lockout.recordFailure(accountId, ipText);
          throw signInFailed();
        }
        if ((await deps.credentials.recheckLeak(accountId, password)) === 'leaked') {
          throw resetRequired();
        }
        const challengeId = randomToken(CHALLENGE_BYTES);
        await tickets.insertOne({
          _id: hashToken(challengeId),
          accountId,
          app,
          deviceId: await device(),
          expiresAt: new Date(deps.clock.now().getTime() + TICKET_VALID_MS),
          usedAt: null,
        });
        return { challengeId, next: 'authenticator' as const };
      });
    },

    async take(challengeId: string, deviceId: string, app: App) {
      if (!CHALLENGE.test(challengeId)) return undefined;
      const now = deps.clock.now();
      const taken = await tickets.findOneAndUpdate(
        { _id: hashToken(challengeId), usedAt: null, deviceId, app, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
        { projection: { accountId: 1 } },
      );
      return taken?.accountId;
    },
  });
}
