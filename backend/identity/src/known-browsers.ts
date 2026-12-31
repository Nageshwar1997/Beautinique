import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db } from 'mongodb';

import { DEVICE_KEEP_DAYS } from './devices.ts';

export const KNOWN_BROWSERS = 'known_browsers';

export interface KnownBrowserRecord {
  accountId: string;
  /** The device of the browser's cookie (SR-093): random, and no fingerprint. */
  deviceId: string;
  /** The last sign-in there: the record goes when its device would. */
  seenAt: Date;
}

/**
 * The browsers that an account with no authenticator signed in from (D-554 rule 7): in one of them the
 * password alone signs in, and in any other a code goes to the email first.
 */
export const knownBrowsersCollection = defineCollection({
  name: KNOWN_BROWSERS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['accountId', 'deviceId', 'seenAt'],
    properties: {
      accountId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      deviceId: { bsonType: 'string', pattern: '^[a-f0-9]{24}$' },
      seenAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'accountId_deviceId_unique', key: { accountId: 1, deviceId: 1 }, unique: true },
    {
      name: 'seenAt_ttl',
      key: { seenAt: 1 },
      expireAfterSeconds: DEVICE_KEEP_DAYS * 24 * 60 * 60,
    },
  ],
  expiry: { ttlIndex: 'seenAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(KNOWN_BROWSERS)
        .deleteMany({ accountId: accountId.toHexString() }, { session });
    },
  },
});

export interface KnownBrowsers {
  has(accountId: string, deviceId: string): Promise<boolean>;
  /** Keeps the browser of a sign-in that is done, in its transaction. */
  keep(accountId: string, deviceId: string, session: ClientSession): Promise<void>;
  /** Every browser is a new one again: the password was reset. */
  forget(accountId: string, session: ClientSession): Promise<void>;
}

export function createKnownBrowsers(db: Db, clock: Clock): KnownBrowsers {
  const browsers = db.collection<KnownBrowserRecord>(KNOWN_BROWSERS);
  return Object.freeze({
    async has(accountId: string, deviceId: string) {
      const found = await browsers.findOne(
        { accountId, deviceId },
        { projection: { _id: 1 }, ...timeOf() },
      );
      return found !== null;
    },
    async keep(accountId: string, deviceId: string, session: ClientSession) {
      await browsers.updateOne(
        { accountId, deviceId },
        { $set: { seenAt: clock.now() } },
        { upsert: true, ...timeOf(session) },
      );
    },
    async forget(accountId: string, session: ClientSession) {
      await browsers.deleteMany({ accountId }, timeOf(session));
    },
  });
}
