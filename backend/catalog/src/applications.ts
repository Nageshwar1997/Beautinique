import { isDeepStrictEqual } from 'node:util';

import type { Outbox } from '@beautinique/backend-events';
import { timeOf, withTransaction } from '@beautinique/backend-mongo';
import {
  AppError,
  notFound,
  validationFailed,
  type FacadeClient,
} from '@beautinique/backend-server-kit';
import type { identityFacade } from '@beautinique/service-identity/facade';
import type { logisticsFacade } from '@beautinique/service-logistics/facade';
import type { Clock } from '@beautinique/shared-clock';
import {
  catalogMediaPurposes,
  SELLER_DOCUMENT_MAX,
  SELLER_NOTICE_VERSION,
  SELLER_SECTIONS,
  sellerStatusChangedEvent,
  type GstinCheck,
  type mySellerApplicationSchema,
  type SellerAppeal,
  type SellerApplication,
  type sellerApplicationOptionsSchema,
  type SellerDocument,
  type SellerDocumentKind,
  type sellerDocumentUploadSchema,
  type SellerFormSection,
  type SellerSection,
  type SellerSectionState,
} from '@beautinique/shared-contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { output } from 'zod';

import { appendAudit, applicationTarget, auditAction, type Ask } from './audit-entry.ts';
import { brandNameKey } from './brand-name.ts';
import { checkBusiness, checkGst, NO_WAREHOUSE_IN_STATE, type StateOfStore } from './checks.ts';
import type { Documents, MediaClient } from './documents.ts';
import {
  appealClosed,
  appealNotSent,
  appealSent,
  applicationApproved,
  applicationIncomplete,
  applicationSent,
  documentRefused,
  documentsFull,
  formChanged,
  noticeRequired,
  noWarehouse,
} from './errors.ts';
import { gstStateCodeOf } from './gst-states.ts';
import type { CatalogLogger } from './logger.ts';
import {
  APPLICATIONS,
  SELLER_DOCUMENTS,
  type ApplicationRecord,
  type DocumentRecord,
  type SectionValues,
} from './records.ts';
import type { Sellers } from './sellers.ts';

export type IdentityClient = FacadeClient<(typeof identityFacade)['methods']>;
export type LogisticsClient = FacadeClient<(typeof logisticsFacade)['methods']>;
type Consents = Awaited<ReturnType<IdentityClient['sellerConsents']>>;

const DAY_MS = 86_400_000;
const after = (at: Date, days: number): Date => new Date(at.getTime() + days * DAY_MS);

/** The section that a document is of: a change of it is a change of the section. */
const SECTION_OF: Readonly<Record<SellerDocumentKind, SellerFormSection>> = Object.freeze({
  pan: 'business',
  gstCertificate: 'gst',
  brandProof: 'brand',
});

/** The days that Master sets (D-522). */
export interface ApplicationDays {
  draft: number;
  rejectedDocuments: number;
}

export interface Applications {
  /** The asker's application, and whether they agreed to the notice of now. */
  mine(ask: Ask): Promise<output<typeof mySellerApplicationSchema>>;
  options(ask: Ask): Promise<output<typeof sellerApplicationOptionsSchema>>;
  /** Starts one, once the notice is agreed to; one that is there stays as it is. */
  start(ask: Ask): Promise<SellerApplication>;
  /** Saves a section whose form was opened with this version of it. */
  save<S extends SellerFormSection>(
    ask: Ask,
    section: S,
    form: { version: number; value: SectionValues[S] },
  ): Promise<SellerApplication>;
  upload(
    ask: Ask,
    file: Pick<SellerDocument, 'kind' | 'stateCode' | 'type' | 'bytes'>,
  ): Promise<output<typeof sellerDocumentUploadSchema>>;
  /** Adds an uploaded document once media has checked it; `added` is false while it still does. */
  add(ask: Ask, documentId: string): Promise<{ added: boolean; application: SellerApplication }>;
  remove(ask: Ask, documentId: string): Promise<SellerApplication>;
  link(ask: Ask, documentId: string): Promise<{ url: string; expiresAt: string }>;
  /** Sends the application as it was read. */
  send(ask: Ask, version: number): Promise<SellerApplication>;
  /** Takes a sent one back to a draft; one that is not sent stays as it is. */
  takeBack(ask: Ask): Promise<SellerApplication>;
  /** Appeals the answer to the application, which goes as it was answered (D-553 rule 6). */
  appeal(ask: Ask, form: { version: number; text: string }): Promise<SellerApplication>;
  /** Takes the appeal back: the form opens again, and this answer is not appealed any more. */
  takeAppealBack(ask: Ask): Promise<SellerApplication>;
}

