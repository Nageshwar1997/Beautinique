import { dailyJob, type TimerHandler } from '@beautinique/backend-events';
import type { MediaProvider, ObjectStorage, Page } from '@beautinique/backend-media';
import { istDay, type Clock } from '@beautinique/shared-clock';
import type { MediaPurpose } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import { throughProvider } from './assets.ts';
import type { MediaLogger } from './logger.ts';
import {
  assetIdOfName,
  ASSETS,
  MATCH_JOB,
  RETENTION_JOB,
  UNKNOWN_FILES,
  type AssetRecord,
  type AssetState,
  type FilePlace,
  type UnknownFileRecord,
} from './records.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** An upload never joined to a record goes after this long with no change (TASK 06 §3.4 rule 2). */
export const UNATTACHED_MS = DAY_MS;
/** How long the record of a deleted file stays, with no account and no hash (D-497 rule 3). */
export const DELETED_RECORD_DAYS = 30;
/** The files one daily run deletes at the provider and the storage; the rest go the next day. */
export const RETENTION_BATCH = 500;
/** One page of the provider's or the storage's list in the weekly match. */
export const MATCH_PAGE = 500;
/** The IST weekday of the day the weekly match is for: Saturday, so it runs on Sunday morning. */
export const MATCH_WEEKDAY = 6;

/** The states whose file is there, or may be (D-497 rule 2): any other file is unknown. */
const LIVE_STATES: readonly AssetState[] = ['uploaded', 'ready', 'attached', 'deleting'];

/** Media's own alerts (D-497 rule 2), raised through notify; one that it does not take throws. */
export type MediaAlertKind = 'media.match.unknown' | 'media.match.tooMany' | 'media.match.missing';
export type RaiseMediaAlert = (
  kind: MediaAlertKind,
  key: string,
  details: Readonly<Record<string, number>>,
) => Promise<void>;
type MatchAlert = Parameters<RaiseMediaAlert>;

/** What one daily run did: only counts, never a file or an account (SR-065). */
export interface RetentionCounts {
  /** Attached files whose delete date came. */
  expired: number;
  /** Uploads never joined to a record. */
  unattached: number;
  /** Turned back uploads whose records became deleted ones. */
  rejected: number;
  /** Files deleted at the provider or the storage. */
  deleted: number;
  /** Records of deleted files that went after their days. */
  purged: number;
  /** Files still to delete, for the next run. */
  left: number;
}

/** What one weekly match found and did. */
export interface MatchCounts {
  listed: number;
  unknown: number;
  /** Unknown files marked for the first time. */
  marked: number;
  /** Unknown files found again and deleted. */
  removed: number;
  /** Files of live records that the provider or the storage does not have. */
  missing: number;
  /** More unknown files than the setting allows: none was deleted or marked. */
  tooMany: boolean;
}

export interface Retention {
  /** The daily run (TASK 06 §3.4, D-497 rules 1 and 3). */
  daily(): Promise<RetentionCounts>;
  /**
   * The weekly match for an IST day (D-497 rule 2). An alert that notify does not take is only a
   * log line here; its job tells it again.
   */
  match(day: string): Promise<MatchCounts>;
  /** The two jobs' timers, for the ticker. */
  readonly jobs: readonly TimerHandler[];
}

export interface RetentionOptions {
  db: Db;
  clock: Clock;
  provider: MediaProvider;
  storage: ObjectStorage;
  purposes: ReadonlyMap<string, MediaPurpose>;
  logger: MediaLogger;
  raise: RaiseMediaAlert;
  /** The most unknown files one match may delete (the setting `media.match.unknownMax`). */
  unknownMax: () => number;
}

/** A listed file: where it is, its key there, and the asset id the key names. */
interface Listed {
  key: string;
  assetId: string;
}

/** The IST weekday of a day (`YYYY-MM-DD`): 0 is Sunday. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00.000Z`).getUTCDay();
}

/**
 * Media's retention (TASK 06 §3.4, D-497): a daily job that sends the attached files whose date came
 * and the uploads never joined to `deleting`, deletes those files, and removes the old records of
 * deleted files; and a weekly match of the provider's and the storage's lists with the records,
 * which deletes an unknown file only when two matches in a row found it.
 */
