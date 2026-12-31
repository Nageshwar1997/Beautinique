import { hashToken, newTotpSecret, randomToken, verifyTotp } from '@beautinique/backend-crypto';
import type { Outbox } from '@beautinique/backend-events';
import { defineCollection, timeOf, withTransaction } from '@beautinique/backend-mongo';
import { validationFailed, type CallContext } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { SETUP_TOKEN_HOURS, type App, type StoreRole } from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';

import { familyOf, type AccountRecord, type Accounts } from './accounts.ts';
import { appendAudit, type ChangeContext } from './audit-trail.ts';
import type { Authenticators } from './authenticators.ts';
import type { Credentials } from './credentials.ts';
import { codeWrong, setupInvalid } from './errors.ts';
import type { Invites } from './invites.ts';
import type { Lockout } from './lockout.ts';
import type { StoreStaff } from './store-staff.ts';

export const SETUP_TOKENS = 'setup_tokens';

/** What a setup token is for: the first Master (D-488), and a new authenticator after a reset (Q-419). */
export const SETUP_PURPOSES = ['masterSetup', 'authenticatorReset'] as const;
export type SetupPurpose = (typeof SETUP_PURPOSES)[number];

/** A token is 32 random bytes: 43 base64url characters. */
const TOKEN_BYTES = 32;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Wrong first codes a token takes before it stops working. */
export const SETUP_ATTEMPTS = 5;
const HOUR_MS = 3_600_000;

export interface SetupTokenRecord {
  /** SHA-256 of the token: the token itself is only where it was shown, once. */
  _id: string;
  accountId: string;
  purpose: SetupPurpose;
  /** The new authenticator's secret, encrypted, while it waits for its first code. */
  pendingSecret: string | null;
  attempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

/** The one-time setup tokens (D-488, D-491): a password and an authenticator, once, for 72 hours. */
export const setupTokensCollection = defineCollection({
  name: SETUP_TOKENS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'accountId',
      'purpose',
      'pendingSecret',
      'attempts',
      'expiresAt',
      'usedAt',
      'createdAt',
    ],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      purpose: { enum: [...SETUP_PURPOSES] },
      pendingSecret: { bsonType: ['string', 'null'] },
      attempts: { bsonType: 'int', minimum: 0, maximum: SETUP_ATTEMPTS },
      expiresAt: { bsonType: 'date' },
      usedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 } },
    { name: 'expiresAt_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expiresAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(SETUP_TOKENS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

export interface IssuedToken {
  token: string;
  expiresAt: Date;
}

export interface SetupStart {
  email: string;
  /** None for an invite to a store's role that needs no authenticator (D-554 rule 4). */
  secret: string | null;
  otpauthUri: string | null;
  /** The role in a store that an invite is to; `null` for every other code. */
  store: { role: StoreRole } | null;
}

/** What a setup shows for a missing code of the authenticator: every one but a store's asks for it. */
const CODE_NEEDED_MESSAGE = 'Enter the 6-digit code of the authenticator app.';

export interface SetupDone {
  accountId: string;
  /** What the token was for: a setup's, or an invite's code (D-545). */
  purpose: SetupPurpose | 'invite';
  /** None for an account with no authenticator: a store's staff may have none. */
  recoveryCodes: string[];
}

/**
 * A new setup token for the account, in place of any it had: only its hash is kept, and the token
 * is shown once by whoever asked (Master's answer, or the laptop's terminal; Q-419).
 */
export async function issueSetupToken(
  db: Db,
  clock: Clock,
  accountId: string,
  purpose: SetupPurpose,
  session?: ClientSession,
): Promise<IssuedToken> {
  const options = session === undefined ? {} : { session };
  const tokens = db.collection<SetupTokenRecord>(SETUP_TOKENS);
  const now = clock.now();
  const token = randomToken(TOKEN_BYTES);
  const expiresAt = new Date(now.getTime() + SETUP_TOKEN_HOURS * HOUR_MS);
  await tokens.deleteMany({ accountId }, options);
  await tokens.insertOne(
    {
      _id: hashToken(token),
      accountId,
      purpose,
      pendingSecret: null,
      attempts: 0,
      expiresAt,
      usedAt: null,
      createdAt: now,
    },
    options,
  );
  return { token, expiresAt };
}

/**
 * The two steps of a setup: with a setup token, for an account that is there, or with an invite's
 * code, which makes the account (D-545). The person pastes either in the same place.
 */
export interface Setup {
  /**
   * A new secret for the token's authenticator, and its QR code's link: a new one every time. `app`
   * is where the person is: an invite of another app's role says so (SR-025).
   */
  start(token: string, app: App, call: CallContext): Promise<SetupStart>;
  /**
   * The password and the first code: the token is spent, and the password, the authenticator and
   * ten recovery codes are written, with the audit event, in one transaction. It lifts the
   * account's sign-in locks too, so the new password signs in at once (D-182).
   */
  finish(input: {
    token: string;
    password: string;
    /** The first code; none where the first step gave no secret. */
    code: string | undefined;
    app: App;
    /** The two consents of an invite of a store (D-554 rule 6). */
    adult: boolean;
    noticeVersion: string | undefined;
    context: ChangeContext;
  }): Promise<SetupDone>;
}

export interface SetupDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  accounts: Accounts;
  credentials: Credentials;
  authenticators: Authenticators;
  lockout: Lockout;
  outbox: Outbox;
  invites: Pick<Invites, 'start' | 'accept'>;
  /** The invites of the stores, whose codes are pasted in the same place (D-554). */
  storeStaff: Pick<StoreStaff, 'start' | 'accept' | 'enrolled'>;
}