export interface ApplicationsOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  documents: Documents;
  sellers: Sellers;
  identity: IdentityClient;
  logistics: LogisticsClient;
  media: MediaClient;
  days: () => ApplicationDays;
  gstinCheck: GstinCheck;
  logger: CatalogLogger;
}

/** What the checklist says of each section (D-552 rule 3). */
export function sectionStates(
  record: ApplicationRecord,
  documents: readonly DocumentRecord[],
  agreement: Consents['agreement'],
): Record<SellerSection, SellerSectionState> {
  const has = (kind: SellerDocumentKind) => documents.some((one) => one.kind === kind);
  const certified = new Set(
    documents.filter((one) => one.kind === 'gstCertificate').map((one) => one.stateCode),
  );
  const done: Record<SellerSection, boolean> = {
    business: record.business.value !== null && has('pan'),
    brand: record.brand.value !== null && has('brandProof'),
    gst:
      record.gst.value?.registrations.every(({ stateCode }) => certified.has(stateCode)) ?? false,
    contacts: record.contacts.value !== null,
    agreement: agreement.agreed?.version === agreement.current,
  };
  const toFix = new Set<SellerSection>(record.toFix);
  const stateOf = (section: SellerSection): SellerSectionState =>
    toFix.has(section) ? 'fix' : done[section] ? 'done' : 'toDo';
  return {
    business: stateOf('business'),
    brand: stateOf('brand'),
    gst: stateOf('gst'),
    contacts: stateOf('contacts'),
    agreement: stateOf('agreement'),
  };
}

/**
 * Whether the answer can be appealed now (D-553 rule 6): once, and only while the application is as
 * it was answered. Its version says that: a change of the form counts it up, and its files going does.
 */
const appealable = ({ status, version, decision, appeal }: ApplicationRecord): boolean =>
  status === 'rejected' && appeal === undefined && decision?.version === version;

const viewOfAppeal = (record: ApplicationRecord): SellerAppeal => {
  const { appeal } = record;
  const state =
    appeal?.state === 'sent' || appeal?.state === 'kept'
      ? appeal.state
      : appealable(record)
        ? 'open'
        : 'closed';
  return {
    state,
    text: appeal?.text ?? null,
    sentAt: appeal?.sentAt.toISOString() ?? null,
    note: appeal?.note ?? null,
  };
};

/**
 * When the days of a rejected application's files begin: with the answer, or when its appeal was
 * over; `null` while the appeal waits, which keeps them (D-553 rule 6).
 */
const filesFrom = ({ decision, appeal }: ApplicationRecord): number | null =>
  appeal?.state === 'sent'
    ? null
    : Math.max(decision?.at.getTime() ?? 0, appeal?.at?.getTime() ?? 0);

export const viewOfDocument = (record: DocumentRecord): SellerDocument => ({
  id: record._id,
  kind: record.kind,
  stateCode: record.stateCode,
  type: record.type,
  bytes: record.bytes,
  addedAt: (record.addedAt ?? record.changedAt).toISOString(),
});

export function applicationView(
  record: ApplicationRecord,
  documents: readonly DocumentRecord[],
  { agreement }: Consents,
  days: ApplicationDays,
): SellerApplication {
  const { decision, status } = record;
  // The first of its files to go: each stays its days from the answer, or from when it was added.
  const from = status === 'rejected' ? filesFrom(record) : null;
  const files =
    from === null ? [] : documents.map(({ addedAt }) => Math.max(from, addedAt?.getTime() ?? 0));
  return {
    id: record._id.toHexString(),
    status,
    version: record.version,
    sections: sectionStates(record, documents, agreement),
    business: record.business,
    brand: record.brand,
    gst: record.gst,
    contacts: record.contacts,
    documents: documents.map(viewOfDocument),
    agreement,
    sentAt: record.sentAt?.toISOString() ?? null,
    rejection:
      status === 'rejected' && decision !== null
        ? {
            at: decision.at.toISOString(),
            problems: decision.problems,
            appeal: viewOfAppeal(record),
          }
        : null,
    deletedOn:
      status === 'draft' && record.erasedAt === null
        ? after(record.touchedAt, days.draft).toISOString()
        : null,
    documentsDeletedOn:
      files.length === 0
        ? null
        : after(new Date(Math.min(...files)), days.rejectedDocuments).toISOString(),
  };
}

