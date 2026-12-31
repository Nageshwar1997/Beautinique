import {
  randomDigits,
  randomToken,
  type BlindIndex,
  type CodeHasher,
} from '@beautinique/backend-crypto';
import { defineCollection } from '@beautinique/backend-mongo';
import { rateLimited } from '@beautinique/backend-server-kit';
import { istDay, istDayStart, nextIstDay, type Clock } from '@beautinique/shared-clock';
import { EMAIL_CODE_VALID_MINUTES } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import type { CodeLimits } from './settings.ts';

export const CODES = 'codes';
export const CODE_COUNTS = 'code_counts';

/** A code is 6 digits, good for 10 minutes and 5 tries, and works once (SR-015). */
export const CODE_DIGITS = 6;
export const CODE_VALID_MINUTES = EMAIL_CODE_VALID_MINUTES;
export const CODE_ATTEMPTS = 5;
/** A challenge's id: 16 random bytes, what the page that asked for the code holds. */
export const CHALLENGE_BYTES = 16;

/**
 * The codes identity emails now: a sign-in's is of an account with no authenticator, in a browser that
 * is new to it (D-554 rule 7); the customer's joins with its subtask.
 */
export const IDENTITY_CODE_PURPOSES = ['passwordReset', 'signUp', 'signIn'] as const;
export type IdentityCodePurpose = (typeof IDENTITY_CODE_PURPOSES)[number];

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
// The hash's place: every emailed code is an `otp` of its challenge (backend-crypto's codes).
const HASH_PURPOSE = 'otp';

