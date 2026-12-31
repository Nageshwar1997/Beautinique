import { isDeepStrictEqual } from 'node:util';

import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { AppError, notFound } from '@beautinique/backend-server-kit';
import type { Outbox } from '@beautinique/backend-events';
import type { Clock } from '@beautinique/shared-clock';
import {
  catalogMediaPurposes,
  type GstinCheck,
  type SellerDocument,
  type sellerDocumentUploadSchema,
  type SellerStore,
  type StoreContacts,
  type StoreState,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import type { output } from 'zod';

import { viewOfDocument, type LogisticsClient } from './applications.ts';
import { appendAudit, auditAction, sellerTarget, type Ask } from './audit-entry.ts';
import { checkStateGstin, type StateOfStore } from './checks.ts';
import type { Documents, MediaClient } from './documents.ts';
import {
  documentRefused,
  formChanged,
  gstinTaken,
  storeStateClosed,
  storeStateNotSent,
  storeStateSent,
} from './errors.ts';
import { gstStateCodeOf } from './gst-states.ts';
import type { CatalogLogger } from './logger.ts';
import {
  BRANDS,
  SELLER_DOCUMENTS,
  SELLERS,
  STORE_STATES,
  type BrandRecord,
  type DocumentRecord,
  type SellerRecord,
  type StoreStateRecord,
} from './records.ts';

/** The one document that a new state asks for. */
const CERTIFICATE = 'gstCertificate' as const;
const PURPOSE = catalogMediaPurposes[CERTIFICATE].name;

export interface Store {
  /** The asker's own seller: its brands, its states, and those it can add. */
  mine(ask: Ask): Promise<SellerStore>;
  /** Who customers reach at it, for its owner alone. */
  contacts(ask: Ask): Promise<StoreContacts>;
  /** Changes them at once, as its form was opened (D-554 rule 1). */
  changeContacts(ask: Ask, form: StoreContacts): Promise<StoreContacts>;
  /** A signed upload for the certificate of one more state. */
  upload(
    ask: Ask,
    stateCode: number,
    file: Pick<SellerDocument, 'type' | 'bytes'>,
  ): Promise<output<typeof sellerDocumentUploadSchema>>;
  /** Adds it once media has checked it, in place of the one before; `added` is false while it still does. */
  addDocument(
    ask: Ask,
    stateCode: number,
    documentId: string,
  ): Promise<{ added: boolean; state: StoreState }>;
  /** Sends the state's GSTIN to Seller Ops, as it was read. */
  send(ask: Ask, stateCode: number, form: { version: number; gstin: string }): Promise<StoreState>;
  /** Takes it back, as long as it is not answered. */
  takeBack(ask: Ask, stateCode: number): Promise<StoreState>;
}

/**
 * An approved seller's own record, and the GSTIN of one more state on its way there (D-553 rules 7
 * and 10). Always the seller of the grant that lets the call in (SR-034): no id names another.
 */
export function createStore(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  documents: Documents;
  logistics: LogisticsClient;
  media: MediaClient;
  gstinCheck: GstinCheck;
  logger: CatalogLogger;
}): Store {
  const { client, db, clock, outbox, documents, logistics, media, gstinCheck, logger } = options;
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const requests = db.collection<StoreStateRecord>(STORE_STATES);
  const files = db.collection<DocumentRecord>(SELLER_DOCUMENTS);
  const sent = auditAction('catalog.storeState.sent');
  const takenBack = auditAction('catalog.storeState.takenBack');
  const contactsChanged = auditAction('catalog.storeContacts.changed');

  const contextOf = ({ actor, requestId }: Ask) => ({ actor, requestId });
  const statesFor = (ask: Ask): Promise<StateOfStore[]> => logistics.states({}, contextOf(ask));

  async function own({ grant }: Ask, session?: ClientSession): Promise<SellerRecord> {
    const { type, id } = grant.scope;
    const seller =
      type === 'seller' && id !== undefined
        ? await sellers.findOne({ _id: ObjectId.createFromHexString(id) }, timeOf(session))
        : null;
    if (seller === null) throw notFound();
    return seller;
  }

  const has = (seller: SellerRecord, stateCode: number): boolean =>
    seller.gstins.some((one) => one.stateCode === stateCode);
  /** The state as it can be added: on no store yet, and not with Seller Ops. */
  function assertAddable(
    seller: SellerRecord,
    stateCode: number,
    request: Pick<StoreStateRecord, 'status'> | null,
  ): void {
    if (has(seller, stateCode) || request?.status === 'approved') throw storeStateClosed();
    if (request?.status === 'submitted') throw storeStateSent();
  }
  const requestOf = (sellerId: string, stateCode: number, session?: ClientSession) =>
    requests.findOne({ sellerId, stateCode }, timeOf(session));

  function viewOf(
    { code, name }: Pick<StateOfStore, 'code' | 'name'>,
    seller: SellerRecord,
    request: StoreStateRecord | undefined,
    certificate: DocumentRecord | undefined,
  ): StoreState {
    const onStore = seller.gstins.find((one) => one.stateCode === code);
    const decision = request?.status === 'rejected' ? request.decision : null;
    return {
      stateCode: code,
      name,
      gstCode: gstStateCodeOf(code),
      status: onStore === undefined ? (request?.status ?? 'toDo') : 'approved',
      version: request?.version ?? 0,
      gstin: onStore?.gstin ?? request?.gstin ?? null,
      document: certificate === undefined ? null : viewOfDocument(certificate),
      rejection:
        decision?.reason == null
          ? null
          : { at: decision.at.toISOString(), reason: decision.reason, note: decision.note },
    };
  }

  /** The states of the store, and those that can be added: O(states). */
  async function statesOf(ask: Ask, seller: SellerRecord): Promise<StoreState[]> {
    const [states, asked] = await Promise.all([
      statesFor(ask),
      requests.find({ sellerId: seller._id.toHexString() }, timeOf()).toArray(),
    ]);
    const byState = new Map(asked.map((request) => [request.stateCode, request]));
    const certificates = new Map(
      (
        await files
          .find(
            {
              applicationId: { $in: asked.map(({ _id }) => _id.toHexString()) },
              state: 'attached',
            },
            timeOf(),
          )
          .toArray()
      ).map((file) => [file.applicationId, file]),
    );
    return states.flatMap((state) => {
      const request = byState.get(state.code);
      const shown =
        has(seller, state.code) ||
        state.warehouse ||
        // Its warehouse closed since: what is on its way is still there.
        (request !== undefined && request.status !== 'toDo');
      return shown
        ? [viewOf(state, seller, request, certificates.get(request?._id.toHexString() ?? ''))]
        : [];
    });
  }
  async function stateNow(ask: Ask, stateCode: number): Promise<StoreState> {
    const found = (await statesOf(ask, await own(ask))).find((one) => one.stateCode === stateCode);
    if (found === undefined) throw storeStateClosed();
    return found;
  }

  /** The files that a change dropped, after it: what does not go now, goes with the daily job. */
  async function finishDrops(requestId: string, callId: string): Promise<void> {
    try {
      await documents.finishDrops(requestId, callId);
    } catch (error) {
      logger.warn(
        { requestId: callId, error: error instanceof Error ? error.message : String(error) },
        'The files that a new state dropped are left for the daily job.',
      );
    }
  }

  return Object.freeze({
    async mine(ask: Ask) {
      const seller = await own(ask);
      const sellerId = seller._id.toHexString();
      const [states, sold] = await Promise.all([
        statesOf(ask, seller),
        brands.find({ sellerId }, { sort: { _id: 1 }, ...timeOf() }).toArray(),
      ]);
      return {
        sellerId,
        business: seller.business.name,
        brands: sold.map(({ name, relation }) => ({ name, relation })),
        approvedAt: seller.approvedAt.toISOString(),
        states,
        gstinCheck,
      };
    },

    async contacts(ask: Ask) {
      const { version, contacts } = await own(ask);
      return { version, value: contacts };
    },

    async changeContacts(ask: Ask, { version, value }: StoreContacts) {
      return withTransaction(
        client,
        async (session) => {
          const seller = await own(ask, session);
          // The same save again (its answer was lost) changes nothing, and audit has it once.
          if (isDeepStrictEqual(seller.contacts, value)) {
            return { version: seller.version, value };
          }
          if (seller.version !== version) throw formChanged();
          await sellers.updateOne(
            { _id: seller._id },
            { $set: { contacts: value }, $inc: { version: 1 } },
            { session },
          );
          await appendAudit(outbox, db, session, contactsChanged, {
            ask,
            target: sellerTarget(seller._id.toHexString()),
            before: { ...seller.contacts },
            after: { ...value },
          });
          return { version: version + 1, value };
        },
        { clock },
      );
    },

    async upload(
      ask: Ask,
      stateCode: number,
      { type, bytes }: Pick<SellerDocument, 'type' | 'bytes'>,
    ) {
      const seller = await own(ask);
      const sellerId = seller._id.toHexString();
      const { accountId } = ask.actor;
      const [states, before] = await Promise.all([statesFor(ask), requestOf(sellerId, stateCode)]);
      if (!states.some((state) => state.warehouse && state.code === stateCode)) {
        throw storeStateClosed();
      }
      assertAddable(seller, stateCode, before);
      const now = clock.now();
      // The file is on a record of the state: two uploads at one moment have the same one.
      const request = await requests.findOneAndUpdate(
        { sellerId, stateCode },
        {
          $setOnInsert: {
            accountId: seller.accountId,
            status: 'toDo',
            version: 0,
            gstin: null,
            sentAt: null,
            decision: null,
            createdAt: now,
            touchedAt: now,
          },
        },
        { upsert: true, returnDocument: 'after', ...timeOf() },
      );
      if (request === null) throw new Error('The record of a new state was not made.');
      const signed = await media.signUpload(
        { purpose: PURPOSE, accountId, type, bytes },
        contextOf(ask),
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is uploaded with a PUT.');
      await files.insertOne({
        _id: signed.assetId,
        applicationId: request._id.toHexString(),
        accountId,
        kind: CERTIFICATE,
        stateCode,
        type,
        bytes,
        state: 'signed',
        addedAt: null,
        changedAt: clock.now(),
      });
      return {
        documentId: signed.assetId,
        upload: signed.upload,
        expiresAt: signed.expiresAt,
      };
    },

    async addDocument(ask: Ask, stateCode: number, documentId: string) {
      const seller = await own(ask);
      const sellerId = seller._id.toHexString();
      const { accountId } = ask.actor;
      const request = await requestOf(sellerId, stateCode);
      const applicationId = request?._id.toHexString() ?? '';
      const document = await files.findOne(
        { _id: documentId, applicationId, state: { $ne: 'dropped' } },
        timeOf(),
      );
      if (request === null || document === null) throw notFound();
      if (document.state === 'attached') {
        return { added: true, state: await stateNow(ask, stateCode) };
      }
      assertAddable(seller, stateCode, request);
      const file = await media.confirmUpload(
        { assetId: documentId, purpose: PURPOSE },
        contextOf(ask),
      );
      // A private image is encoded again before it is ready (D-495 rule 2): it is asked again.
      if (file.state === 'uploaded') {
        return { added: false, state: await stateNow(ask, stateCode) };
      }
      if (file.state === 'rejected') {
        await files.deleteOne({ _id: documentId, state: 'signed' });
        throw documentRefused();
      }
      const { bytes } = await media.attach(
        { assetId: documentId, purpose: PURPOSE, accountId, recordId: applicationId },
        contextOf(ask),
      );
      try {
        await withTransaction(
          client,
          async (session) => {
            const now = await requestOf(sellerId, stateCode, session);
            assertAddable(await own(ask, session), stateCode, now);
            // The new file takes the place of the one before it.
            await documents.drop({ applicationId, state: 'attached' }, session);
            const at = clock.now();
            await files.updateOne(
              { _id: documentId, state: 'signed' },
              { $set: { state: 'attached', bytes, addedAt: at, changedAt: at } },
              { session },
            );
            await requests.updateOne(
              { _id: request._id },
              { $set: { touchedAt: at }, $inc: { version: 1 } },
              { session },
            );
          },
          { clock },
        );
      } catch (error) {
        // Media keeps a file that is joined: one that the state does not take goes again. After a
        // 503 it stays, and the same call may take it yet.
        if (error instanceof AppError && error.status < 500) {
          await documents.drop({ _id: documentId, state: 'signed' });
        }
        throw error;
      } finally {
        await finishDrops(applicationId, ask.requestId);
      }
      return { added: true, state: await stateNow(ask, stateCode) };
    },

    async send(
      ask: Ask,
      stateCode: number,
      { version, gstin }: { version: number; gstin: string },
    ) {
      const seller = await own(ask);
      const sellerId = seller._id.toHexString();
      const states = await statesFor(ask);
      const before = await requestOf(sellerId, stateCode);
      // Sent already (its answer was lost, or in another tab): there is one to answer, as it is.
      if (before?.status === 'submitted') return stateNow(ask, stateCode);
      assertAddable(seller, stateCode, before);
      if (!states.some((state) => state.warehouse && state.code === stateCode)) {
        throw storeStateClosed();
      }
      const certified =
        before !== null &&
        (await documents.attachedOf(before._id.toHexString())).some(
          (file) => file.kind === CERTIFICATE,
        );
      checkStateGstin({ stateCode, gstin, certified }, gstinCheck);
      const other = await sellers.findOne(
        { 'gstins.gstin': gstin, _id: { $ne: seller._id } },
        { projection: { _id: 1 }, ...timeOf() },
      );
      if (other !== null) throw gstinTaken();
      await withTransaction(
        client,
        async (session) => {
          const now = await requestOf(sellerId, stateCode, session);
          if (now?.status === 'submitted') return;
          assertAddable(await own(ask, session), stateCode, now);
          if (now?.version !== version) throw formChanged();
          const at = clock.now();
          await requests.updateOne(
            { _id: now._id },
            {
              $set: { status: 'submitted', gstin, sentAt: at, touchedAt: at },
              $inc: { version: 1 },
            },
            { session },
          );
          await appendAudit(outbox, db, session, sent, {
            ask,
            target: sellerTarget(sellerId),
            before: { status: now.status },
            after: { status: 'submitted', state: String(stateCode) },
          });
        },
        { clock },
      );
      return stateNow(ask, stateCode);
    },

    async takeBack(ask: Ask, stateCode: number) {
      const sellerId = (await own(ask))._id.toHexString();
      await withTransaction(
        client,
        async (session) => {
          const request = await requestOf(sellerId, stateCode, session);
          if (request?.status === 'toDo') return;
          if (request?.status !== 'submitted') throw storeStateNotSent();
          await requests.updateOne(
            { _id: request._id },
            {
              $set: { status: 'toDo', sentAt: null, touchedAt: clock.now() },
              $inc: { version: 1 },
            },
            { session },
          );
          await appendAudit(outbox, db, session, takenBack, {
            ask,
            target: sellerTarget(sellerId),
            before: { status: 'submitted' },
            after: { status: 'toDo', state: String(stateCode) },
          });
        },
        { clock },
      );
      return stateNow(ask, stateCode);
    },
  });
}