function assertEditable({ status, appeal }: Pick<ApplicationRecord, 'status' | 'appeal'>): void {
  if (status === 'submitted') throw applicationSent();
  if (status === 'approved') throw applicationApproved();
  if (appeal?.state === 'sent') throw appealSent();
}

/**
 * A seller's application (docs/tasks/11-catalog/TASK.md §3.1, D-552), always the asker's own
 * (SR-034). Every change of it is one transaction that writes its record, so two at one moment
 * follow each other; its `version` counts them, so what is sent is what was read.
 */
export function createApplications(options: ApplicationsOptions): Applications {
  const { client, db, clock, outbox, documents, sellers, identity, logistics, media } = options;
  const { days, gstinCheck, logger } = options;
  const applications = db.collection<ApplicationRecord>(APPLICATIONS);
  const files = db.collection<DocumentRecord>(SELLER_DOCUMENTS);
  const sent = auditAction('catalog.application.sent');
  const takenBack = auditAction('catalog.application.takenBack');
  const appealed = auditAction('catalog.appeal.sent');
  const appealTakenBack = auditAction('catalog.appeal.takenBack');

  const contextOf = ({ actor, requestId }: Ask) => ({ actor, requestId });
  const consentsOf = (ask: Ask) =>
    identity.sellerConsents({ accountId: ask.actor.accountId }, contextOf(ask));
  const statesFor = (ask: Ask): Promise<StateOfStore[]> => logistics.states({}, contextOf(ask));

  const find = (accountId: string, session?: ClientSession) =>
    applications.findOne({ accountId }, timeOf(session));
  const own = async (accountId: string, session?: ClientSession): Promise<ApplicationRecord> => {
    const record = await find(accountId, session);
    if (record === null) throw notFound();
    return record;
  };
  const ownDocument = async (ask: Ask, documentId: string): Promise<DocumentRecord> => {
    const record = await files.findOne(
      { _id: documentId, accountId: ask.actor.accountId, state: { $ne: 'dropped' } },
      timeOf(),
    );
    if (record === null) throw notFound();
    return record;
  };

  async function viewNow(ask: Ask): Promise<SellerApplication> {
    const [record, consents] = await Promise.all([own(ask.actor.accountId), consentsOf(ask)]);
    const attached = await documents.attachedOf(record._id.toHexString());
    return applicationView(record, attached, consents, days());
  }

  /** The files of what a change dropped, after it: what does not go now, goes with the daily job. */
  async function finishDrops(applicationId: string, requestId: string): Promise<void> {
    try {
      await documents.finishDrops(applicationId, requestId);
    } catch (error) {
      logger.warn(
        { requestId, error: error instanceof Error ? error.message : String(error) },
        'The files that an application dropped are left for the daily job.',
      );
    }
  }

  interface Change {
    set?: Partial<ApplicationRecord>;
    /** The section that is changed: what the last rejection said of it is put right. */
    section: SellerFormSection;
  }
  /** One change of an application by its seller; `null` from the work changes nothing. */
  async function change(
    ask: Ask,
    work: (
      record: ApplicationRecord,
      session: ClientSession,
      applicationId: string,
    ) => Promise<Change | null>,
  ): Promise<void> {
    const applicationId = await withTransaction(
      client,
      async (session) => {
        const record = await own(ask.actor.accountId, session);
        assertEditable(record);
        const id = record._id.toHexString();
        const made = await work(record, session, id);
        if (made === null) return id;
        await applications.updateOne(
          { _id: record._id },
          {
            $set: {
              ...made.set,
              toFix: record.toFix.filter((section) => section !== made.section),
              touchedAt: clock.now(),
              erasedAt: null,
            },
            $inc: { version: 1 },
          },
          { session },
        );
        return id;
      },
      { clock },
    );
    await finishDrops(applicationId, ask.requestId);
  }

  async function tell(
    session: ClientSession,
    ask: Ask,
    record: ApplicationRecord,
    status: ApplicationRecord['status'],
  ): Promise<void> {
    const id = record._id.toHexString();
    await outbox.append(db, session, sellerStatusChangedEvent, {
      aggregate: { type: 'seller_application', id, version: record.version + 1 },
      actor: { type: 'account', id: ask.actor.accountId },
      correlationId: ask.requestId,
      causationId: ask.requestId,
      data: {
        applicationId: id,
        accountId: record.accountId,
        status,
        sellerId: null,
        sections: [],
        byAppeal: false,
      },
    });
  }

  return Object.freeze({
    async mine(ask: Ask) {
      const [record, consents] = await Promise.all([find(ask.actor.accountId), consentsOf(ask)]);
      const attached = record === null ? [] : await documents.attachedOf(record._id.toHexString());
      return {
        notice: { version: SELLER_NOTICE_VERSION, agreed: consents.noticeAgreed },
        application: record === null ? null : applicationView(record, attached, consents, days()),
      };
    },

    async options(ask: Ask) {
      const states = await statesFor(ask);
      return {
        states: states.map((state) => ({ ...state, gstCode: gstStateCodeOf(state.code) })),
        gstinCheck,
      };
    },

    async start(ask: Ask) {
      const { accountId, personId } = ask.actor;
      const { noticeAgreed } = await consentsOf(ask);
      if (!noticeAgreed) throw noticeRequired();
      const now = clock.now();
      const nothing = { version: 0, value: null };
      // Two starts at one moment: the unique account keeps one, and both read it.
      await applications.updateOne(
        { accountId },
        {
          $setOnInsert: {
            personId,
            status: 'draft',
            version: 0,
            business: nothing,
            brand: nothing,
            gst: nothing,
            contacts: nothing,
            toFix: [],
            agreement: null,
            sentAt: null,
            decision: null,
            createdAt: now,
            touchedAt: now,
            erasedAt: null,
          },
        },
        { upsert: true },
      );
      return viewNow(ask);
    },

    async save<S extends SellerFormSection>(
      ask: Ask,
      section: S,
      form: { version: number; value: SectionValues[S] },
    ) {
      // What was taken of a section's form, before its state is asked: a wrong field says so.
      if (section === 'business') {
        checkBusiness(form.value as SectionValues['business'], await statesFor(ask), gstinCheck);
      }
      const registrations =
        section === 'gst' ? (form.value as SectionValues['gst']).registrations : null;
      if (registrations !== null) {
        checkGst({ registrations }, await statesFor(ask), gstinCheck);
      }
      await change(ask, async (record, session, applicationId) => {
        const saved = record[section];
        const same = isDeepStrictEqual(saved.value, form.value);
        // The same save again (its answer was lost) changes nothing. One that a rejection asked
        // for counts, though it is the same: its seller looked at it, and says that it is right.
        if (same && !record.toFix.includes(section)) return null;
        if (saved.version !== form.version) throw formChanged();
        if (registrations !== null) {
          await documents.drop(
            {
              applicationId,
              kind: 'gstCertificate',
              stateCode: { $nin: registrations.map((one) => one.stateCode) },
            },
            session,
          );
        }
        return { section, set: { [section]: { version: saved.version + 1, value: form.value } } };
      });
      return viewNow(ask);
    },

    async upload(
      ask: Ask,
      {
        kind,
        stateCode,
        type,
        bytes,
      }: Pick<SellerDocument, 'kind' | 'stateCode' | 'type' | 'bytes'>,
    ) {
      const { accountId } = ask.actor;
      const record = await own(accountId);
      assertEditable(record);
      if ((kind === 'gstCertificate') !== (stateCode !== null)) {
        throw validationFailed([
          { path: 'stateCode', message: 'A GST certificate is of a state, and only that is.' },
        ]);
      }
      if (stateCode !== null) {
        const states = await statesFor(ask);
        if (!states.some((state) => state.warehouse && state.code === stateCode)) {
          throw validationFailed([{ path: 'stateCode', message: NO_WAREHOUSE_IN_STATE }]);
        }
      }
      const applicationId = record._id.toHexString();
      if (kind === 'brandProof') {
        const proofs = await files.countDocuments(
          { applicationId, kind, state: 'attached' },
          timeOf(),
        );
        if (proofs >= SELLER_DOCUMENT_MAX.brandProof) {
          throw documentsFull(SELLER_DOCUMENT_MAX.brandProof);
        }
      }
      const signed = await media.signUpload(
        { purpose: catalogMediaPurposes[kind].name, accountId, type, bytes },
        contextOf(ask),
      );
      if (signed.upload.method !== 'PUT') throw new Error('A private file is uploaded with a PUT.');
      await files.insertOne({
        _id: signed.assetId,
        applicationId,
        accountId,
        kind,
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

    async add(ask: Ask, documentId: string) {
      const { accountId } = ask.actor;
      const document = await ownDocument(ask, documentId);
      if (document.state === 'attached') return { added: true, application: await viewNow(ask) };
      assertEditable(await own(accountId));
      const { kind, stateCode, applicationId } = document;
      const purpose = catalogMediaPurposes[kind].name;
      const file = await media.confirmUpload({ assetId: documentId, purpose }, contextOf(ask));
      // A private image is encoded again before it is ready (D-495 rule 2): it is asked again.
      if (file.state === 'uploaded') return { added: false, application: await viewNow(ask) };
      if (file.state === 'rejected') {
        await files.deleteOne({ _id: documentId, state: 'signed' });
        throw documentRefused();
      }
      const { bytes } = await media.attach(
        { assetId: documentId, purpose, accountId, recordId: applicationId },
        contextOf(ask),
      );
      try {
        await change(ask, async (_record, session) => {
          const there = { applicationId, kind, state: 'attached' as const };
          const max = SELLER_DOCUMENT_MAX[kind];
          if (max === 1) {
            // The new file takes the place of the one before it.
            await documents.drop({ ...there, stateCode }, session);
          } else if ((await files.countDocuments(there, { session })) >= max) {
            throw documentsFull(max);
          }
          const added = await files.updateOne(
            { _id: documentId, state: 'signed' },
            { $set: { state: 'attached', bytes, addedAt: clock.now(), changedAt: clock.now() } },
            { session },
          );
          // Another call added it meanwhile, or it went: that stands.
          if (added.modifiedCount === 0) return null;
          return { section: SECTION_OF[kind] };
        });
      } catch (error) {
        // Media keeps a file that is joined: one that the application does not take goes again. After a
        // 503 it stays, and the same call may take it yet.
        if (error instanceof AppError && error.status < 500) {
          await documents.drop({ _id: documentId, state: 'signed' });
          await finishDrops(applicationId, ask.requestId);
        }
        throw error;
      }
      return { added: true, application: await viewNow(ask) };
    },

    async remove(ask: Ask, documentId: string) {
      const { kind, state } = await ownDocument(ask, documentId);
      if (state !== 'attached') throw notFound();
      await change(ask, async (_record, session) => {
        const dropped = await documents.drop({ _id: documentId, state: 'attached' }, session);
        return dropped === 0 ? null : { section: SECTION_OF[kind] };
      });
      return viewNow(ask);
    },

    async link(ask: Ask, documentId: string) {
      const { kind, state, applicationId } = await ownDocument(ask, documentId);
      if (state !== 'attached') throw notFound();
      return media.privateUrl(
        {
          assetId: documentId,
          purpose: catalogMediaPurposes[kind].name,
          recordId: applicationId,
        },
        contextOf(ask),
      );
    },

    async send(ask: Ask, version: number) {
      const { accountId } = ask.actor;
      const [record, consents, states] = await Promise.all([
        own(accountId),
        consentsOf(ask),
        statesFor(ask),
      ]);
      // Sent already (its answer was lost, or in another tab): there is one to answer, as it is.
      if (record.status === 'submitted') return viewNow(ask);
      assertEditable(record);
      if (!consents.noticeAgreed) throw noticeRequired();
      const open = new Set(states.filter((state) => state.warehouse).map((state) => state.code));
      if (open.size === 0) throw noWarehouse();
      if (record.version !== version) throw formChanged();
      const { business, brand, gst, contacts } = record;
      const applicationId = record._id.toHexString();
      const checklist = sectionStates(
        record,
        await documents.attachedOf(applicationId),
        consents.agreement,
      );
      const registrations = gst.value?.registrations ?? [];
      // A warehouse can close after its state's GSTIN was saved: one that is open is left (D-036).
      const served = registrations.some(({ stateCode }) => open.has(stateCode));
      const left = SELLER_SECTIONS.filter(
        (section) => checklist[section] !== 'done' || (section === 'gst' && !served),
      );
      const { agreed } = consents.agreement;
      if (
        left.length > 0 ||
        business.value === null ||
        brand.value === null ||
        contacts.value === null ||
        agreed === null
      ) {
        throw applicationIncomplete(left);
      }
      const sentBrand = brand.value;
      await sellers.assertMaySend(sentBrand, registrations);

      await withTransaction(
        client,
        async (session) => {
          const now = await own(accountId, session);
          if (now.status === 'submitted') return;
          if (now.version !== version) throw formChanged();
          // Certificates of states that the saved GSTINs do not have: nobody has to read those.
          await documents.drop(
            {
              applicationId,
              kind: 'gstCertificate',
              stateCode: { $nin: registrations.map(({ stateCode }) => stateCode) },
            },
            session,
          );
          const at = clock.now();
          await applications.updateOne(
            { _id: now._id },
            {
              $set: {
                status: 'submitted',
                sentAt: at,
                firstSentAt: now.firstSentAt ?? at,
                brandKey: brandNameKey(sentBrand.name),
                touchedAt: at,
                agreement: { version: agreed.version, at: new Date(agreed.at) },
              },
              // The appeal was of the answer before this.
              $unset: { appeal: 1 },
              $inc: { version: 1 },
            },
            { session },
          );
          await tell(session, ask, now, 'submitted');
          await appendAudit(outbox, db, session, sent, {
            ask,
            target: applicationTarget(applicationId),
            before: { status: now.status },
            after: { status: 'submitted', agreementVersion: agreed.version },
          });
        },
        { clock },
      );
      await finishDrops(applicationId, ask.requestId);
      return viewNow(ask);
    },

    async takeBack(ask: Ask) {
      await withTransaction(
        client,
        async (session) => {
          const record = await own(ask.actor.accountId, session);
          if (record.status === 'approved') throw applicationApproved();
          if (record.status !== 'submitted') return;
          await applications.updateOne(
            { _id: record._id },
            {
              $set: { status: 'draft', sentAt: null, agreement: null, touchedAt: clock.now() },
              $inc: { version: 1 },
            },
            { session },
          );
          await tell(session, ask, record, 'draft');
          await appendAudit(outbox, db, session, takenBack, {
            ask,
            target: applicationTarget(record._id.toHexString()),
            before: { status: 'submitted' },
            after: { status: 'draft' },
          });
        },
        { clock },
      );
      return viewNow(ask);
    },

    async appeal(ask: Ask, { version, text }: { version: number; text: string }) {
      await withTransaction(
        client,
        async (session) => {
          const record = await own(ask.actor.accountId, session);
          // Sent already (its answer was lost, or in another tab): there is one, as it is.
          if (record.appeal?.state === 'sent') return;
          if (!appealable(record)) throw appealClosed();
          if (record.version !== version) throw formChanged();
          const at = clock.now();
          await applications.updateOne(
            { _id: record._id },
            {
              $set: {
                appeal: { state: 'sent', text, sentAt: at, at: null, by: null, note: null },
                touchedAt: at,
              },
              $inc: { version: 1 },
            },
            { session },
          );
          await appendAudit(outbox, db, session, appealed, {
            ask,
            target: applicationTarget(record._id.toHexString()),
            before: {},
            after: { appeal: 'sent' },
          });
        },
        { clock },
      );
      return viewNow(ask);
    },

    async takeAppealBack(ask: Ask) {
      await withTransaction(
        client,
        async (session) => {
          const record = await own(ask.actor.accountId, session);
          if (record.appeal?.state === 'takenBack') return;
          if (record.appeal?.state !== 'sent') throw appealNotSent();
          const at = clock.now();
          await applications.updateOne(
            { _id: record._id },
            {
              $set: { 'appeal.state': 'takenBack', 'appeal.at': at, touchedAt: at },
              $inc: { version: 1 },
            },
            { session },
          );
          await appendAudit(outbox, db, session, appealTakenBack, {
            ask,
            target: applicationTarget(record._id.toHexString()),
            before: { appeal: 'sent' },
            after: { appeal: 'takenBack' },
          });
        },
        { clock },
      );
      return viewNow(ask);
    },
  });
}
