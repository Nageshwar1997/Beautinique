import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound, type AppError } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  SELLER_FORM_SECTIONS,
  sellerAppealKeptEvent,
  sellerStatusChangedEvent,
  type SellerBrand,
  type sellerDecisionSchema,
  type SellerFormSection,
  type SellerGst,
} from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import type { output } from 'zod';

import { assertMayAnswer, assertNoStoreStaff, gaveAnswer, type WorksInStore } from './answerers.ts';
import { appendAudit, applicationTarget, auditAction, type Ask } from './audit-entry.ts';
import { brandNameKey } from './brand-name.ts';
import {
  appealNotSent,
  applicationNotSent,
  brandTaken,
  brandWithDistributor,
  gstinTaken,
  ownApplication,
  ownRejection,
} from './errors.ts';
import {
  APPLICATIONS,
  BRANDS,
  SELLERS,
  type ApplicationDecision,
  type ApplicationRecord,
  type BrandRecord,
  type SellerProblem,
  type SellerRecord,
} from './records.ts';

export type Decision = output<typeof sellerDecisionSchema>;
type Registrations = SellerGst['registrations'];

export interface Sellers {
  /**
   * What stops an application before it is sent (D-552 rules 4, 5 and 9): a brand that has its
   * seller, unless its owner applies while a distributor sells it, and another seller's GSTIN.
   */
  assertMaySend(brand: SellerBrand, registrations: Registrations): Promise<void>;
  /** Approves a sent application as it was read: its seller and its brand are made, once. */
  approve(ask: Ask, applicationId: string, version: number): Promise<Decision>;
  /** Sends one back with what is to be put right. */
  reject(
    ask: Ask,
    applicationId: string,
    version: number,
    problems: SellerProblem[],
  ): Promise<Decision>;
  /** Answers an appeal with an approval: the seller is made as `approve` makes one (D-553 rule 6). */
  approveAppeal(ask: Ask, applicationId: string, version: number): Promise<Decision>;
  /** Answers an appeal: the answer to the application stays, with a note why. */
  keepAppeal(ask: Ask, applicationId: string, version: number, note: string): Promise<Decision>;
}

const DUPLICATE_KEY = 11_000;
/**
 * Another approval of the brand or the GSTIN won at the same moment (AC-CATALOG-1): the unique index
 * turned this one away, and asked again it finds the winner and says who it is.
 */
export async function againAfterTwin<T>(make: () => Promise<T>): Promise<T> {
  try {
    return await make();
  } catch (error) {
    if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) return make();
    throw error;
  }
}

/** What an answer is to: an application that was sent, or the appeal of a rejection. */
type Waiting = 'application' | 'appeal';

const sectionVersions = (record: ApplicationRecord): Record<SellerFormSection, number> =>
  Object.fromEntries(
    SELLER_FORM_SECTIONS.map((section) => [section, record[section].version]),
  ) as Record<SellerFormSection, number>;

