import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import { notFound } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  catalogMediaPurposes,
  SELLER_QUEUE_PAGE,
  type SellerAnswerStop,
  type SellerFormSection,
  type SellerMark,
  type SellerQueue,
  type SellerQueueItem,
  type sellerQueueCountsSchema,
  type sellerQueueSchema,
  type SellerReview,
} from '@beautinique/shared-contracts';
import { ObjectId, type Db, type Filter, type MongoClient, type Sort } from 'mongodb';
import type { output } from 'zod';

import { appliedToSell, gaveAnswer, type WorksInStore } from './answerers.ts';
import { viewOfDocument, type LogisticsClient } from './applications.ts';
import {
  appendAudit,
  applicationTarget,
  auditAction,
  type Ask,
  type AuditEntry,
} from './audit-entry.ts';
import type { Documents, MediaClient } from './documents.ts';
import {
  APPLICATIONS,
  BRANDS,
  SELLERS,
  STORE_STATES,
  type ApplicationRecord,
  type BrandRecord,
  type DocumentRecord,
  type SectionValues,
  type SellerRecord,
  type StoreStateRecord,
} from './records.ts';

const DAY_MS = 86_400_000;

/** How long something waits for an answer: its whole days, and whether that is too long. */
export function waitOf(since: Date, now: Date, lateDays: number): { days: number; late: boolean } {
  const waited = Math.max(0, now.getTime() - since.getTime());
  return { days: Math.floor(waited / DAY_MS), late: waited > lateDays * DAY_MS };
}

/** The place in a list where a page ends: a moment, and the id among those of that moment. */
export const cursorOf = (at: Date, id: ObjectId): string =>
  `${String(at.getTime())}.${id.toHexString()}`;

/** The items after a page, in the order of the list. */
export function afterCursor(
  field: string,
  order: 1 | -1,
  cursor: string | undefined,
): Record<string, unknown> {
  if (cursor === undefined) return {};
  const [at, id] = cursor.split('.') as [string, string];
  const next = order === 1 ? '$gt' : '$lt';
  const moment = new Date(Number(at));
  return {
    $or: [
      { [field]: { [next]: moment } },
      { [field]: moment, _id: { [next]: ObjectId.createFromHexString(id) } },
    ],
  };
}

/** Gives the staff a link to a document, with its audit entry. */
export type OpenDocument = (
  ask: Ask,
  document: DocumentRecord,
  target: AuditEntry['target'],
) => Promise<{ url: string; expiresAt: string }>;

/** The link is made first and given last: no document opens without its audit entry (D-552 rule 8). */
export function createOpenDocument(options: {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  media: MediaClient;
}): OpenDocument {
  const { client, db, clock, outbox, media } = options;
  const opened = auditAction('catalog.document.opened');
  return async (ask, { _id, kind, applicationId }, target) => {
    const link = await media.privateUrl(
      { assetId: _id, purpose: catalogMediaPurposes[kind].name, recordId: applicationId },
      { actor: ask.actor, requestId: ask.requestId },
    );
    await withTransaction(
      client,
      (session) =>
        appendAudit(outbox, db, session, opened, {
          ask,
          target,
          before: {},
          after: { kind, documentId: _id },
        }),
      { clock },
    );
    return link;
  };
}

export interface Review {
  /** One list of Seller Ops, a page at a time (D-553 rule 5). */
  queue(list: SellerQueue, cursor: string | undefined): Promise<output<typeof sellerQueueSchema>>;
  counts(): Promise<output<typeof sellerQueueCountsSchema>>;
  /** An application as it was sent; one that is with its seller is not there. */
  read(ask: Ask, applicationId: string): Promise<SellerReview>;
  /** A link to a document of one, with an audit entry each time (D-552 rule 8). */
  openDocument(
    ask: Ask,
    applicationId: string,
    documentId: string,
  ): Promise<{ url: string; expiresAt: string }>;
}

interface List {
  filter: Filter<ApplicationRecord>;
  /** The time it is in the order of: the oldest first when it waits, else the newest. */
  field: 'sentAt' | 'appeal.sentAt' | 'decision.at';
  waits: boolean;
}
const LISTS: Readonly<Record<SellerQueue, List>> = Object.freeze({
  toCheck: { filter: { status: 'submitted' }, field: 'sentAt', waits: true },
  appeals: { filter: { 'appeal.state': 'sent' }, field: 'appeal.sentAt', waits: true },
  sentBack: {
    // One of which only the answer is left has nothing to read (D-193).
    filter: { status: 'rejected', 'appeal.state': { $ne: 'sent' }, erasedAt: null },
    field: 'decision.at',
    waits: false,
  },
  approved: { filter: { status: 'approved' }, field: 'decision.at', waits: false },
});
const timeIn = (record: ApplicationRecord, field: List['field']): Date => {
  const at =
    field === 'sentAt'
      ? record.sentAt
      : field === 'decision.at'
        ? record.decision?.at
        : record.appeal?.sentAt;
  return at ?? record.touchedAt;
};

