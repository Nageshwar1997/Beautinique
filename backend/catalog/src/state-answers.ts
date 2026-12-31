import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  SELLER_QUEUE_PAGE,
  storeStateAnsweredEvent,
  type SellerRejectReason,
  type storeStateDecisionSchema,
  type StoreStateReview,
  type storeStateReviewsSchema,
} from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import type { output } from 'zod';

import {
  appliedToSell,
  assertMayAnswer,
  assertNoStoreStaff,
  type WorksInStore,
} from './answerers.ts';
import { viewOfDocument, type LogisticsClient } from './applications.ts';
import { appendAudit, auditAction, sellerTarget, type Ask } from './audit-entry.ts';
import { gstinTaken, storeStateClosed, storeStateNotSent } from './errors.ts';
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
import { afterCursor, cursorOf, waitOf, type OpenDocument } from './review.ts';
import { againAfterTwin } from './sellers.ts';

export type StateDecision = output<typeof storeStateDecisionSchema>;

export interface StateAnswers {
  /** The new states that wait for Seller Ops, the oldest first, a page at a time. */
  queue(ask: Ask, cursor: string | undefined): Promise<output<typeof storeStateReviewsSchema>>;
  /** A link to the certificate of one, with an audit entry each time. */
  openDocument(ask: Ask, requestId: string): Promise<{ url: string; expiresAt: string }>;
  /** The state and its GSTIN are on the seller's record. */
  approve(ask: Ask, requestId: string, version: number): Promise<StateDecision>;
  /** Sent back with a reason; it can be put right and sent again as often as needed. */
  reject(
    ask: Ask,
    requestId: string,
    answer: { version: number; reason: SellerRejectReason; note: string | null },
  ): Promise<StateDecision>;
}