/** The sellers and their brands: who gets in, and the staff's answer to an application (D-084). */
export function createSellers(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  /** The states with an open warehouse now, by their code: what a new seller knows of. */
  openStates: (requestId: string) => Promise<number[]>;
  worksInStore: WorksInStore;
}): Sellers {
  const { client, db, clock, outbox, openStates, worksInStore } = options;
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const approved = auditAction('catalog.application.approved');
  const rejected = auditAction('catalog.application.rejected');
  const appealAnswered = auditAction('catalog.appeal.answered');

  /** Why this seller cannot be made now, if anything stops it. */
  async function stopped(
    brand: SellerBrand,
    registrations: Registrations,
    session?: ClientSession,
  ): Promise<AppError | undefined> {
    const taken = await brands.findOne({ nameKey: brandNameKey(brand.name) }, timeOf(session));
    if (taken !== null) {
      return brand.relation === 'owner' && taken.relation === 'distributor'
        ? brandWithDistributor()
        : brandTaken();
    }
    const other = await sellers.findOne(
      { 'gstins.gstin': { $in: registrations.map((one) => one.gstin) } },
      { projection: { _id: 1 }, ...timeOf(session) },
    );
    return other === null ? undefined : gstinTaken();
  }

  /** The application that the asker answers, or whose appeal they do, as they read it. */
  async function toAnswer(
    ask: Ask,
    applicationId: string,
    version: number,
    waiting: Waiting,
    session: ClientSession,
  ): Promise<ApplicationRecord> {
    const record = await applications.findOne(
      { _id: new ObjectId(applicationId) },
      timeOf(session),
    );
    if (record === null) throw notFound();
    if (record.personId === ask.actor.personId) throw ownApplication();
    await assertMayAnswer(db, ask.actor, session);
    if (waiting === 'application') {
      if (record.status !== 'submitted' || record.version !== version) throw applicationNotSent();
      return record;
    }
    if (record.appeal?.state !== 'sent' || record.version !== version) throw appealNotSent();
    if (gaveAnswer(ask.actor, record.decision)) throw ownRejection();
    return record;
  }

  /** What the asker answered already, when the same answer comes again (its own was lost). */
  async function answered(
    ask: Ask,
    applicationId: string,
    version: number,
    result: 'approved' | 'rejected',
  ): Promise<Decision | undefined> {
    const record = await applications.findOne(
      {
        _id: new ObjectId(applicationId),
        status: result,
        version: version + 1,
        'decision.by': ask.actor.accountId,
      },
      timeOf(),
    );
    if (record === null) return undefined;
    const seller =
      result === 'approved'
        ? await sellers.findOne({ applicationId }, { projection: { _id: 1 }, ...timeOf() })
        : null;
    return {
      applicationId,
      status: result,
      version: record.version,
      sellerId: seller?._id.toHexString() ?? null,
    };
  }

  const headOf = (ask: Ask, { applicationId, version }: Decision) => ({
    aggregate: { type: 'seller_application', id: applicationId, version },
    actor: { type: 'account' as const, id: ask.actor.accountId },
    correlationId: ask.requestId,
    causationId: ask.requestId,
  });

  async function tell(
    session: ClientSession,
    ask: Ask,
    record: ApplicationRecord,
    decision: Decision,
    { sections, byAppeal }: { sections: SellerFormSection[]; byAppeal: boolean },
  ): Promise<void> {
    await outbox.append(db, session, sellerStatusChangedEvent, {
      ...headOf(ask, decision),
      data: {
        applicationId: decision.applicationId,
        accountId: record.accountId,
        status: decision.status,
        sellerId: decision.sellerId,
        sections,
        byAppeal,
      },
    });
  }

  /** The answer as the application keeps it: with what it was given to. */
  const decisionOf = (
    ask: Ask,
    record: ApplicationRecord,
    result: ApplicationDecision['result'],
    problems: SellerProblem[],
  ): ApplicationDecision => ({
    result,
    at: clock.now(),
    by: ask.actor.accountId,
    byPerson: ask.actor.personId,
    problems,
    version: record.version + 1,
    sections: sectionVersions(record),
  });

  /** Makes the seller and the brand of an application, or of one whose appeal is approved. */
  async function approveNow(
    ask: Ask,
    applicationId: string,
    version: number,
    waiting: Waiting,
  ): Promise<Decision> {
    const before = await answered(ask, applicationId, version, 'approved');
    if (before !== undefined) return before;
    await assertNoStoreStaff(worksInStore, ask);
    const statesTold = await openStates(ask.requestId);
    return againAfterTwin(() =>
      withTransaction(
        client,
        async (session) => {
          const record = await toAnswer(ask, applicationId, version, waiting, session);
          const { business, brand, gst, contacts, agreement } = record;
          if (
            business.value === null ||
            brand.value === null ||
            gst.value === null ||
            contacts.value === null ||
            agreement === null
          ) {
            throw new Error('A sent application has every section.');
          }
          const { registrations } = gst.value;
          const problem = await stopped(brand.value, registrations, session);
          if (problem !== undefined) throw problem;
          const at = clock.now();
          const _id = new ObjectId();
          const sellerId = _id.toHexString();
          await sellers.insertOne(
            {
              _id,
              accountId: record.accountId,
              applicationId,
              status: 'active',
              version: 1,
              business: business.value,
              contacts: contacts.value,
              gstins: registrations,
              agreement,
              approvedAt: at,
              statesTold,
            },
            { session },
          );
          await brands.insertOne(
            {
              _id: new ObjectId(),
              name: brand.value.name,
              nameKey: brandNameKey(brand.value.name),
              sellerId,
              relation: brand.value.relation,
              createdAt: at,
            },
            { session },
          );
          const byAppeal = waiting === 'appeal';
          await applications.updateOne(
            { _id: record._id },
            {
              $set: {
                status: 'approved',
                toFix: [],
                decision: decisionOf(ask, record, 'approved', []),
                ...(byAppeal
                  ? {
                      'appeal.state': 'approved' as const,
                      'appeal.at': at,
                      'appeal.by': ask.actor.accountId,
                    }
                  : {}),
              },
              $inc: { version: 1 },
            },
            { session },
          );
          const decision: Decision = {
            applicationId,
            status: 'approved',
            version: record.version + 1,
            sellerId,
          };
          await tell(session, ask, record, decision, { sections: [], byAppeal });
          await appendAudit(outbox, db, session, byAppeal ? appealAnswered : approved, {
            ask,
            target: applicationTarget(applicationId),
            before: { status: record.status, ...(byAppeal ? { appeal: 'sent' } : {}) },
            after: { status: 'approved', sellerId, ...(byAppeal ? { appeal: 'approved' } : {}) },
          });
          return decision;
        },
        { clock },
      ),
    );
  }

  return Object.freeze({
    async assertMaySend(brand: SellerBrand, registrations: Registrations) {
      const problem = await stopped(brand, registrations);
      // The owner's own application goes in: Seller Ops changes the seller first (D-552 rule 5).
      if (problem !== undefined && problem.code !== 'CATALOG_BRAND_WITH_DISTRIBUTOR') throw problem;
    },

    approve: (ask: Ask, applicationId: string, version: number) =>
      approveNow(ask, applicationId, version, 'application'),
    approveAppeal: (ask: Ask, applicationId: string, version: number) =>
      approveNow(ask, applicationId, version, 'appeal'),

    async reject(ask: Ask, applicationId: string, version: number, problems: SellerProblem[]) {
      const before = await answered(ask, applicationId, version, 'rejected');
      if (before !== undefined) return before;
      await assertNoStoreStaff(worksInStore, ask);
      const toFix = [...new Set(problems.map((problem) => problem.section))];
      return withTransaction(
        client,
        async (session) => {
          const record = await toAnswer(ask, applicationId, version, 'application', session);
          await applications.updateOne(
            { _id: record._id },
            {
              $set: {
                status: 'rejected',
                toFix,
                decision: decisionOf(ask, record, 'rejected', problems),
                // The days it stays untouched begin now, not when it was sent.
                touchedAt: clock.now(),
              },
              $inc: { version: 1 },
            },
            { session },
          );
          const decision: Decision = {
            applicationId,
            status: 'rejected',
            version: record.version + 1,
            sellerId: null,
          };
          await tell(session, ask, record, decision, { sections: toFix, byAppeal: false });
          await appendAudit(outbox, db, session, rejected, {
            ask,
            target: applicationTarget(applicationId),
            before: { status: 'submitted' },
            after: { status: 'rejected', sections: toFix.join(', ') },
          });
          return decision;
        },
        { clock },
      );
    },

    async keepAppeal(ask: Ask, applicationId: string, version: number, note: string) {
      const kept: Decision = {
        applicationId,
        status: 'rejected',
        version: version + 1,
        sellerId: null,
      };
      // Answered already, and its own answer was lost.
      const before = await applications.findOne(
        {
          _id: new ObjectId(applicationId),
          version: kept.version,
          'appeal.state': 'kept',
          'appeal.by': ask.actor.accountId,
        },
        { projection: { _id: 1 }, ...timeOf() },
      );
      if (before !== null) return kept;
      await assertNoStoreStaff(worksInStore, ask);
      return withTransaction(
        client,
        async (session) => {
          const record = await toAnswer(ask, applicationId, version, 'appeal', session);
          const at = clock.now();
          await applications.updateOne(
            { _id: record._id },
            {
              $set: {
                'appeal.state': 'kept',
                'appeal.at': at,
                'appeal.by': ask.actor.accountId,
                'appeal.note': note,
                touchedAt: at,
              },
              $inc: { version: 1 },
            },
            { session },
          );
          await outbox.append(db, session, sellerAppealKeptEvent, {
            ...headOf(ask, kept),
            data: { applicationId, accountId: record.accountId },
          });
          await appendAudit(outbox, db, session, appealAnswered, {
            ask,
            target: applicationTarget(applicationId),
            before: { appeal: 'sent', status: 'rejected' },
            after: { appeal: 'kept', status: 'rejected' },
          });
          return kept;
        },
        { clock },
      );
    },
  });
}