/** What an application waits for now, and since when. */
const waitingOf = ({ status, sentAt, appeal }: ApplicationRecord) =>
  status === 'submitted' && sentAt !== null
    ? { of: 'answer' as const, since: sentAt }
    : appeal?.state === 'sent'
      ? { of: 'appeal' as const, since: appeal.sentAt }
      : undefined;

const gstinsOf = (record: ApplicationRecord): string[] =>
  record.gst.value?.registrations.map(({ gstin }) => gstin) ?? [];

/** The other applications that an answer to one is about too: sent, sent back, or approved. */
const SENT_ONCE = Object.freeze({
  status: { $in: ['submitted' as const, 'rejected' as const, 'approved' as const] },
});

/**
 * What Seller Ops and Master read of the applications (D-553 rules 4 and 5). A draft, and one that
 * was taken back, are the seller's alone: here they are as if they were not there.
 */
export function createReview(options: {
  db: Db;
  clock: Clock;
  documents: Documents;
  logistics: LogisticsClient;
  lateDays: () => number;
  openDocument: OpenDocument;
  worksInStore: WorksInStore;
}): Review {
  const { db, clock, documents, logistics, lateDays, openDocument, worksInStore } = options;
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const sellers = db.collection<SellerRecord>(SELLERS);
  const brands = db.collection<BrandRecord>(BRANDS);
  const storeStates = db.collection<StoreStateRecord>(STORE_STATES);

  /**
   * What to look at first on each application (D-553 rule 5). Of one that waits: whether its brand
   * or a GSTIN of it is in another application or with a seller, and whether a distributor sells the
   * brand. Asked once for all of them: O(applications of the page and those that share with them).
   */
  async function marksOf(
    records: readonly ApplicationRecord[],
  ): Promise<(record: ApplicationRecord) => SellerMark[]> {
    const waiting = records.filter((record) => waitingOf(record) !== undefined);
    const brandKeys = waiting.flatMap(({ brandKey }) => (brandKey === undefined ? [] : [brandKey]));
    const gstins = waiting.flatMap(gstinsOf);
    const [sameBrand, sameGstin, taken, withGstin] =
      waiting.length === 0
        ? [[], [], [], []]
        : await Promise.all([
            applications
              .find(
                { ...SENT_ONCE, brandKey: { $in: brandKeys } },
                { projection: { brandKey: 1 }, ...timeOf() },
              )
              .toArray(),
            applications
              .find(
                { ...SENT_ONCE, 'gst.value.registrations.gstin': { $in: gstins } },
                { projection: { gst: 1 }, ...timeOf() },
              )
              .toArray(),
            brands
              .find(
                { nameKey: { $in: brandKeys }, relation: 'distributor' },
                { projection: { nameKey: 1 }, ...timeOf() },
              )
              .toArray(),
            sellers
              .find({ 'gstins.gstin': { $in: gstins } }, { projection: { gstins: 1 }, ...timeOf() })
              .toArray(),
          ]);
    /** Who has each value: the ids of the applications, or of the sellers. */
    const holders = (pairs: readonly (readonly [string, string])[]) => {
      const byValue = new Map<string, Set<string>>();
      for (const [value, id] of pairs) {
        byValue.set(value, (byValue.get(value) ?? new Set()).add(id));
      }
      return byValue;
    };
    const ofBrand = holders(
      sameBrand.map(({ _id, brandKey }) => [brandKey ?? '', _id.toHexString()] as const),
    );
    const ofGstin = holders([
      ...sameGstin.flatMap((record) =>
        gstinsOf(record).map((gstin) => [gstin, record._id.toHexString()] as const),
      ),
      ...withGstin.flatMap((seller) =>
        seller.gstins.map(({ gstin }) => [gstin, seller._id.toHexString()] as const),
      ),
    ]);
    const withDistributor = new Set(taken.map(({ nameKey }) => nameKey));
    return (record) => {
      const id = record._id.toHexString();
      const elsewhere = (held: ReadonlySet<string> | undefined) =>
        held !== undefined && held.size > (held.has(id) ? 1 : 0);
      const waits = waitingOf(record) !== undefined;
      const { brandKey = '' } = record;
      return [
        ...(waits && elsewhere(ofBrand.get(brandKey)) ? (['sameBrand'] as const) : []),
        ...(waits && gstinsOf(record).some((gstin) => elsewhere(ofGstin.get(gstin)))
          ? (['sameGstin'] as const)
          : []),
        ...(waits && withDistributor.has(brandKey) ? (['brandHasDistributor'] as const) : []),
        ...(record.business.value?.relatedParty === true ? (['relatedParty'] as const) : []),
      ];
    };
  }

  /** The application as the staff may read it: sent, sent back or approved. */
  async function toRead(applicationId: string): Promise<ApplicationRecord> {
    const record = await applications.findOne(
      { _id: ObjectId.createFromHexString(applicationId), status: { $ne: 'draft' } },
      timeOf(),
    );
    if (record === null) throw notFound();
    return record;
  }
  /** Its files as they were answered: one added since a rejection is not sent yet. */
  async function sentFilesOf(record: ApplicationRecord): Promise<DocumentRecord[]> {
    const attached = await documents.attachedOf(record._id.toHexString());
    const { status, decision } = record;
    return status === 'rejected' && decision !== null
      ? attached.filter(({ addedAt }) => addedAt === null || addedAt <= decision.at)
      : attached;
  }

  return Object.freeze({
    async queue(list: SellerQueue, cursor: string | undefined) {
      const { filter, field, waits } = LISTS[list];
      const order = waits ? 1 : -1;
      const sort: Sort = [
        [field, order],
        ['_id', order],
      ];
      const found = await applications
        .find({ $and: [filter, afterCursor(field, order, cursor)] }, { sort, ...timeOf() })
        .limit(SELLER_QUEUE_PAGE + 1)
        .toArray();
      const page = found.slice(0, SELLER_QUEUE_PAGE);
      const markOf = await marksOf(page);
      const now = clock.now();
      const last = page.at(-1);
      return {
        items: page.map((record): SellerQueueItem => {
          const at = timeIn(record, field);
          const waited = waitOf(at, now, lateDays());
          return {
            applicationId: record._id.toHexString(),
            business: record.business.value?.name ?? '',
            brand: record.brand.value?.name ?? '',
            relation: record.brand.value?.relation ?? 'owner',
            at: at.toISOString(),
            days: waits ? waited.days : null,
            late: waits && waited.late,
            marks: markOf(record),
          };
        }),
        next:
          found.length > SELLER_QUEUE_PAGE && last !== undefined
            ? cursorOf(timeIn(last, field), last._id)
            : null,
      };
    },

    async counts() {
      const [toCheck, appeals, states] = await Promise.all([
        applications.countDocuments(LISTS.toCheck.filter, timeOf()),
        applications.countDocuments(LISTS.appeals.filter, timeOf()),
        storeStates.countDocuments({ status: 'submitted' }, timeOf()),
      ]);
      return { toCheck, appeals, states };
    },

    async read(ask: Ask, applicationId: string) {
      const record = await toRead(applicationId);
      const [markOf, attached, states, applied, works] = await Promise.all([
        marksOf([record]),
        sentFilesOf(record),
        logistics.states({}, { actor: ask.actor, requestId: ask.requestId }),
        appliedToSell(db, ask.actor),
        worksInStore(ask),
      ]);
      const { status, decision, appeal } = record;
      const waiting = waitingOf(record);
      // What its seller changed since a rejection is not sent: that section is theirs until it is.
      const sent = <S extends SellerFormSection>(section: S): SectionValues[S] | null =>
        status === 'rejected' && decision?.sections[section] !== record[section].version
          ? null
          : (record[section].value as SectionValues[S] | null);
      const [business, gst] = [sent('business'), sent('gst')];
      const named = new Set([
        ...(business === null ? [] : [business.stateCode]),
        ...(gst?.registrations.map(({ stateCode }) => stateCode) ?? []),
      ]);
      const stop: SellerAnswerStop | null =
        waiting === undefined
          ? null
          : applied || works
            ? 'relatedToSeller'
            : waiting.of === 'appeal' && gaveAnswer(ask.actor, decision)
              ? 'ownRejection'
              : null;
      return {
        applicationId,
        status,
        version: record.version,
        sentAt: record.sentAt?.toISOString() ?? null,
        ...(waiting === undefined
          ? { days: null, late: false }
          : waitOf(waiting.since, clock.now(), lateDays())),
        marks: markOf(record),
        business,
        brand: sent('brand'),
        gst,
        contacts: sent('contacts'),
        states: states
          .filter(({ code }) => named.has(code))
          .map(({ code, name }) => ({ code, name })),
        documents: attached.map(viewOfDocument),
        agreement:
          record.agreement === null
            ? null
            : { version: record.agreement.version, at: record.agreement.at.toISOString() },
        decision:
          decision === null || status === 'submitted'
            ? null
            : {
                result: decision.result,
                at: decision.at.toISOString(),
                problems: decision.problems,
              },
        appeal:
          appeal === undefined || appeal.state === 'takenBack'
            ? null
            : { text: appeal.text, sentAt: appeal.sentAt.toISOString(), note: appeal.note },
        waitsFor: waiting?.of ?? null,
        stop,
      };
    },

    async openDocument(ask: Ask, applicationId: string, documentId: string) {
      const record = await toRead(applicationId);
      const document = (await sentFilesOf(record)).find(({ _id }) => _id === documentId);
      if (document === undefined) throw notFound();
      return openDocument(ask, document, applicationTarget(applicationId));
    },
  });
}
