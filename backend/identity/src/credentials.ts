import { defineCollection } from '@beautinique/backend-mongo';
import { validationFailed } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db } from 'mongodb';

import type { LeakCheck } from './leak-check.ts';
import {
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

export interface Credentials {
  /**
   * Sets the account's password, after its length and the leak check (SR-013): a password that is
   * too short, too long or leaked is a 400 that says why. When the leak check cannot be asked the
   * password is taken and marked, so it is asked again.
   */
  set(accountId: string, password: string, session?: ClientSession): Promise<void>;
  /** Whether the password is the account's; a hash of old settings is made again with the new. */
  check(accountId: string, password: string): Promise<boolean>;
}

export function createCredentials(db: Db, clock: Clock, leakCheck: LeakCheck): Credentials {
  const credentials = db.collection<CredentialRecord>(CREDENTIALS);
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
  return Object.freeze({
    async set(accountId: string, password: string, session?: ClientSession) {
      const problem = passwordProblem(password);
      if (problem !== undefined) {
        throw validationFailed([{ path: 'password', message: PASSWORD_PROBLEM_MESSAGES[problem] }]);
      }
      const leak = await leakCheck.check(password);
      if (leak === 'leaked') {
        throw validationFailed([{ path: 'password', message: LEAKED_MESSAGE }]);
      }
      await write(accountId, await hashPassword(password), leak === 'unknown', session);
    },
    async check(accountId: string, password: string) {
      const stored = await credentials.findOne({ _id: accountId });
      if (stored === null) return false;
      if (!(await verifyPassword(password, stored.hash))) return false;
      if (needsRehash(stored.hash)) {
        await write(accountId, await hashPassword(password), stored.leakCheckPending);
      }
      return true;
    },
  });
}
