import { isDuplicateKey } from '@beautinique/backend-mongo';
import { istDay, type Clock } from '@beautinique/shared-clock';
import { mediaSettings, type MediaDayLimit } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import { UPLOAD_DAYS, type UploadDayRecord } from './records.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** One day limit: the day is full at the files or the bytes, whichever comes first. */
export interface DayLimit {
  files: number;
  bytes: number;
}

export type DayLimits = Readonly<Record<MediaDayLimit, DayLimit>>;

/** The settings' values until the owner changes them (SR-008, D-495 rule 4). */
export const DEFAULT_DAY_LIMITS: DayLimits = Object.freeze({
  common: Object.freeze({
    files: mediaSettings.commonFiles.defaultValue,
    bytes: mediaSettings.commonBytes.defaultValue,
  }),
  seller_catalog: Object.freeze({
    files: mediaSettings.sellerCatalogFiles.defaultValue,
    bytes: mediaSettings.sellerCatalogBytes.defaultValue,
  }),
});

/** The start of the IST day after `day` (`YYYY-MM-DD`), as an instant. */
export function nextIstDayStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - IST_OFFSET_MS + DAY_MS);
}

export interface UploadDays {
  /**
   * Counts one upload of `bytes` in the account's day, or says that the day is full (and counts
   * nothing). One update, so two uploads at once never both pass the last place.
   */
  take(input: { accountId: string; dayLimit: MediaDayLimit; bytes: number }): Promise<boolean>;
  /** Seconds until the account's day is over: what a full day's 429 says in `Retry-After`. */
  secondsToNextDay(): number;
}

export function createUploadDays(options: {
  db: Db;
  clock: Clock;
  limits: () => DayLimits;
}): UploadDays {
  const days = options.db.collection<UploadDayRecord>(UPLOAD_DAYS);
  return {
    async take({ accountId, dayLimit, bytes }) {
      const limit = options.limits()[dayLimit];
      if (bytes > limit.bytes) return false;
      const day = istDay(options.clock.now());
      try {
        // A day that is full matches nothing, so the upsert tries a second record with the same id.
        await days.updateOne(
          {
            _id: `${accountId}:${day}:${dayLimit}`,
            files: { $lt: limit.files },
            bytes: { $lte: limit.bytes - bytes },
          },
          {
            $inc: { files: 1, bytes },
            $setOnInsert: {
              accountId,
              expireAt: new Date(nextIstDayStart(day).getTime() + DAY_MS),
            },
          },
          { upsert: true },
        );
        return true;
      } catch (error) {
        if (isDuplicateKey(error)) return false;
        throw error;
      }
    },
    secondsToNextDay() {
      const now = options.clock.now();
      return Math.max(
        1,
        Math.ceil((nextIstDayStart(istDay(now)).getTime() - now.getTime()) / 1000),
      );
    },
  };
}
