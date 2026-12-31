import { defineCollection, type CollectionSpec } from '@beautinique/backend-mongo';
import {
  BRAND_RELATIONS,
  SELLER_APPLICATION_STATUSES,
  SELLER_DOCUMENT_KINDS,
  SELLER_DOCUMENT_TYPES,
  SELLER_FORM_SECTIONS,
  STORE_STATE_STATUSES,
  type BrandRelation,
  type SellerApplicationStatus,
  type SellerBrand,
  type SellerBusiness,
  type SellerContacts,
  type SellerDocument,
  type SellerDocumentKind,
  type SellerFormSection,
  type SellerGst,
  type SellerRejectReason,
  type StoreStateStatus,
} from '@beautinique/shared-contracts';
import type { ObjectId } from 'mongodb';

export const APPLICATIONS = 'applications';
export const SELLER_DOCUMENTS = 'seller_documents';
export const SELLERS = 'sellers';
export const BRANDS = 'brands';
export const STORE_STATES = 'store_states';
export const CLOSED_SELLERS = 'closed_sellers';

/** What each section of the form holds. */
export interface SectionValues {
  business: SellerBusiness;
  brand: SellerBrand;
  gst: SellerGst;
  contacts: SellerContacts;
}

/** One section: how many times it was saved, and what it holds. */
export interface SavedSection<T> {
  version: number;
  value: T | null;
}

export interface SellerProblem {
  section: SellerFormSection;
  reason: SellerRejectReason;
  note: string | null;
}

/** The last answer of Seller Ops: it stays when the rest is erased (D-193 rule 1). */
export interface ApplicationDecision {
  result: 'approved' | 'rejected';
  at: Date;
  /** The staff account that answered, and its human: never shown to the seller (D-552 rule 11). */
  by: string;
  byPerson: string;
  problems: SellerProblem[];
  /** The application's version with this answer: while it is still that, nothing was changed since. */
  version: number;
  /** The version that each section was answered with: one of another now was changed since. */
  sections: Record<SellerFormSection, number>;
}

/** An appeal of a rejection (D-553 rule 6): one for each, and it goes with the next answer. */
export const APPEAL_STATES = ['sent', 'takenBack', 'kept', 'approved'] as const;
export interface AppealRecord {
  state: (typeof APPEAL_STATES)[number];
  /** Why the answer is wrong, in the seller's words. */
  text: string;
  sentAt: Date;
  /** When it was taken back or answered, by whom of the staff, and the note of one whose answer stays. */
  at: Date | null;
  by: string | null;
  note: string | null;
}

export type ApplicationRecord = {
  _id: ObjectId;
  /** One application an account. */
  accountId: string;
  /** The human of the account, who does not answer it from another account either (SR-038). */
  personId: string;
  status: SellerApplicationStatus;
  /** Counts every change: what is sent, and what is approved, is what was read. */
  version: number;
  /** The sections that the last rejection named and nobody has changed since. */
  toFix: SellerFormSection[];
  /** The version of the seller agreement it was sent with. */
  agreement: { version: string; at: Date } | null;
  sentAt: Date | null;
  /**
   * When it was first sent, once it was: its person then answers no seller (D-553 rule 11), whatever
   * becomes of it.
   */
  firstSentAt?: Date;
  /** `brandNameKey` of the brand it was sent with: another application of the brand is found by it. */
  brandKey?: string;
  decision: ApplicationDecision | null;
  /** The appeal of the rejection it has, once there was one. */
  appeal?: AppealRecord;
  createdAt: Date;
  /** The last change by its seller: reading it is none. */
  touchedAt: Date;
  /** What was typed is gone, as nobody touched it in time; null once it is touched again. */
  erasedAt: Date | null;
} & { [S in SellerFormSection]: SavedSection<SectionValues[S]> };

/**
 * `signed`: its upload is out; `attached`: on the application; `dropped`: its file is to go; `kept`:
 * of a closed store, its file goes at its `deleteAt`. The last two are told to media and forgotten.
 */
