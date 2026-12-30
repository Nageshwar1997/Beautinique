import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound, type AppError } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  sellerStatusChangedEvent,
  type SellerBrand,
  type sellerDecisionSchema,
  type SellerGst,
} from '@beautinique/shared-contracts';
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from 'mongodb';
import type { output } from 'zod';

import { appendAudit, auditAction, type Ask } from './audit-entry.ts';
import { brandNameKey } from './brand-name.ts';
import {
  applicationNotSent,
  brandTaken,
  brandWithDistributor,
  gstinTaken,
  ownApplication,
} from './errors.ts';
import {
  APPLICATIONS,
  BRANDS,
  SELLERS,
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
}

const DUPLICATE_KEY = 11_000;

/** The sellers and their brands: who gets in, and the staff's answer to an application (D-084). */
export function createSellers(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
}): Sellers {
  const { client, db, clock, outbox } = options;
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const approved = auditAction('catalog.application.approved');
  const rejected = auditAction('catalog.application.rejected');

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

  /** The application that the asker answers, as they read it. */
  async function toAnswer(
    ask: Ask,
    applicationId: string,
    version: number,
    session: ClientSession,
  ): Promise<ApplicationRecord> {
    const record = await applications.findOne(
      { _id: new ObjectId(applicationId) },
      timeOf(session),
    );
    if (record === null) throw notFound();
    if (record.personId === ask.actor.personId) throw ownApplication();
    if (record.status !== 'submitted' || record.version !== version) throw applicationNotSent();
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

  async function tell(
    session: ClientSession,
    ask: Ask,
    record: ApplicationRecord,
    decision: Decision,
  ): Promise<void> {
    await outbox.append(db, session, sellerStatusChangedEvent, {
      aggregate: {
        type: 'seller_application',
        id: decision.applicationId,
        version: decision.version,
      },
      actor: { type: 'account', id: ask.actor.accountId },
      correlationId: ask.requestId,
      causationId: ask.requestId,
      data: {
        applicationId: decision.applicationId,
        accountId: record.accountId,
        status: decision.status,
        sellerId: decision.sellerId,
      },
    });
  }

  return Object.freeze({
    async assertMaySend(brand: SellerBrand, registrations: Registrations) {
      const problem = await stopped(brand, registrations);
      // The owner's own application goes in: Seller Ops changes the seller first (D-552 rule 5).
      if (problem !== undefined && problem.code !== 'CATALOG_BRAND_WITH_DISTRIBUTOR') throw problem;
    },

    async approve(ask: Ask, applicationId: string, version: number) {
      const before = await answered(ask, applicationId, version, 'approved');
      if (before !== undefined) return before;
      const make = () =>
        withTransaction(
          client,
          async (session) => {
            const record = await toAnswer(ask, applicationId, version, session);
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
            await applications.updateOne(
              { _id: record._id },
              {
                $set: {
                  status: 'approved',
                  decision: { result: 'approved', at, by: ask.actor.accountId, problems: [] },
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
            await tell(session, ask, record, decision);
            await appendAudit(outbox, db, session, approved, {
              ask,
              applicationId,
              before: { status: 'submitted' },
              after: { status: 'approved', sellerId },
            });
            return decision;
          },
          { clock },
        );
      try {
        return await make();
      } catch (error) {
        // Another approval of the brand or the GSTIN won at the same moment (AC-CATALOG-1): the
        // unique index turned this one away, and asked again it finds the winner and says who it is.
        if (error instanceof MongoServerError && error.code === DUPLICATE_KEY) return make();
        throw error;
      }
    },

    async reject(ask: Ask, applicationId: string, version: number, problems: SellerProblem[]) {
      const before = await answered(ask, applicationId, version, 'rejected');
      if (before !== undefined) return before;
      const toFix = [...new Set(problems.map((problem) => problem.section))];
      return withTransaction(
        client,
        async (session) => {
          const record = await toAnswer(ask, applicationId, version, session);
          await applications.updateOne(
            { _id: record._id },
            {
              $set: {
                status: 'rejected',
                toFix,
                decision: {
                  result: 'rejected',
                  at: clock.now(),
                  by: ask.actor.accountId,
                  problems,
                },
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
          await tell(session, ask, record, decision);
          await appendAudit(outbox, db, session, rejected, {
            ask,
            applicationId,
            before: { status: 'submitted' },
            after: { status: 'rejected', sections: toFix.join(', ') },
          });
          return decision;
        },
        { clock },
      );
    },
  });
}