export function createRetention(options: RetentionOptions): Retention {
  const { db, clock, provider, storage, purposes, logger, raise } = options;
  const assets = db.collection<AssetRecord>(ASSETS);
  const marks = db.collection<UnknownFileRecord>(UNKNOWN_FILES);

  const remove = (place: FilePlace, key: string): Promise<void> =>
    throughProvider(() =>
      place === 'public' ? provider.remove(key) : storage.remove('private', key),
    );

  /** One page of a purpose's place: its keys, and the asset id each one names. */
  const pageOf = async (
    purpose: MediaPurpose,
    cursor: string | null,
  ): Promise<{ items: Listed[]; next: string | null }> => {
    if (purpose.visibility === 'public') {
      const page = await throughProvider(() =>
        provider.list({ folder: purpose.folder, cursor, limit: MATCH_PAGE }),
      );
      return {
        items: page.items.map((asset) => ({ key: asset.publicId, assetId: asset.publicId })),
        next: page.next,
      };
    }
    const prefix = `${purpose.folder}/`;
    const page: Page<{ key: string }> = await throughProvider(() =>
      storage.list({ bucket: 'private', prefix, cursor, limit: MATCH_PAGE }),
    );
    return {
      items: page.items.map((object) => ({
        key: object.key,
        // An upload's key and its kept file's key (D-499) name the same asset id.
        assetId: assetIdOfName(object.key.slice(prefix.length)),
      })),
      next: page.next,
    };
  };

  // What the last match found and notify has not taken yet. Told again by itself, not by a new match:
  // that one lists every folder again, which counts to the provider's hourly limit.
  let untold: readonly MatchAlert[] = [];
  const tell = async (): Promise<void> => {
    for (const alert of untold) {
      await raise(...alert);
      untold = untold.filter((other) => other !== alert);
    }
  };

  // Only the last whole IST day runs: the days a long sleep missed would do the same work again.
  const lastWholeDay = (): string => istDay(new Date(clock.now().getTime() - DAY_MS));

  async function deleteDue(): Promise<{ deleted: number; left: number }> {
    const due = await assets
      .find(
        { state: 'deleting' },
        { projection: { visibility: 1, key: 1 }, sort: { updatedAt: 1 }, limit: RETENTION_BATCH },
      )
      .toArray();
    const removed: string[] = [];
    let deleted = 0;
    try {
      for (const record of due) {
        // The legal hold's copy (ST-7, D-262) joins here, before the file goes.
        await remove(record.visibility, record.key);
        removed.push(record._id);
      }
    } finally {
      // The files removed so far are deleted ones, even when a later one stopped the run: one
      // write for them all. A file removed but not marked is removed again next time, which is
      // no error.
      if (removed.length > 0) {
        const now = clock.now();
        const done = await assets.updateMany(
          { _id: { $in: removed }, state: 'deleting' },
          {
            $set: { state: 'deleted', deletedAt: now, updatedAt: now, hash: null },
            $unset: { accountId: '', deleteAt: '' },
          },
        );
        deleted = done.modifiedCount;
      }
    }
    const left =
      due.length < RETENTION_BATCH ? 0 : await assets.countDocuments({ state: 'deleting' });
    return { deleted, left };
  }

  async function daily(): Promise<RetentionCounts> {
    const now = clock.now();
    const unattachedBefore = new Date(now.getTime() - UNATTACHED_MS);
    const expired = await assets.updateMany(
      { state: 'attached', deleteAt: { $lte: now } },
      { $set: { state: 'deleting', updatedAt: now } },
    );
    const unattached = await assets.updateMany(
      { state: { $in: ['uploaded', 'ready'] }, updatedAt: { $lt: unattachedBefore } },
      { $set: { state: 'deleting', updatedAt: now }, $unset: { encodeAt: '' } },
    );
    // A turned back file was removed as it was turned back: its record is a deleted one now.
    const rejected = await assets.updateMany(
      { state: 'rejected', updatedAt: { $lt: unattachedBefore } },
      {
        $set: { state: 'deleted', deletedAt: now, updatedAt: now, hash: null },
        $unset: { accountId: '' },
      },
    );
    const counts = {
      expired: expired.modifiedCount,
      unattached: unattached.modifiedCount,
      rejected: rejected.modifiedCount,
    };
    let removed: { deleted: number; left: number };
    try {
      removed = await deleteDue();
    } catch (error) {
      // The provider or the storage is down: the timer tries again, and the files wait in `deleting`.
      logger.warn(counts, 'The media retention stopped before its files were deleted.');
      throw error;
    }
    const purged = await assets.deleteMany({
      state: 'deleted',
      updatedAt: { $lt: new Date(now.getTime() - DELETED_RECORD_DAYS * DAY_MS) },
    });
    const result: RetentionCounts = { ...counts, ...removed, purged: purged.deletedCount };
    logger.info({ ...result }, 'The media retention ran.');
    if (result.left > 0) {
      logger.warn({ left: result.left }, 'Files are left to delete; the next run takes them.');
    }
    return result;
  }

  async function match(day: string): Promise<MatchCounts> {
    const startedAt = clock.now();
    const alerts: MatchAlert[] = [];
    // Each purpose's listed asset ids, for the files of live records that are gone.
    const listedOf = new Map<string, Set<string>>();
    const unknown: Omit<UnknownFileRecord, 'seenOn' | 'seenAt'>[] = [];
    let listed = 0;
    for (const purpose of purposes.values()) {
      const ids = new Set<string>();
      listedOf.set(purpose.name, ids);
      let cursor: string | null = null;
      do {
        const page = await pageOf(purpose, cursor);
        listed += page.items.length;
        const live = await assets
          .find(
            { _id: { $in: page.items.map((item) => item.assetId) }, state: { $in: LIVE_STATES } },
            { projection: { key: 1 } },
          )
          .toArray();
        const keyOf = new Map(live.map((record) => [record._id, record.key]));
        for (const item of page.items) {
          ids.add(item.assetId);
          if (keyOf.get(item.assetId) === item.key) continue;
          unknown.push({
            _id: `${purpose.visibility}/${item.key}`,
            place: purpose.visibility,
            folder: purpose.folder,
            key: item.key,
          });
        }
        cursor = page.next;
      } while (cursor !== null);
    }

    // A ready or attached file must be there; one made ready after the lists began may not be in them.
    let missing = 0;
    const live = assets.find(
      { state: { $in: ['ready', 'attached'] }, readyAt: { $lt: startedAt } },
      { projection: { purpose: 1 } },
    );
    for await (const record of live) {
      const ids = listedOf.get(record.purpose);
      if (ids !== undefined && !ids.has(record._id)) missing += 1;
    }
    if (missing > 0) alerts.push(['media.match.missing', day, { missing }]);

    const max = options.unknownMax();
    if (unknown.length > max) {
      // A restore or a wrong folder or bucket: deleting would lose real files (D-497 rule 2).
      logger.warn({ unknown: unknown.length, max }, 'The media match deleted no unknown file.');
      alerts.push(['media.match.tooMany', day, { unknown: unknown.length, max }]);
      const counts = { listed, unknown: unknown.length, marked: 0, removed: 0, missing };
      logger.info(counts, 'The media match ran.');
      untold = alerts;
      return { ...counts, tooMany: true };
    }

    const before = new Map((await marks.find({}).toArray()).map((mark) => [mark._id, mark]));
    let marked = 0;
    // Marked by a try before this one, on the same day: its alert may not have gone.
    let markedBefore = 0;
    let removed = 0;
    for (const file of unknown) {
      const mark = before.get(file._id);
      if (mark === undefined) {
        // An upsert: the same day run again marks it once.
        const added = await marks.updateOne(
          { _id: file._id },
          { $setOnInsert: { ...file, seenOn: day, seenAt: startedAt } },
          { upsert: true },
        );
        marked += added.upsertedCount;
      } else if (mark.seenOn === day) {
        markedBefore += 1;
      } else if (mark.seenOn < day) {
        await remove(file.place, file.key);
        await marks.deleteOne({ _id: file._id });
        removed += 1;
      }
    }
    // A mark whose file is gone, or whose record is live again, is not unknown any more.
    const unknownIds = new Set(unknown.map((file) => file._id));
    const stale = [...before.keys()].filter((id) => !unknownIds.has(id));
    if (stale.length > 0) await marks.deleteMany({ _id: { $in: stale } });
    const found = marked + markedBefore;
    if (found > 0) alerts.push(['media.match.unknown', day, { found, removed }]);

    const counts = { listed, unknown: unknown.length, marked, removed, missing };
    logger.info(counts, 'The media match ran.');
    untold = alerts;
    return { ...counts, tooMany: false };
  }

  return {
    daily,
    async match(day) {
      const counts = await match(day);
      await tell().catch(() => undefined);
      return counts;
    },
    jobs: [
      dailyJob({
        ...RETENTION_JOB,
        run: async (day) => {
          if (day === lastWholeDay()) await daily();
        },
      }),
      dailyJob({
        ...MATCH_JOB,
        run: async (day) => {
          const due = day === lastWholeDay() && weekdayOf(day) === MATCH_WEEKDAY;
          if (due && untold.length === 0) await match(day);
          await tell();
        },
      }),
    ],
  };
}
