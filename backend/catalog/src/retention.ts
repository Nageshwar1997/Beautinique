import { dailyJob, type TimerHandler } from '@beautinique/backend-events';
import { withTransaction } from '@beautinique/backend-mongo';
import { istDay, type Clock } from '@beautinique/shared-clock';
import type { ClientSession, Db, Filter, MongoClient, ObjectId } from 'mongodb';

import type { ApplicationDays } from './applications.ts';
import type { Documents } from './documents.ts';
import type { CatalogLogger } from './logger.ts';
import {
  APPLICATIONS,
  SELLER_DOCUMENTS,
  type ApplicationRecord,
  type DocumentRecord,
} from './records.ts';

const DAY_MS = 86_400_000;

/** The nightly job of the applications: before media's own (03:00), which deletes the files. */
export const RETENTION_JOB = Object.freeze({
  kind: 'catalog.applications.daily',
  at: Object.freeze({ hour: 2, minute: 45 }),
});
/** An appeal that waits keeps the application and its files as they are (D-553 rule 6). */
const NOT_APPEALED = Object.freeze({ 'appeal.state': { $ne: 'sent' as const } });
/** An upload that was signed and not added by then never will be: media let its file go. */
export const SIGNED_DAYS = 2;

/** What one run did: only counts, never a seller or a file. */
export interface RetentionCounts {
  /** Drafts deleted with their files. */
  deleted: number;
  /** Answered applications of which only the answer stays. */
  erased: number;
  /** Rejected applications whose files went. */
  filesTaken: number;
  /** Files that media was told to delete. */
  files: number;
}

export interface Retention {
  daily(): Promise<RetentionCounts>;
  readonly jobs: readonly TimerHandler[];
}

/**
 * How long an application stays (D-193, D-552 rule 8), once a night: an untouched draft goes with its
 * files; one that Seller Ops answered keeps the answer and nothing that was typed; and the files of
 * a rejected one go sooner than the rest of it. Each is one transaction that asks again first, so a
 * seller who comes back at that moment keeps theirs.
 */
export function createRetention(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  documents: Documents;
  days: () => ApplicationDays;
  logger: CatalogLogger;
}): Retention {
  const { client, db, clock, documents, days, logger } = options;
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const files = db.collection<DocumentRecord>(SELLER_DOCUMENTS);

  /** Runs the work on each application of the filter, if it still is; counts those it changed. */
  async function each(
    filter: Filter<ApplicationRecord>,
    work: (
      id: ObjectId,
      filter: Filter<ApplicationRecord>,
      session: ClientSession,
    ) => Promise<boolean>,
  ): Promise<number> {
    let changed = 0;
    for await (const { _id } of applications.find(filter, { projection: { _id: 1 } })) {
      const done = await withTransaction(
        client,
        (session) => work(_id, { $and: [{ _id }, filter] }, session),
        { clock },
      );
      if (done) changed += 1;
    }
    return changed;
  }

  async function daily(): Promise<RetentionCounts> {
    const now = clock.now();
    const before = (count: number) => new Date(now.getTime() - count * DAY_MS);
    const { draft, rejectedDocuments } = days();
    const requestId = `catalog-retention-${istDay(now)}`;

    const deleted = await each(
      { status: 'draft', decision: null, touchedAt: { $lt: before(draft) } },
      async (id, still, session) => {
        const gone = await applications.deleteOne(still, { session });
        if (gone.deletedCount === 0) return false;
        await documents.drop({ applicationId: id.toHexString() }, session);
        return true;
      },
    );

    const erased = await each(
      {
        status: { $in: ['draft', 'rejected'] },
        decision: { $ne: null },
        erasedAt: null,
        touchedAt: { $lt: before(draft) },
        ...NOT_APPEALED,
      },
      async (id, still, session) => {
        const record = await applications.findOne(still, { session });
        if (record === null) return false;
        // Its version goes up with what it held: a form that is open somewhere cannot save over it.
        const empty = ({ version }: { version: number }) => ({ version: version + 1, value: null });
        await applications.updateOne(
          { _id: id },
          {
            $set: {
              business: empty(record.business),
              brand: empty(record.brand),
              gst: empty(record.gst),
              contacts: empty(record.contacts),
              erasedAt: now,
            },
            $inc: { version: 1 },
          },
          { session },
        );
        await documents.drop({ applicationId: id.toHexString() }, session);
        return true;
      },
    );

    const answeredBefore = before(rejectedDocuments);
    const filesTaken = await each(
      {
        status: 'rejected',
        erasedAt: null,
        'decision.at': { $lt: answeredBefore },
        ...NOT_APPEALED,
        // After an appeal its days begin again: there is no such time without one.
        'appeal.at': { $not: { $gte: answeredBefore } },
      },
      async (id, still, session) => {
        // A file added since the answer has its own days.
        const old = { applicationId: id.toHexString(), addedAt: { $lt: answeredBefore } };
        if ((await files.countDocuments({ ...old, state: 'attached' }, { session })) === 0) {
          return false;
        }
        const taken = await applications.updateOne(still, { $inc: { version: 1 } }, { session });
        if (taken.modifiedCount === 0) return false;
        await documents.drop(old, session);
        return true;
      },
    );

    await documents.drop({ state: 'signed', changedAt: { $lt: before(SIGNED_DAYS) } });
    const counts = {
      deleted,
      erased,
      filesTaken,
      files: await documents.finishDrops(null, requestId),
    };
    logger.info({ ...counts }, 'The retention of the applications ran.');
    return counts;
  }

  // Only the last whole IST day runs: the days a long sleep missed would do the same work again.
  const lastWholeDay = (): string => istDay(new Date(clock.now().getTime() - DAY_MS));
  return {
    daily,
    jobs: [
      dailyJob({
        ...RETENTION_JOB,
        run: async (day) => {
          if (day === lastWholeDay()) await daily();
        },
      }),
    ],
  };
}