export const DOCUMENT_STATES = ['signed', 'attached', 'dropped', 'kept'] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export interface DocumentRecord {
  /** Media's asset id: the only thing kept of a file (SR-062). */
  _id: string;
  /** What it is on: an application, or one more state of a store (`StoreStateRecord`). */
  applicationId: string;
  accountId: string;
  kind: SellerDocumentKind;
  /** The state of a certificate of GST; null for the others. */
  stateCode: number | null;
  type: SellerDocument['type'];
  bytes: number;
  state: DocumentState;
  addedAt: Date | null;
  /** When its state last changed. */
  changedAt: Date;
  /** Of a `kept` one only: the end of its years (D-227). */
  deleteAt?: Date;
}

/** An approved seller (D-075, D-552 rule 4), as Seller Ops read and approved it. */
export interface SellerRecord {
  _id: ObjectId;
  accountId: string;
  applicationId: string;
  status: 'active';
  version: number;
  business: SellerBusiness;
  contacts: SellerContacts;
  gstins: SellerGst['registrations'];
  agreement: { version: string; at: Date };
  approvedAt: Date;
  /** The states with a warehouse that its seller knows of: a new one is news once (D-553 rule 10). */
  statesTold: number[];
}

/** The GSTIN of one more state of an approved seller, on its way to the store (D-553 rule 10). */
export interface StoreStateRecord {
  _id: ObjectId;
  sellerId: string;
  accountId: string;
  stateCode: number;
  status: StoreStateStatus;
  /** Counts every change: what is sent, and what is answered, is what was read. */
  version: number;
  gstin: string | null;
  sentAt: Date | null;
  /** The last answer; its reason and note are of a rejection. */
  decision: {
    result: 'approved' | 'rejected';
    at: Date;
    by: string;
    reason: SellerRejectReason | null;
    note: string | null;
  } | null;
  createdAt: Date;
  touchedAt: Date;
}

/**
 * All that stays of a closed store (D-554 rule 13): the name of the business, its GSTINs with their
 * states, and which files media still has of it, until each one's day. Nobody's name, address,
 * email or phone, and no id of an account.
 */
export interface ClosedSellerRecord {
  /** The seller's own id: what was sold names it. */
  _id: ObjectId;
  name: string;
  gstins: SellerGst['registrations'];
  approvedAt: Date;
  closedAt: Date;
  files: {
    assetId: string;
    /** What media has it on. */
    recordId: string;
    kind: SellerDocumentKind;
    stateCode: number | null;
    deleteAt: Date;
  }[];
}

/** A brand on the store, with its one seller. */
export interface BrandRecord {
  _id: ObjectId;
  name: string;
  /** `brandNameKey` of its name. */
  nameKey: string;
  sellerId: string;
  relation: BrandRelation;
  createdAt: Date;
}

const id = { bsonType: 'string', pattern: '^[a-f0-9]{24}$' } as const;
const count = { bsonType: 'int', minimum: 0 } as const;
const orNull = (...types: string[]) => ({ bsonType: [...types, 'null'] });
const section = {
  bsonType: 'object',
  required: ['version', 'value'],
  properties: { version: count, value: orNull('object') },
} as const;