/** Seller Ops' answer to the GSTIN of one more state of an approved seller (D-553 rule 10). */
export function createStateAnswers(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  logistics: LogisticsClient;
  lateDays: () => number;
  openDocument: OpenDocument;
  worksInStore: WorksInStore;
}): StateAnswers {
  const { client, db, clock, outbox, logistics, lateDays, openDocument, worksInStore } = options;
  const requests = db.collection<StoreStateRecord>(STORE_STATES);
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const files = db.collection<DocumentRecord>(SELLER_DOCUMENTS);
  const actions = {
    approved: auditAction('catalog.storeState.approved'),
    rejected: auditAction('catalog.storeState.rejected'),
  };

  const namesFor = async (ask: Ask): Promise<ReadonlyMap<number, string>> =>
    new Map(
      (await logistics.states({}, { actor: ask.actor, requestId: ask.requestId })).map(
        ({ code, name }) => [code, name],
      ),
    );
  const nameIn = (names: ReadonlyMap<number, string>, code: number) =>
    names.get(code) ?? String(code);

  type Answer =
    | { result: 'approved' }
    | {
        result: 'rejected';
        reason: SellerRejectReason;
        note: string | null;
      };

  async function answer(
    ask: Ask,
    requestId: string,
    version: number,
    given: Answer,
  ): Promise<StateDecision> {
    const { result } = given;
    const _id = ObjectId.createFromHexString(requestId);
    const decision: StateDecision = { requestId, status: result, version: version + 1 };
    // Answered already, and its own answer was lost.
    const before = await requests.findOne(
      { _id, status: result, version: decision.version, 'decision.by': ask.actor.accountId },
      { projection: { _id: 1 }, ...timeOf() },
    );
    if (before !== null) return decision;
    await assertNoStoreStaff(worksInStore, ask);
    const names = await namesFor(ask);
    return withTransaction(
      client,
      async (session) => {
        const request = await requests.findOne({ _id }, timeOf(session));
        if (request === null) throw notFound();
        await assertMayAnswer(db, ask.actor, session);
        const { status, gstin, sellerId, accountId, stateCode } = request;
        if (status !== 'submitted' || request.version !== version || gstin === null) {
          throw storeStateNotSent();
        }
        const at = clock.now();
        if (result === 'approved') await addToStore(sellerId, stateCode, gstin, session);
        await requests.updateOne(
          { _id },
          {
            $set: {
              status: result,
              touchedAt: at,
              decision: {
                result,
                at,
                by: ask.actor.accountId,
                reason: given.result === 'rejected' ? given.reason : null,
                note: given.result === 'rejected' ? given.note : null,
              },
            },
            $inc: { version: 1 },
          },
          { session },
        );
        await outbox.append(db, session, storeStateAnsweredEvent, {
          aggregate: { type: 'store_state', id: requestId, version: decision.version },
          actor: { type: 'account', id: ask.actor.accountId },
          correlationId: ask.requestId,
          causationId: ask.requestId,
          data: {
            sellerId,
            accountId,
            stateName: nameIn(names, stateCode),
            approved: result === 'approved',
          },
        });
        await appendAudit(outbox, db, session, actions[result], {
          ask,
          target: sellerTarget(sellerId),
          before: { status },
          after: {
            status: result,
            state: String(stateCode),
            ...(given.result === 'rejected' ? { reason: given.reason } : {}),
          },
        });
        return decision;
      },
      { clock },
    );
  }

  /** The state's GSTIN joins the seller's, unless another seller has it, or the state is there. */
  async function addToStore(
    sellerId: string,
    stateCode: number,
    gstin: string,
    session: ClientSession,
  ): Promise<void> {
    const _id = ObjectId.createFromHexString(sellerId);
    const other = await sellers.findOne(
      { 'gstins.gstin': gstin, _id: { $ne: _id } },
      { projection: { _id: 1 }, ...timeOf(session) },
    );
    if (other !== null) throw gstinTaken();
    const added = await sellers.updateOne(
      { _id, 'gstins.stateCode': { $ne: stateCode } },
      { $push: { gstins: { stateCode, gstin } }, $inc: { version: 1 } },
      { session },
    );
    if (added.modifiedCount === 0) throw storeStateClosed();
  }

  return Object.freeze({
    async queue(ask: Ask, cursor: string | undefined) {
      const found = await requests
        .find(
          { $and: [{ status: 'submitted' }, afterCursor('sentAt', 1, cursor)] },
          { sort: { sentAt: 1, _id: 1 }, ...timeOf() },
        )
        .limit(SELLER_QUEUE_PAGE + 1)
        .toArray();
      const page = found.slice(0, SELLER_QUEUE_PAGE);
      const last = page.at(-1);
      if (last === undefined) return { items: [], next: null };
      const sellerIds = [...new Set(page.map(({ sellerId }) => sellerId))];
      const [names, asked, sold, certificates, applied, works] = await Promise.all([
        namesFor(ask),
        sellers
          .find(
            { _id: { $in: sellerIds.map((id) => ObjectId.createFromHexString(id)) } },
            { projection: { business: 1 }, ...timeOf() },
          )
          .toArray(),
        brands.find({ sellerId: { $in: sellerIds } }, timeOf()).toArray(),
        files
          .find(
            { applicationId: { $in: page.map(({ _id }) => _id.toHexString()) }, state: 'attached' },
            timeOf(),
          )
          .toArray(),
        appliedToSell(db, ask.actor),
        worksInStore(ask),
      ]);
      const sellerOf = new Map(asked.map((seller) => [seller._id.toHexString(), seller]));
      const brandsOf = Map.groupBy(sold, ({ sellerId }) => sellerId);
      const fileOf = new Map(certificates.map((file) => [file.applicationId, file]));
      const now = clock.now();
      return {
        items: page.map((request): StoreStateReview => {
          const requestId = request._id.toHexString();
          const business = sellerOf.get(request.sellerId)?.business;
          const certificate = fileOf.get(requestId);
          const sentAt = request.sentAt ?? request.touchedAt;
          return {
            requestId,
            sellerId: request.sellerId,
            business: business?.name ?? '',
            brands: (brandsOf.get(request.sellerId) ?? []).map(({ name }) => name),
            relatedParty: business?.relatedParty ?? false,
            platformEquityPercent: business?.platformEquityPercent ?? 0,
            stateCode: request.stateCode,
            stateName: nameIn(names, request.stateCode),
            gstin: request.gstin ?? '',
            document: certificate === undefined ? null : viewOfDocument(certificate),
            sentAt: sentAt.toISOString(),
            ...waitOf(sentAt, now, lateDays()),
            version: request.version,
            stop: applied || works ? 'relatedToSeller' : null,
          };
        }),
        next:
          found.length > SELLER_QUEUE_PAGE
            ? cursorOf(last.sentAt ?? last.touchedAt, last._id)
            : null,
      };
    },

    async openDocument(ask: Ask, requestId: string) {
      const request = await requests.findOne(
        { _id: ObjectId.createFromHexString(requestId), status: { $ne: 'toDo' } },
        timeOf(),
      );
      const document =
        request === null
          ? null
          : await files.findOne({ applicationId: requestId, state: 'attached' }, timeOf());
      if (request === null || document === null) throw notFound();
      return openDocument(ask, document, sellerTarget(request.sellerId));
    },

    approve: (ask: Ask, requestId: string, version: number) =>
      againAfterTwin(() => answer(ask, requestId, version, { result: 'approved' })),

    reject: (
      ask: Ask,
      requestId: string,
      {
        version,
        reason,
        note,
      }: {
        version: number;
        reason: SellerRejectReason;
        note: string | null;
      },
    ) => answer(ask, requestId, version, { result: 'rejected', reason, note }),
  });
}
