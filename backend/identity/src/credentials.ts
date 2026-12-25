import { randomBytes } from 'node:crypto';

import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import { validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db } from 'mongodb';

import type { LeakCheck } from './leak-check.ts';
import {
  ARGON2,
  hashPassword,
  needsRehash,
  PASSWORD_PROBLEM_MESSAGES,
  passwordProblem,
  verifyPassword,
} from './password.ts';

export const CREDENTIALS = 'credentials';

export interface CredentialRecord {
  /** The account's id. */
  _id: string;
  /** argon2id as a PHC string (SR-013). */
  hash: string;
  /** The leak check could not be asked when it was set: it is asked again at the next sign-in. */
  leakCheckPending: boolean;
  changedAt: Date;
  /** How many sign-ins it has finished (`countSignIn`). */
  signIns?: number;
}

/** An account's password (SR-013): its argon2id hash only. */
export const credentialsCollection = defineCollection({
  name: CREDENTIALS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: ['hash', 'leakCheckPending', 'changedAt'],
    properties: {
      _id: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      hash: { bsonType: 'string', pattern: '^\\$argon2id\\$' },
      leakCheckPending: { bsonType: 'bool' },
      changedAt: { bsonType: 'date' },
      signIns: { bsonType: 'int', minimum: 1 },
    },
  },
  indexes: [],
  expiry: { job: 'The account delete removes it with its account.' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection<CredentialRecord>(CREDENTIALS)
        .deleteOne({ _id: accountId.toHexString() }, { session });
    },
  },
});

/** What the app shows for a password that a leak has. */
export const LEAKED_MESSAGE =
  'This password has appeared in a data leak. Choose a password you have not used elsewhere.';

/** A new password, checked and hashed, waiting to be written (in a transaction of its own). */
export interface PreparedPassword {
  hash: string;
  leakCheckPending: boolean;
}

export interface Credentials {
  /**
   * Checks a new password's length and asks the leak check (SR-013): a password that is too short,
   * too long or leaked is a 400 that says why. When the leak check cannot be asked the password is
   * taken and marked, so it is asked again. The hash is not written yet: a reset or a setup writes
   * it only once its codes are right.
   */
  prepare(password: string): Promise<PreparedPassword>;
  /** Writes a prepared password as the account's. */
  save(accountId: string, prepared: PreparedPassword, session?: ClientSession): Promise<void>;
  /**
   * Sets the account's password, after its length and the leak check (SR-013): a password that is
   * too short, too long or leaked is a 400 that says why. When the leak check cannot be asked the
   * password is taken and marked, so it is asked again.
   */
  set(accountId: string, password: string, session?: ClientSession): Promise<void>;
  /**
   * When the account's password was set, if this is it; `undefined` when it is not. A hash of old
   * settings is made again with the new, for the same password.
   */
  check(accountId: string, password: string): Promise<Date | undefined>;
  /**
   * Counts a sign-in in the transaction that opens its session: `false` when the account's password
   * is no longer the one set at `changedAt` (any one, when that is not known). It is a write, not
   * only a read, so that a change of the password at the same moment waits for the sign-in, or the
   * sign-in for the change.
   */
  countSignIn(
    accountId: string,
    changedAt: Date | undefined,
    session: ClientSession,
  ): Promise<boolean>;
  /** Takes as long as a check, for no account: a sign-in that has none answers as late (SR-019). */
  checkNone(password: string): Promise<void>;
  /**
   * For a password the leak check could not ask when it was set: asks again (SR-013). `leaked` when
   * it is in a leak; a clean answer takes the mark away, and no answer keeps it for the next time.
   */
  recheckLeak(accountId: string, password: string): Promise<'leaked' | 'ok'>;
}

export function createCredentials(db: Db, clock: Clock, leakCheck: LeakCheck): Credentials {
  const credentials = db.collection<CredentialRecord>(CREDENTIALS);
  // A hash of the settings now that no password has: what `checkNone` checks against.
  const unpadded = (bytes: number) => randomBytes(bytes).toString('base64').replace(/=+$/, '');
  const { memory, passes, parallelism, tagLength } = ARGON2;
  const none = `$argon2id$v=19$m=${String(memory)},t=${String(passes)},p=${String(parallelism)}$${unpadded(16)}$${unpadded(tagLength)}`;
  const write = async (
    accountId: string,
    hash: string,
    leakCheckPending: boolean,
    session?: ClientSession,
  ) => {
    await credentials.updateOne(
      { _id: accountId },
      { $set: { hash, leakCheckPending, changedAt: clock.now() } },
      { upsert: true, ...(session === undefined ? {} : { session }) },
    );
  };
  const prepare = async (password: string): Promise<PreparedPassword> => {
    const problem = passwordProblem(password);
    if (problem !== undefined) {
      throw validationFailed([{ path: 'password', message: PASSWORD_PROBLEM_MESSAGES[problem] }]);
    }
    const leak = await leakCheck.check(password);
    if (leak === 'leaked') {
      throw validationFailed([{ path: 'password', message: LEAKED_MESSAGE }]);
    }
    return { hash: await hashPassword(password), leakCheckPending: leak === 'unknown' };
  };
  const save = async (accountId: string, prepared: PreparedPassword, session?: ClientSession) => {
    await write(accountId, prepared.hash, prepared.leakCheckPending, session);
  };
  return Object.freeze({
    prepare,
    save,
    async set(accountId: string, password: string, session?: ClientSession) {
      await save(accountId, await prepare(password), session);
    },
    async check(accountId: string, password: string) {
      const stored = await credentials.findOne({ _id: accountId }, timeOf());
      if (stored === null) return undefined;
      if (!(await verifyPassword(password, stored.hash))) return undefined;
      if (needsRehash(stored.hash)) {
        // Only in the place of the hash it was checked against: a password set since stays.
        await credentials.updateOne(
          { _id: accountId, hash: stored.hash },
          { $set: { hash: await hashPassword(password) } },
        );
      }
      return stored.changedAt;
    },
    async countSignIn(accountId: string, changedAt: Date | undefined, session: ClientSession) {
      const counted = await credentials.updateOne(
        { _id: accountId, ...(changedAt === undefined ? {} : { changedAt }) },
        { $inc: { signIns: 1 } },
        { session },
      );
      return counted.modifiedCount === 1;
    },
    async checkNone(password: string) {
      await verifyPassword(password, none);
    },
    async recheckLeak(accountId: string, password: string) {
      const stored = await credentials.findOne(
        { _id: accountId },
        { projection: { leakCheckPending: 1, changedAt: 1 }, ...timeOf() },
      );
      if (stored?.leakCheckPending !== true) return 'ok';
      const leak = await leakCheck.check(password);
      if (leak === 'leaked') return 'leaked';
      if (leak === 'clean') {
        // Only of the password that was asked about: one set since keeps its own mark.
        await credentials.updateOne(
          { _id: accountId, leakCheckPending: true, changedAt: stored.changedAt },
          { $set: { leakCheckPending: false } },
        );
      }
      return 'ok';
    },
  });
}