export const applicationsCollection: CollectionSpec = defineCollection({
  name: APPLICATIONS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: [
      'accountId',
      'personId',
      'status',
      'version',
      ...SELLER_FORM_SECTIONS,
      'toFix',
      'agreement',
      'sentAt',
      'decision',
      'createdAt',
      'touchedAt',
      'erasedAt',
    ],
    properties: {
      accountId: id,
      personId: { bsonType: 'string' },
      status: { enum: [...SELLER_APPLICATION_STATUSES] },
      version: count,
      ...Object.fromEntries(SELLER_FORM_SECTIONS.map((name) => [name, section])),
      toFix: { bsonType: 'array', items: { enum: [...SELLER_FORM_SECTIONS] }, uniqueItems: true },
      agreement: orNull('object'),
      sentAt: orNull('date'),
      firstSentAt: { bsonType: 'date' },
      brandKey: { bsonType: 'string' },
      decision: orNull('object'),
      appeal: {
        bsonType: 'object',
        required: ['state', 'text', 'sentAt'],
        properties: { state: { enum: [...APPEAL_STATES] }, sentAt: { bsonType: 'date' } },
      },
      createdAt: { bsonType: 'date' },
      touchedAt: { bsonType: 'date' },
      erasedAt: orNull('date'),
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 }, unique: true },
    // The daily job's untouched ones, by status.
    { name: 'status_touchedAt', key: { status: 1, touchedAt: 1 } },
    // The lists of Seller Ops (D-553 rule 5): those that wait, those answered, and the appeals.
    { name: 'status_sentAt', key: { status: 1, sentAt: 1, _id: 1 } },
    { name: 'status_decision', key: { status: 1, 'decision.at': -1, _id: -1 } },
    {
      name: 'appeal',
      key: { 'appeal.state': 1, 'appeal.sentAt': 1, _id: 1 },
      partialFilterExpression: { 'appeal.state': { $exists: true } },
    },
    // Another application of the same brand or GSTIN, and the applications of a person.
    {
      name: 'brandKey',
      key: { brandKey: 1 },
      partialFilterExpression: { brandKey: { $exists: true } },
    },
    { name: 'gstin', key: { 'gst.value.registrations.gstin': 1 } },
    { name: 'personId', key: { personId: 1 } },
  ],
  expiry: {
    job: 'The daily job deletes a draft that nobody touched for `catalog.application.draftDays`; one that was answered keeps only the answer (D-193, D-552 rule 8).',
  },
  accountDelete: {
    // An approved one is the seller's record, which closes by its own steps (`closed.ts`).
    run: async ({ db, session, accountId }) => {
      const account = accountId.toHexString();
      const mine = await db
        .collection<ApplicationRecord>(APPLICATIONS)
        .findOneAndDelete({ accountId: account, status: { $ne: 'approved' } }, { session });
      if (mine === null) return;
      await db
        .collection<DocumentRecord>(SELLER_DOCUMENTS)
        .updateMany(
          { applicationId: mine._id.toHexString() },
          { $set: { state: 'dropped' } },
          { session },
        );
    },
  },
});

export const sellerDocumentsCollection: CollectionSpec = defineCollection({
  name: SELLER_DOCUMENTS,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: [
      '_id',
      'applicationId',
      'accountId',
      'kind',
      'stateCode',
      'type',
      'bytes',
      'state',
      'addedAt',
      'changedAt',
    ],
    properties: {
      _id: { bsonType: 'string' },
      applicationId: id,
      accountId: id,
      kind: { enum: [...SELLER_DOCUMENT_KINDS] },
      stateCode: orNull('int'),
      type: { enum: [...SELLER_DOCUMENT_TYPES] },
      bytes: count,
      state: { enum: [...DOCUMENT_STATES] },
      addedAt: orNull('date'),
      changedAt: { bsonType: 'date' },
      deleteAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'applicationId_state', key: { applicationId: 1, state: 1 } },
    // The daily job's: the ones to go, and the uploads that never came.
    { name: 'state_changedAt', key: { state: 1, changedAt: 1 } },
  ],
  expiry: {
    job: 'The daily job tells media when the files that were dropped, or that a closed store left, go, and then forgets them (D-552 rule 8, D-554 rule 13).',
  },
  accountDelete: { none: 'Dropped with its application, by that collection’s own delete.' },
});

export const sellersCollection: CollectionSpec = defineCollection({
  name: SELLERS,
  retention: 'book',
  schema: {
    bsonType: 'object',
    required: [
      'accountId',
      'applicationId',
      'status',
      'version',
      'business',
      'contacts',
      'gstins',
      'agreement',
      'approvedAt',
    ],
    properties: {
      accountId: id,
      applicationId: id,
      status: { enum: ['active'] },
      version: count,
      business: { bsonType: 'object' },
      contacts: { bsonType: 'object' },
      gstins: {
        bsonType: 'array',
        minItems: 1,
        items: {
          bsonType: 'object',
          required: ['stateCode', 'gstin'],
          properties: { stateCode: { bsonType: 'int' }, gstin: { bsonType: 'string' } },
        },
      },
      agreement: { bsonType: 'object' },
      approvedAt: { bsonType: 'date' },
      statesTold: { bsonType: 'array', items: { bsonType: 'int' }, uniqueItems: true },
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 }, unique: true },
    // A GSTIN is one seller's (D-552 rule 9).
    { name: 'gstin', key: { 'gstins.gstin': 1 }, unique: true },
  ],
  expiry: {
    never:
      'A seller stays as long as the account; what the law asks after it is in `closed_sellers`.',
  },
  accountDelete: {
    none: 'A store closes by its own steps (`closed.ts`): the tax records stay their years.',
  },
});

