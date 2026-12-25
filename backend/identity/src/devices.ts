import { hashToken, randomToken } from '@beautinique/backend-crypto';
import { defineCollection, timeOf } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { APPS, type App } from '@beautinique/shared-contracts';
import { ObjectId, type Db } from 'mongodb';

export const DEVICES = 'devices';

/** A device cookie's value: 16 random bytes (SR-093), in base64url. */
export const DEVICE_TOKEN_BYTES = 16;
/** The device cookie lasts a year (SR-093). */
export const DEVICE_COOKIE_SECONDS = 365 * 24 * 60 * 60;
/** A device that has not signed in for this long is forgotten, past its cookie's year. */
export const DEVICE_KEEP_DAYS = 400;

const DEVICE_TOKEN = /^[A-Za-z0-9_-]{22}$/;

export interface DeviceRecord {
  _id: ObjectId;
  /** SHA-256 of the cookie's value: the value itself is only in the browser. */
  tokenHash: string;
  app: App;
  createdAt: Date;
  lastSeenAt: Date;
}

/**
 * The browsers that sign in (D-489 rule 3): a device cookie's hash and the app, no account and no
 * fingerprint (SR-093). A session and a sign-in ticket are bound to one; the push of the owner's
 * alerts outlives a session on it (D-401).
 */
export const devicesCollection = defineCollection({
  name: DEVICES,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['tokenHash', 'app', 'createdAt', 'lastSeenAt'],
    properties: {
      tokenHash: { bsonType: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
      app: { enum: [...APPS] },
      createdAt: { bsonType: 'date' },
      lastSeenAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'tokenHash_unique', key: { tokenHash: 1 }, unique: true },
    {
      name: 'lastSeenAt_ttl',
      key: { lastSeenAt: 1 },
      expireAfterSeconds: DEVICE_KEEP_DAYS * 24 * 60 * 60,
    },
  ],
  expiry: { ttlIndex: 'lastSeenAt_ttl' },
  accountDelete: {
    none: 'A device holds no account and no person: only the hash of its cookie and the app.',
  },
});

export interface DeviceAt {
  deviceId: string;
  /** The device's cookie: the request's own, or a new one when it had none that is known. */
  cookie: string;
}

export interface Devices {
  /** The device of the cookie, seen now; or a new device with a new cookie. */
  ensure(cookie: string | undefined, app: App): Promise<DeviceAt>;
  /** The device of the cookie, if it is one. */
  find(cookie: string | undefined): Promise<string | undefined>;
}

export function createDevices(db: Db, clock: Clock): Devices {
  const devices = db.collection<DeviceRecord>(DEVICES);
  const hashOf = (cookie: string | undefined) =>
    cookie !== undefined && DEVICE_TOKEN.test(cookie) ? hashToken(cookie) : undefined;

  return Object.freeze({
    async ensure(cookie: string | undefined, app: App): Promise<DeviceAt> {
      const now = clock.now();
      const tokenHash = hashOf(cookie);
      if (cookie !== undefined && tokenHash !== undefined) {
        const seen = await devices.findOneAndUpdate(
          { tokenHash },
          { $set: { lastSeenAt: now } },
          { projection: { _id: 1 } },
        );
        if (seen !== null) return { deviceId: seen._id.toHexString(), cookie };
      }
      const newCookie = randomToken(DEVICE_TOKEN_BYTES);
      const _id = new ObjectId();
      await devices.insertOne({
        _id,
        tokenHash: hashToken(newCookie),
        app,
        createdAt: now,
        lastSeenAt: now,
      });
      return { deviceId: _id.toHexString(), cookie: newCookie };
    },

    async find(cookie: string | undefined): Promise<string | undefined> {
      const tokenHash = hashOf(cookie);
      if (tokenHash === undefined) return undefined;
      const found = await devices.findOne({ tokenHash }, { projection: { _id: 1 }, ...timeOf() });
      return found?._id.toHexString();
    },
  });
}