export function createSetup(deps: SetupDeps): Setup {
  const { db, clock, accounts, credentials, authenticators } = deps;
  const tokens = db.collection<SetupTokenRecord>(SETUP_TOKENS);
  const live = (hash: string, now: Date) => ({
    _id: hash,
    usedAt: null,
    expiresAt: { $gt: now },
    attempts: { $lt: SETUP_ATTEMPTS },
  });

  // The token's hash; a text that is not a token is the same 400 as a spent one.
  const hashOf = (token: string): string => {
    if (!TOKEN.test(token)) throw setupInvalid();
    return hashToken(token);
  };

  // The account of a token's record, still good, in an app of its own family: a seller's token opens
  // nothing in a staff app. Anything else is one 400.
  async function accountOf(record: SetupTokenRecord, app: App): Promise<AccountRecord> {
    const account = await accounts.byId(record.accountId);
    if (account?.status !== 'active' || account.family !== familyOf(app)) throw setupInvalid();
    return account;
  }
  const startOf = (
    email: string,
    secret: string | null,
    store: SetupStart['store'] = null,
  ): SetupStart => ({
    email,
    secret,
    otpauthUri: secret === null ? null : authenticators.uriOf(secret, email),
    store,
  });
  const codeOrRefuse = (code: string | undefined): string => {
    if (code !== undefined) return code;
    throw validationFailed([{ path: 'code', message: CODE_NEEDED_MESSAGE }]);
  };

  return Object.freeze({
    async start(token: string, app: App, call: CallContext) {
      const hash = hashOf(token);
      const secret = newTotpSecret();
      const sealed = authenticators.sealPending(secret, {
        collection: SETUP_TOKENS,
        recordId: hash,
      });
      // One conditional write: a token spent or run out at this moment never gets a secret.
      const record = await tokens.findOneAndUpdate(
        live(hash, clock.now()),
        { $set: { pendingSecret: sealed } },
        { returnDocument: 'after' },
      );
      if (record === null) {
        // No setup token: the code of a store's invite, or of the platform's, or a text that is none.
        const ofStore = await deps.storeStaff.start(hash, app);
        if (ofStore !== undefined) {
          return startOf(ofStore.email, ofStore.secret, { role: ofStore.role });
        }
        const invited = await deps.invites.start(hash, app, call);
        return startOf(invited.email, invited.secret);
      }
      return startOf((await accountOf(record, app)).emailNorm, secret);
    },

    async finish({
      token,
      password,
      code: typed,
      app,
      adult,
      noticeVersion,
      context,
    }: Parameters<Setup['finish']>[0]) {
      const hash = hashOf(token);
      const record = await tokens.findOne(live(hash, clock.now()), timeOf());
      if (record === null) {
        const joined = await deps.storeStaff.accept({
          codeHash: hash,
          password,
          code: typed,
          app,
          adult,
          noticeVersion,
          context,
        });
        if (joined !== undefined) return { ...joined, purpose: 'invite' as const };
        // Only a store's invite has no code to ask for: in its app this one is spent, or was none.
        if (typed === undefined && app === 'seller') throw setupInvalid();
        const code = codeOrRefuse(typed);
        const accepted = await deps.invites.accept({
          codeHash: hash,
          password,
          code,
          app,
          context,
        });
        return { ...accepted, purpose: 'invite' as const };
      }
      await accountOf(record, app);
      const code = codeOrRefuse(typed);
      if (record.pendingSecret === null) throw setupInvalid();
      // The password's own checks first (SR-013): a 400 that says why, with no try taken.
      const prepared = await credentials.prepare(password);
      const secret = authenticators.openPending(record.pendingSecret, {
        collection: SETUP_TOKENS,
        recordId: record._id,
      });
      const step = verifyTotp(secret, code, { now: clock.now().getTime(), after: -1 });
      if (step === undefined) {
        await tokens.updateOne(live(record._id, clock.now()), { $inc: { attempts: 1 } });
        throw codeWrong();
      }
      const accountId = record.accountId;
      const recoveryCodes = await withTransaction(
        deps.client,
        async (session) => {
          const spent = await tokens.updateOne(
            { ...live(record._id, clock.now()), pendingSecret: record.pendingSecret },
            { $set: { usedAt: clock.now() } },
            { session },
          );
          if (spent.modifiedCount !== 1) throw setupInvalid();
          await credentials.save(accountId, prepared, session);
          const codes = await authenticators.enroll({ accountId, secret, step }, session);
          await deps.storeStaff.enrolled(accountId, session);
          await deps.lockout.lift(accountId, session);
          await appendAudit(deps.outbox, db, session, {
            name: 'authenticator.enrolled',
            target: { type: 'account', id: accountId },
            version: 0,
            before: null,
            after: { purpose: record.purpose },
            context,
            accountId,
          });
          return codes;
        },
        { clock },
      );
      return { accountId, purpose: record.purpose, recoveryCodes };
    },
  });
}