export interface CodeRecord {
  /** The challenge's id. */
  _id: string;
  purpose: IdentityCodePurpose;
  /**
   * The account's id, or a stand-in for an email that has none: a reset's (`reset.ts`), and every
   * sign-up's (`sign-up.ts`).
   */
  accountId: string;
  /** `createCodeHasher`'s hash, never the code (SR-015). */
  hash: string;
  attempts: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface CodeCountRecord {
  /** `<limit>:<blind index of the key>:<its hour's or day's start, ms>`: no email in it. */
  _id: string;
  count: number;
  expireAt: Date;
}

/** The emailed codes (SR-015): a hash, its tries and its end. */
export const codesCollection = defineCollection({
  name: CODES,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['purpose', 'accountId', 'hash', 'attempts', 'expiresAt', 'usedAt', 'createdAt'],
    properties: {
      purpose: { enum: [...IDENTITY_CODE_PURPOSES] },
      accountId: { bsonType: 'string' },
      hash: { bsonType: 'string' },
      attempts: { bsonType: 'int', minimum: 0, maximum: CODE_ATTEMPTS },
      expiresAt: { bsonType: 'date' },
      usedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId_purpose', key: { accountId: 1, purpose: 1 } },
    { name: 'expiresAt_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expiresAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db.collection(CODES).deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** The counts of the codes' limits (D-187): by the hour, and a sign-up's by the IST day (D-551). */
export const codeCountsCollection = defineCollection({
  name: CODE_COUNTS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['count', 'expireAt'],
    properties: {
      count: { bsonType: 'int', minimum: 1 },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    none: 'A count holds no account and no email: only a keyed hash and a number.',
  },
});

/** Who asks for a code: what the limits count by. */
export interface CodeAsker {
  emailNorm: string;
  mailboxKey: string;
  /** The IP's network: an IPv4 address, or an IPv6 /64. */
  network: string;
}

export interface CodeLimiter {
  /**
   * Counts one code for each limit and refuses it at once with a 429 and its `Retry-After` when
   * one is full (D-187). One that its own email's limits refuse is not counted in the limit of all
   * emails together, so no one address uses up the hour of the others. It counts a registered email
   * and an unknown one alike, so the answer says nothing of who has an account.
   */
  hit(asker: CodeAsker): Promise<void>;
  /**
   * The same for a sign-up's code, by the IST day and in counts of their own (D-551 rule 2): with
   * the day's sign-ups used up, the codes of a password reset still go (SR-020).
   */
  hitSignUp(asker: Pick<CodeAsker, 'mailboxKey'>): Promise<void>;
}

export interface CodeLimiterOptions {
  db: Db;
  clock: Clock;
  /** The `blind` index: the counts are kept by a keyed hash of the email, never the email. */
  blind: BlindIndex;
  limits: () => CodeLimits;
}

const PLACE = { collection: CODE_COUNTS, field: 'key' };

export function createCodeLimiter({ db, clock, blind, limits }: CodeLimiterOptions): CodeLimiter {
  const counts = db.collection<CodeCountRecord>(CODE_COUNTS);
  const keyed = (value: string) => blind.indexOf(value, PLACE);
  // Counts one more in a window of time, and says whether that is over its limit.
  const countIn =
    (start: number, end: number) =>
    async (key: string, limit: number): Promise<boolean> => {
      const counted = await counts.findOneAndUpdate(
        { _id: `${key}:${String(start)}` },
        { $inc: { count: 1 }, $setOnInsert: { expireAt: new Date(end) } },
        { upsert: true, returnDocument: 'after' },
      );
      return (counted?.count ?? 1) > limit;
    };
  const refusedUntil = (end: number, now: number) =>
    rateLimited(Math.max(1, Math.ceil((end - now) / 1000)));
  return Object.freeze({
    async hit({ emailNorm, mailboxKey, network }: CodeAsker) {
      const now = clock.now().getTime();
      const start = Math.floor(now / HOUR_MS) * HOUR_MS;
      const end = start + HOUR_MS;
      const max = limits();
      const isOver = countIn(start, end);
      const own = await Promise.all([
        isOver(`email:${keyed(emailNorm)}`, max.perEmail),
        isOver(`emailNetwork:${keyed(`${emailNorm} ${network}`)}`, max.perEmailNetwork),
        isOver(`mailbox:${keyed(mailboxKey)}`, max.perMailbox),
      ]);
      if (own.includes(true) || (await isOver('all', max.all))) throw refusedUntil(end, now);
    },
    async hitSignUp({ mailboxKey }: Pick<CodeAsker, 'mailboxKey'>) {
      const now = clock.now();
      const today = istDay(now);
      const end = istDayStart(nextIstDay(today)).getTime();
      const max = limits();
      const isOver = countIn(istDayStart(today).getTime(), end);
      if (
        (await isOver(`signUpMailbox:${keyed(mailboxKey)}`, max.signUpPerMailboxDay)) ||
        (await isOver('signUpAll', max.signUpAllDay))
      ) {
        throw refusedUntil(end, now.getTime());
      }
    },
  });
}

export type CodeCheck =
  | { result: 'ok'; accountId: string }
  | { result: 'wrong'; attemptsLeft: number }
  /** No such challenge, or it is used, past its end or out of tries. */
  | { result: 'gone' };

export interface Codes {
  /** A new code of the account, in place of its earlier codes of the purpose. */
  issue(input: {
    purpose: IdentityCodePurpose;
    accountId: string;
  }): Promise<{ challengeId: string; code: string }>;
  /**
   * Checks a typed code: each check takes one try first, and the code works once, by a
   * conditional update, so two checks at once never both pass.
   */
  check(input: {
    purpose: IdentityCodePurpose;
    challengeId: string;
    code: string;
    /**
     * `false`: a right code still takes its try but is not spent yet; `consume` spends it once
     * the rest of the step is right too (a reset's authenticator, D-491).
     */
    spend?: boolean;
  }): Promise<CodeCheck>;
  /** Spends a right code that a `check` with `spend: false` kept: `false` when it is gone. */
  consume(input: { purpose: IdentityCodePurpose; challengeId: string }): Promise<boolean>;
}

export interface CodesOptions {
  db: Db;
  clock: Clock;
  hasher: CodeHasher;
}

export function createCodes({ db, clock, hasher }: CodesOptions): Codes {
  const codes = db.collection<CodeRecord>(CODES);
  return Object.freeze<Codes>({
    async issue({ purpose, accountId }) {
      const now = clock.now();
      const challengeId = randomToken(CHALLENGE_BYTES);
      const code = randomDigits(CODE_DIGITS);
      await codes.deleteMany({ accountId, purpose });
      await codes.insertOne({
        _id: challengeId,
        purpose,
        accountId,
        hash: hasher.hash(code, { purpose: HASH_PURPOSE, ref: challengeId }),
        attempts: 0,
        expiresAt: new Date(now.getTime() + CODE_VALID_MINUTES * MINUTE_MS),
        usedAt: null,
        createdAt: now,
      });
      return { challengeId, code };
    },
    async check({ purpose, challengeId, code, spend = true }) {
      const now = clock.now();
      const claimed = await codes.findOneAndUpdate(
        {
          _id: challengeId,
          purpose,
          usedAt: null,
          expiresAt: { $gt: now },
          attempts: { $lt: CODE_ATTEMPTS },
        },
        { $inc: { attempts: 1 } },
        { returnDocument: 'after' },
      );
      if (claimed === null) return { result: 'gone' };
      if (!hasher.verify(code, claimed.hash, { purpose: HASH_PURPOSE, ref: challengeId })) {
        return { result: 'wrong', attemptsLeft: CODE_ATTEMPTS - claimed.attempts };
      }
      if (!spend) return { result: 'ok', accountId: claimed.accountId };
      const used = await codes.updateOne(
        { _id: challengeId, usedAt: null },
        { $set: { usedAt: now } },
      );
      return used.modifiedCount === 1
        ? { result: 'ok', accountId: claimed.accountId }
        : { result: 'gone' };
    },
    async consume({ purpose, challengeId }) {
      const now = clock.now();
      const used = await codes.updateOne(
        { _id: challengeId, purpose, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      return used.modifiedCount === 1;
    },
  });
}
