import { createSealer, type SealingKey } from '@beautinique/backend-crypto';
import { createHold } from '@beautinique/backend-crypto/mongo';
import {
  createInbox,
  onEvent,
  type Alert,
  type Inbox,
  type Outbox,
} from '@beautinique/backend-events';
import type { Clock } from '@beautinique/shared-clock';
import {
  accountErasedEvent,
  legalHoldEnd,
  type SellerDocumentKind,
} from '@beautinique/shared-contracts';
import {
  ObjectId,
  type ClientSession,
  type Db,
  type Document,
  type Filter,
  type MongoClient,
} from 'mongodb';

import { appendSystemAudit, auditAction, sellerTarget } from './audit-entry.ts';
import { catalogCollections } from './collections.ts';
import type { Documents } from './documents.ts';
import type { CatalogLogger } from './logger.ts';
import {
  APPLICATIONS,
  BRANDS,
  CLOSED_SELLERS,
  SELLER_DOCUMENTS,
  SELLERS,
  STORE_STATES,
  type ApplicationRecord,
  type BrandRecord,
  type ClosedSellerRecord,
  type SellerRecord,
  type StoreStateRecord,
} from './records.ts';

/** How long the files of a closed store stay: tax records 72 months, the rest 3 years (D-227). */
export const FILE_YEARS: Readonly<Record<SellerDocumentKind, number>> = {
  gstCertificate: 6,
  pan: 3,
  brandProof: 3,
};

/** The same moment of a later year. */
export function yearsAfter(from: Date, years: number): Date {
  const end = new Date(from);
  end.setUTCFullYear(end.getUTCFullYear() + years);
  return end;
}

/**
 * Catalog's inbox: its own part of an account closed for good (D-554 rules 12 and 13), in the
 * event's transaction. An application that was not approved goes, wherever it had got to. A store
 * closes with its owner: its brand and its GSTINs are free from that moment, its record keeps only
 * the name of the business, its GSTINs with their states, and where its files are until their years
 * are over. All the rest is in the sealed copies of the legal hold alone. The daily job then tells
 * media when each file goes.
 */
export function createCatalogInbox(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  documents: Documents;
  /** The public key that the copies are sealed with: nothing here can open one (SR-097). */
  holdKey: SealingKey;
  logger: CatalogLogger;
  alert: Alert;
}): Inbox {
  const { client, db, clock, outbox, documents, holdKey, logger, alert } = options;
  const hold = createHold({
    sealer: createSealer({ service: 'catalog', key: holdKey }),
    collections: catalogCollections,
    clock,
  });
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const storeStates = db.collection<StoreStateRecord>(STORE_STATES);
  const closedSellers = db.collection<ClosedSellerRecord>(CLOSED_SELLERS);
  const storeClosed = auditAction('catalog.store.closed');

  /** The store of a closed account: what stays of it, and what is free again. */
  async function closeStore(
    seller: SellerRecord,
    states: readonly StoreStateRecord[],
    closedAt: Date,
    requestId: string,
    session: ClientSession,
  ): Promise<void> {
    const sellerId = seller._id.toHexString();
    // Only what Seller Ops approved is of the store: the file of a state on its way goes at once.
    const approved = states.filter(({ status }) => status === 'approved');
    const files = [];
    for (const recordId of [seller.applicationId, ...approved.map(({ _id }) => _id.toHexString())])
      for (const { _id, kind, stateCode } of await documents.attachedOf(recordId, session)) {
        const deleteAt = yearsAfter(closedAt, FILE_YEARS[kind]);
        files.push({ assetId: _id, recordId, kind, stateCode, deleteAt });
      }
    for (const { assetId, deleteAt } of files) await documents.keep(assetId, deleteAt, session);
    await closedSellers.insertOne(
      {
        _id: seller._id,
        name: seller.business.name,
        gstins: seller.gstins,
        approvedAt: seller.approvedAt,
        closedAt,
        files,
      },
      { session },
    );
    await sellers.deleteOne({ _id: seller._id }, { session });
    await brands.deleteMany({ sellerId }, { session });
    await storeStates.deleteMany({ sellerId }, { session });
    // Its own delete leaves an approved one to this.
    await applications.deleteOne({ accountId: seller.accountId, status: 'approved' }, { session });
    await appendSystemAudit(outbox, db, session, storeClosed, {
      requestId,
      target: sellerTarget(sellerId),
      before: { status: seller.status },
      after: { status: 'closed' },
    });
  }

  return createInbox({
    subscriber: 'catalog',
    client,
    db,
    clock,
    logger,
    alert,
    handlers: [
      onEvent(accountErasedEvent, async ({ data, occurredAt, correlationId }, { session }) => {
        const { accountId } = data;
        const closedAt = new Date(occurredAt);
        const application = await applications.findOne({ accountId }, { session });
        const seller = await sellers.findOne({ accountId }, { session });
        const ofStore = { sellerId: seller?._id.toHexString() ?? '' };
        const states = await storeStates.find(ofStore, { session }).toArray();
        // What the account's files are on.
        const recordIds = [application, ...states].flatMap((record) =>
          record === null ? [] : [record._id.toHexString()],
        );
        const held = new Map<string, Filter<Document>>([
          [APPLICATIONS, { accountId }],
          [SELLER_DOCUMENTS, { applicationId: { $in: recordIds }, state: 'attached' }],
          [SELLERS, { accountId }],
          [BRANDS, ofStore],
          [STORE_STATES, ofStore],
        ]);
        for (const [collection, filter] of held) {
          await hold.holdFound(db, session, {
            collection,
            filter,
            accountId: new ObjectId(accountId),
            eraseAt: legalHoldEnd(closedAt),
          });
        }
        if (seller !== null) await closeStore(seller, states, closedAt, correlationId, session);
        for (const { accountDelete } of catalogCollections.specs.values()) {
          if ('run' in accountDelete) {
            await accountDelete.run({ db, session, accountId: new ObjectId(accountId) });
          }
        }
        // Whatever is not kept, an upload under way too, goes with the daily job.
        await documents.drop(
          { applicationId: { $in: recordIds }, state: { $ne: 'kept' } },
          session,
        );
      }),
    ],
  });
}