export const storeStatesCollection: CollectionSpec = defineCollection({
  name: STORE_STATES,
  retention: 'account',
  schema: {
    bsonType: 'object',
    required: [
      'sellerId',
      'accountId',
      'stateCode',
      'status',
      'version',
      'gstin',
      'sentAt',
      'decision',
      'createdAt',
      'touchedAt',
    ],
    properties: {
      sellerId: id,
      accountId: id,
      stateCode: { bsonType: 'int' },
      status: { enum: [...STORE_STATE_STATUSES] },
      version: count,
      gstin: orNull('string'),
      sentAt: orNull('date'),
      decision: orNull('object'),
      createdAt: { bsonType: 'date' },
      touchedAt: { bsonType: 'date' },
    },
  },
  indexes: [
    { name: 'sellerId_stateCode', key: { sellerId: 1, stateCode: 1 }, unique: true },
    // The list of Seller Ops, the oldest first.
    { name: 'status_sentAt', key: { status: 1, sentAt: 1, _id: 1 } },
    // The daily job's: the ones that nobody came back to.
    { name: 'status_touchedAt', key: { status: 1, touchedAt: 1 } },
  ],
  expiry: {
    job: 'The daily job deletes one that is not with Seller Ops and that nobody touched for `catalog.application.draftDays`, with its file; an approved one stays with the store.',
  },
  accountDelete: {
    none: 'Of an approved seller, whose store closes by its own steps (`closed.ts`).',
  },
});

const text = { bsonType: 'string' } as const;

export const closedSellersCollection: CollectionSpec = defineCollection({
  name: CLOSED_SELLERS,
  retention: 'book',
  schema: {
    bsonType: 'object',
    // Nothing more: no address, no contact and no account can come in by mistake.
    additionalProperties: false,
    required: ['_id', 'name', 'gstins', 'approvedAt', 'closedAt', 'files'],
    properties: {
      _id: { bsonType: 'objectId' },
      name: text,
      gstins: {
        bsonType: 'array',
        minItems: 1,
        items: {
          bsonType: 'object',
          additionalProperties: false,
          required: ['stateCode', 'gstin'],
          properties: { stateCode: { bsonType: 'int' }, gstin: text },
        },
      },
      approvedAt: { bsonType: 'date' },
      closedAt: { bsonType: 'date' },
      files: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          additionalProperties: false,
          required: ['assetId', 'recordId', 'kind', 'stateCode', 'deleteAt'],
          properties: {
            assetId: text,
            recordId: id,
            kind: { enum: [...SELLER_DOCUMENT_KINDS] },
            stateCode: orNull('int'),
            deleteAt: { bsonType: 'date' },
          },
        },
      },
    },
  },
  indexes: [],
  expiry: { never: 'What a closed store sold, and its taxes, name it for the years the law asks.' },
  accountDelete: { none: 'Only the business and its GSTINs, for the tax records (D-554 rule 13).' },
});

export const brandsCollection: CollectionSpec = defineCollection({
  name: BRANDS,
  retention: 'ref',
  schema: {
    bsonType: 'object',
    required: ['name', 'nameKey', 'sellerId', 'relation', 'createdAt'],
    properties: {
      name: { bsonType: 'string' },
      nameKey: { bsonType: 'string', minLength: 1 },
      sellerId: id,
      relation: { enum: [...BRAND_RELATIONS] },
      createdAt: { bsonType: 'date' },
    },
  },
  indexes: [
    // One seller a brand on the whole store (D-032, D-075, AC-CATALOG-1): of two approvals at one
    // moment, the database lets one in.
    { name: 'nameKey', key: { nameKey: 1 }, unique: true },
    { name: 'sellerId', key: { sellerId: 1 } },
  ],
  expiry: { never: 'A brand stays as long as its store: its listings and their orders name it.' },
  accountDelete: {
    none: 'Free again when its store closes, by that one’s own steps (`closed.ts`).',
  },
});
