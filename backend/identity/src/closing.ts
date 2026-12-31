import { createSealer, type SealingKey } from '@beautinique/backend-crypto';
import { createHold } from '@beautinique/backend-crypto/mongo';
import { dailyJob, type Outbox, type TimerHandler } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import {
  accountErasedEvent,
  legalHoldEnd,
  STORE_STAFF_KEPT_DAYS,
  type ClosedWhy,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';

import { ACCOUNTS, type AccountRecord } from './accounts.ts';
import { appendAudit } from './audit-trail.ts';
import { AUTHENTICATORS } from './authenticators.ts';
import { noteClosed } from './closed-accounts.ts';
import { identityCollections } from './collections.ts';
import { CONSENTS } from './consents.ts';
import { CREDENTIALS } from './credentials.ts';
import {
  GRANTS,
  NATIONAL_GRANTS,
  SELLER_GRANTS,
  STORE_GRANTS,
  STORE_LIMITS,
  SUB_ROLE_GRANTS,
  type SellerGrantRecord,
  type StoreGrantRecord,
  type StoreLimitRecord,
} from './grant-records.ts';
import { STORE_INVITES, type StoreInviteRecord } from './invite-records.ts';

const DAY_MS = 86_400_000;
const idOf = (id: string): ObjectId => ObjectId.createFromHexString(id);

/**
 * What of an account the legal hold keeps, sealed (docs/ARCHITECTURE.md §10.3 rule 4): who it was,
 * what it agreed to and which roles it had.
 */
export const HELD_COLLECTIONS: readonly string[] = [
  ACCOUNTS,
  CONSENTS,
  GRANTS,
  SUB_ROLE_GRANTS,
  NATIONAL_GRANTS,
  SELLER_GRANTS,
  STORE_GRANTS,
];

/** What goes with the account and is in no copy, and why. */
export const NOT_HELD: ReadonlyMap<string, string> = new Map([
  [CREDENTIALS, 'The hash of a password proves nothing to anyone, and could only be attacked.'],
  [AUTHENTICATORS, 'The secret of an authenticator, the same.'],
]);

/** A closing that somebody did, or that happened by itself. */
export interface ClosingCause {
  why: ClosedWhy;
  /** The part of the system that closes it: `laptop` for the command, `identity` for the job. */
  system: 'laptop' | 'identity';
  requestId: string;
}

export interface Closing {
  /**
   * Closes one account for good (D-554 rule 12), in one transaction: a sealed copy of what the legal
   * hold keeps, everything of the account deleted, its id on the list of the closed ones, the audit
   * entry and the event that every other service deletes by. `false` when it was gone already, or
   * when `still` says no by then.
   */
  close(
    accountId: ObjectId,
    cause: ClosingCause,
    still?: (session: ClientSession) => Promise<boolean>,
  ): Promise<boolean>;
  /** The stores that an account owns: they close with it (D-554 rule 13). */
  storesOf(accountId: string): Promise<string[]>;
  /** The role in somebody else's store of an account that has, or had, one. */
  roleOf(accountId: string): Promise<StoreGrantRecord | undefined>;
  /** The people of these stores, those whose role has ended too. */
  staffOf(sellerIds: readonly string[]): Promise<StoreGrantRecord[]>;
  /** How many invites of these stores wait for an answer. */
  invitesOf(sellerIds: readonly string[]): Promise<number>;
  /**
   * Closes an account and, of an owner, the store: first the account of each of its people, then the
   * owner's own with the store's invites and counts. Each account is a transaction of its own, so a
   * run that stopped half-way is done by the next one. How many accounts it closed.
   */
  closeWithStore(
    account: Pick<AccountRecord, '_id'>,
    cause: Omit<ClosingCause, 'why'>,
  ): Promise<{ closed: boolean; staff: number }>;
  /** Closes the account of each role of a store that ended 30 days ago (D-554 rule 9). */
  closeEnded(requestId: string): Promise<number>;
}

export interface ClosingDeps {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  /** The public key that the copies are sealed with: nothing here can open one (SR-097). */
  holdKey: SealingKey;
}

// Somebody joined the store while its people's accounts were being closed.
class StoreHasPeople extends Error {}

/** How often the people of a store are read again, when one more joined it meanwhile. */
const ROUNDS = 5;

export function createClosing({ client, db, clock, outbox, holdKey }: ClosingDeps): Closing {
  const hold = createHold({
    sealer: createSealer({ service: 'identity', key: holdKey }),
    collections: identityCollections,
    clock,
  });
  const accounts = db.collection<AccountRecord>(ACCOUNTS);
  const sellerGrants = db.collection<SellerGrantRecord>(SELLER_GRANTS);
  const storeGrants = db.collection<StoreGrantRecord>(STORE_GRANTS);
  const storeInvites = db.collection<StoreInviteRecord>(STORE_INVITES);

  async function erase(
    account: AccountRecord,
    { why, system, requestId }: ClosingCause,
    session: ClientSession,
  ): Promise<void> {
    const { _id } = account;
    const accountId = _id.toHexString();
    const eraseAt = legalHoldEnd(clock.now());
    for (const collection of HELD_COLLECTIONS) {
      const filter = collection === ACCOUNTS ? { _id } : { accountId };
      await hold.holdFound(db, session, { collection, filter, accountId: _id, eraseAt });
    }
    for (const { accountDelete } of identityCollections.specs.values()) {
      if ('run' in accountDelete) await accountDelete.run({ db, session, accountId: _id });
    }
    await noteClosed(db, clock, account, session);
    const target = { type: 'account', id: accountId };
    await appendAudit(outbox, db, session, {
      name: 'account.closed',
      target,
      version: 0,
      before: null,
      after: { why },
      context: { actor: null, requestId, ip: null, browser: null },
      system,
    });
    await outbox.append(db, session, accountErasedEvent, {
      aggregate: { ...target, version: 0 },
      actor: { type: 'system', id: system },
      correlationId: requestId,
      causationId: requestId,
      // Only the sellers' family closes yet: the others say their app with their own closing.
      data: { accountId, app: 'seller', why },
    });
  }

  const close: Closing['close'] = (accountId, cause, still) =>
    withTransaction(
      client,
      async (session) => {
        const account = await accounts.findOne({ _id: accountId }, { session });
        if (account === null) return false;
        if (still !== undefined && !(await still(session))) return false;
        await erase(account, cause, session);
        return true;
      },
      { clock },
    );

  const storesOf = async (accountId: string): Promise<string[]> => {
    const owned = await sellerGrants.find({ accountId }, timeOf()).toArray();
    return owned.map(({ sellerId }) => sellerId);
  };
  const staffOf = (sellerIds: readonly string[]) =>
    storeGrants
      .find({ sellerId: { $in: [...sellerIds] } }, timeOf())
      .sort({ _id: 1 })
      .toArray();

  return Object.freeze({
    close,
    storesOf,
    roleOf: async (accountId: string) =>
      (await storeGrants.findOne({ accountId }, timeOf())) ?? undefined,
    staffOf,
    invitesOf: (sellerIds: readonly string[]) =>
      storeInvites.countDocuments({ sellerId: { $in: [...sellerIds] } }, timeOf()),

    async closeWithStore({ _id }: Pick<AccountRecord, '_id'>, cause: Omit<ClosingCause, 'why'>) {
      const accountId = _id.toHexString();
      let staff = 0;
      for (let round = 1; ; round += 1) {
        const stores = await storesOf(accountId);
        for (const person of await staffOf(stores)) {
          if (await close(idOf(person.accountId), { ...cause, why: 'storeClosed' })) staff += 1;
        }
        try {
          const closed = await close(_id, { ...cause, why: 'asked' }, async (session) => {
            const mine = await sellerGrants.find({ accountId }, { session }).toArray();
            const sellerIds = mine.map(({ sellerId }) => sellerId);
            // An invite accepted by now has given its role: that person's account closes first.
            if (
              (await storeGrants.countDocuments({ sellerId: { $in: sellerIds } }, { session })) > 0
            ) {
              throw new StoreHasPeople();
            }
            await storeInvites.deleteMany({ sellerId: { $in: sellerIds } }, { session });
            await db
              .collection<StoreLimitRecord>(STORE_LIMITS)
              .deleteMany({ _id: { $in: sellerIds } }, { session });
            return true;
          });
          return { closed, staff };
        } catch (error) {
          if (!(error instanceof StoreHasPeople) || round >= ROUNDS) throw error;
        }
      }
    },

    async closeEnded(requestId: string) {
      const longAgo = {
        validUntil: { $lte: new Date(clock.now().getTime() - STORE_STAFF_KEPT_DAYS * DAY_MS) },
      };
      let closed = 0;
      for (const { accountId } of await storeGrants.find(longAgo, timeOf()).toArray()) {
        const gone = await close(
          idOf(accountId),
          { why: 'roleEnded', system: 'identity', requestId },
          // The Account Owner may have given a role again since the list was read.
          async (session) =>
            (await storeGrants.findOne({ accountId, ...longAgo }, { session })) !== null,
        );
        if (gone) closed += 1;
      }
      return closed;
    },
  });
}

/** The daily job's kind, and its IST time: before anyone is at work. */
export const STORE_ROLES_ENDED_JOB = Object.freeze({
  kind: 'identity.storeRoles.ended',
  at: Object.freeze({ hour: 3, minute: 0 }),
});

/** Every day, the account of each role of a store that ended 30 days ago is closed (D-554 rule 9). */
export const storeRolesEndedJob = (
  closing: Pick<Closing, 'closeEnded'>,
  requestId: () => string,
): TimerHandler =>
  dailyJob({
    ...STORE_ROLES_ENDED_JOB,
    run: async () => {
      await closing.closeEnded(requestId());
    },
  });
