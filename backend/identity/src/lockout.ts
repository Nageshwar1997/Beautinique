import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import { networkOf } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import type { LockRules } from './settings.ts';

export const SIGN_IN_FAILURES = 'sign_in_failures';
export const SIGN_IN_LOCKS = 'sign_in_locks';

const MINUTE_MS = 60_000;

export interface FailureRecord {
  _id: ObjectId;
  accountId: string;
  /** The IP's network: an IPv4 address, or an IPv6 /64. */
  network: string;
  at: Date;
  expireAt: Date;
}

export interface LockRecord {
  /** `<accountId>:<network>`, or `<accountId>:*` for the whole account. */
  _id: string;
  accountId: string;
  network: string | null;
  until: Date;
}

/** The wrong passwords of the window (D-182): kept in the database, so a restart loses none (R-010). */
export const signInFailuresCollection = defineCollection({
  name: SIGN_IN_FAILURES,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'network', 'at', 'expireAt'],
    properties: {
      accountId: { bsonType: 'string' },
      network: { bsonType: 'string' },
      at: { bsonType: 'date' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId_network_at', key: { accountId: 1, network: 1, at: 1 } },
    { name: 'accountId_at', key: { accountId: 1, at: 1 } },
    { name: 'network_at_accountId', key: { network: 1, at: 1, accountId: 1 } },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(SIGN_IN_FAILURES)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** The locks now: of one network on one account, or of the whole account (D-182). */
export const signInLocksCollection = defineCollection({
  name: SIGN_IN_LOCKS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'network', 'until'],
    properties: {
      accountId: { bsonType: 'string' },
      network: { bsonType: ['string', 'null'] },
      until: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 } },
    { name: 'until_ttl', key: { until: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'until_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(SIGN_IN_LOCKS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

/** What the window holds, after one more wrong password. */
export interface FailureCounts {
  /** On this account from this network. */
  onNetwork: number;
  /** On this account from every network. */
  onAccount: number;
  /** Accounts with a wrong password from this network. */
  accountsFromNetwork: number;
}

export interface LockDecision {
  network: boolean;
  account: boolean;
  spray: boolean;
}

/** The rules of D-182, on the window's counts: lock the network, the account, and tell the owner. */
export function lockDecision(counts: FailureCounts, rules: LockRules): LockDecision {
  return {
    network: counts.onNetwork >= rules.networkFailures,
    account: counts.onAccount >= rules.accountFailures,
    spray: counts.accountsFromNetwork >= rules.sprayAccounts,
  };
}

export interface Lock {
  scope: 'network' | 'account';
  until: Date;
}

/** A lock that was just placed: a security event and the owner's alert. */
export interface LockedEvent extends Lock {
  accountId: string;
  network: string;
}

export interface LockoutOptions {
  db: Db;
  clock: Clock;
  rules: () => LockRules;
  onLocked: (event: LockedEvent) => Promise<void>;
  /** One network has wrong passwords on many accounts: a password spray (the owner's alert). */
  onSpray: (network: string) => Promise<void>;
}

export interface Lockout {
  /** The lock on this account from this IP now, the latest one, or `undefined`. */
  lockOf(accountId: string, ip: string): Promise<Lock | undefined>;
  /**
   * Counts one wrong password and places the locks it calls for. While a lock is on, a wrong
   * password is not counted (D-182). Answers the lock now, if there is one.
   */
  recordFailure(accountId: string, ip: string): Promise<Lock | undefined>;
  /**
   * Lifts every lock of the account and forgets its counted failures, in the transaction of the
   * step that set a new password: a reset, or a setup with its authenticator (D-182).
   */
  lift(accountId: string, session: ClientSession): Promise<void>;
}

const latest = (locks: readonly Lock[]): Lock | undefined =>
  locks.reduce<Lock | undefined>(
    (found, lock) => (found === undefined || lock.until > found.until ? lock : found),
    undefined,
  );

export function createLockout({ db, clock, rules, onLocked, onSpray }: LockoutOptions): Lockout {
  const failures = db.collection<FailureRecord>(SIGN_IN_FAILURES);
  const locks = db.collection<LockRecord>(SIGN_IN_LOCKS);

  async function lockOf(accountId: string, ip: string): Promise<Lock | undefined> {
    const found = await locks
      .find(
        {
          _id: { $in: [`${accountId}:*`, `${accountId}:${networkOf(ip)}`] },
          until: { $gt: clock.now() },
        },
        timeOf(),
      )
      .toArray();
    return latest(
      found.map((lock) => ({
        scope: lock.network === null ? 'account' : 'network',
        until: lock.until,
      })),
    );
  }

  async function place(accountId: string, network: string | null, until: Date): Promise<void> {
    await locks.updateOne(
      { _id: `${accountId}:${network ?? '*'}` },
      { $set: { accountId, network }, $max: { until } },
      { upsert: true },
    );
  }

  return Object.freeze({
    lockOf,
    async recordFailure(accountId: string, ip: string) {
      const locked = await lockOf(accountId, ip);
      if (locked !== undefined) return locked;
      const now = clock.now();
      const { networkFailures, accountFailures, windowMinutes, ...minutes } = rules();
      const since = new Date(now.getTime() - windowMinutes * MINUTE_MS);
      const network = networkOf(ip);
      await failures.insertOne({
        _id: new ObjectId(),
        accountId,
        network,
        at: now,
        expireAt: new Date(now.getTime() + windowMinutes * MINUTE_MS),
      });
      const [onNetwork, onAccount, accounts] = await Promise.all([
        failures.countDocuments({ accountId, network, at: { $gte: since } }, timeOf()),
        failures.countDocuments({ accountId, at: { $gte: since } }, timeOf()),
        failures.distinct('accountId', { network, at: { $gte: since } }, timeOf()),
      ]);
      const decision = lockDecision(
        { onNetwork, onAccount, accountsFromNetwork: accounts.length },
        { networkFailures, accountFailures, windowMinutes, ...minutes },
      );
      const placed: LockedEvent[] = [];
      if (decision.network) {
        const until = new Date(now.getTime() + minutes.networkLockMinutes * MINUTE_MS);
        await place(accountId, network, until);
        placed.push({ scope: 'network', until, accountId, network });
      }
      if (decision.account) {
        const until = new Date(now.getTime() + minutes.accountLockMinutes * MINUTE_MS);
        await place(accountId, null, until);
        placed.push({ scope: 'account', until, accountId, network });
      }
      for (const event of placed) await onLocked(event);
      if (decision.spray) await onSpray(network);
      return latest(placed.map(({ scope, until }) => ({ scope, until })));
    },
    async lift(accountId: string, session: ClientSession) {
      await failures.deleteMany({ accountId }, { session });
      await locks.deleteMany({ accountId }, { session });
    },
  });
}
