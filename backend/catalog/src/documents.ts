import { timeOf } from '@beautinique/backend-mongo';
import type { FacadeClient } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { catalogMediaPurposes, type SellerDocumentKind } from '@beautinique/shared-contracts';
import type { mediaFacade } from '@beautinique/service-media/facade';
import type { ClientSession, Db, Filter } from 'mongodb';

import { SELLER_DOCUMENTS, type DocumentRecord, type DocumentState } from './records.ts';

/** A file that media is to be told of: catalog has no use for it any more. */
const LEAVING = ['dropped', 'kept'] as const satisfies readonly DocumentState[];
/** The most of a kind that one call names to media: its own limit of a delete date. */
export const DROP_BATCH = 100;

export type MediaClient = FacadeClient<(typeof mediaFacade)['methods']>;

export interface Documents {
  /** The documents on an application, in the order they were added. */
  attachedOf(applicationId: string, session?: ClientSession): Promise<DocumentRecord[]>;
  /** Takes the documents off, in the change's transaction; their files go after it. */
  drop(filter: Filter<DocumentRecord>, session?: ClientSession): Promise<number>;
  /** Keeps the file of a closed store until its day, in the closing's transaction. */
  keep(id: string, deleteAt: Date, session: ClientSession): Promise<void>;
  /**
   * Tells media when the files of the dropped documents (now) and of the kept ones (their day) go,
   * and forgets them. One that media does not take stays, for the daily job. Gives how many it told.
   */
  finishDrops(applicationId: string | null, requestId: string): Promise<number>;
}

export function createDocuments(options: { db: Db; clock: Clock; media: MediaClient }): Documents {
  const { db, clock, media } = options;
  const documents = db.collection<DocumentRecord>(SELLER_DOCUMENTS);

  return Object.freeze({
    attachedOf: (applicationId: string, session?: ClientSession) =>
      documents
        .find(
          { applicationId, state: 'attached' },
          { sort: { addedAt: 1, _id: 1 }, ...timeOf(session) },
        )
        .toArray(),

    async drop(filter: Filter<DocumentRecord>, session?: ClientSession) {
      const dropped = await documents.updateMany(
        { $and: [filter, { state: { $ne: 'dropped' } }] },
        { $set: { state: 'dropped', changedAt: clock.now() } },
        session === undefined ? {} : { session },
      );
      return dropped.modifiedCount;
    },

    async keep(id: string, deleteAt: Date, session: ClientSession) {
      await documents.updateOne(
        { _id: id },
        { $set: { state: 'kept', deleteAt, changedAt: clock.now() } },
        { session },
      );
    },

    async finishDrops(applicationId: string | null, requestId: string) {
      let gone = 0;
      const dropped = documents.aggregate<{
        _id: { applicationId: string; kind: SellerDocumentKind; deleteAt: Date | null };
        ids: string[];
      }>(
        [
          {
            $match: {
              state: { $in: [...LEAVING] },
              ...(applicationId === null ? {} : { applicationId }),
            },
          },
          { $sort: { _id: 1 } },
          {
            $group: {
              _id: {
                applicationId: '$applicationId',
                kind: '$kind',
                deleteAt: { $ifNull: ['$deleteAt', null] },
              },
              ids: { $push: '$_id' },
            },
          },
        ],
        timeOf(),
      );
      for await (const { _id: of, ids } of dropped) {
        for (let at = 0; at < ids.length; at += DROP_BATCH) {
          const assetIds = ids.slice(at, at + DROP_BATCH);
          // Media deletes a file whose date is now in its own daily job, and gives no link to it.
          await media.setDeleteAt(
            {
              purpose: catalogMediaPurposes[of.kind].name,
              recordId: of.applicationId,
              assetIds,
              deleteAt: (of.deleteAt ?? clock.now()).toISOString(),
            },
            { actor: undefined, requestId },
          );
          const forgotten = await documents.deleteMany({
            _id: { $in: assetIds },
            state: { $in: [...LEAVING] },
          });
          gone += forgotten.deletedCount;
        }
      }
      return gone;
    },
  });
}
