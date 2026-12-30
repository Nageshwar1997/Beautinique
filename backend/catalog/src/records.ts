import { defineCollection, type CollectionSpec } from '@beautinique/backend-mongo';
import {
  BRAND_RELATIONS,
  SELLER_APPLICATION_STATUSES,
  SELLER_DOCUMENT_KINDS,
  SELLER_DOCUMENT_TYPES,
  SELLER_FORM_SECTIONS,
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
} from '@beautinique/shared-contracts';
import type { ObjectId } from 'mongodb';

export const APPLICATIONS = 'applications';
export const SELLER_DOCUMENTS = 'seller_documents';
export const SELLERS = 'sellers';
export const BRANDS = 'brands';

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
  /** The staff account that answered: never shown to the seller (D-552 rule 11). */
  by: string;
  problems: SellerProblem[];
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
  decision: ApplicationDecision | null;
  createdAt: Date;
  /** The last change by its seller: reading it is none. */
  touchedAt: Date;
  /** What was typed is gone, as nobody touched it in time; null once it is touched again. */
  erasedAt: Date | null;
} & { [S in SellerFormSection]: SavedSection<SectionValues[S]> };

/** `signed`: its upload is out; `attached`: on the application; `dropped`: its file is to go. */
export const DOCUMENT_STATES = ['signed', 'attached', 'dropped'] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export interface DocumentRecord {
  /** Media's asset id: the only thing kept of a file (SR-062). */
  _id: string;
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
      decision: orNull('object'),
      createdAt: { bsonType: 'date' },
      touchedAt: { bsonType: 'date' },
      erasedAt: orNull('date'),
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 }, unique: true },
    // The daily job's untouched ones, by status.
    { name: 'status_touchedAt', key: { status: 1, touchedAt: 1 } },
  ],
  expiry: {
    job: 'The daily job deletes a draft that nobody touched for `catalog.application.draftDays`; one that was answered keeps only the answer (D-193, D-552 rule 8).',
  },
  accountDelete: {
    // An approved one is the seller's record, which closes by its own steps (D-193 rule 2).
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
    },
  },
  indexes: [
    { name: 'applicationId_state', key: { applicationId: 1, state: 1 } },
    // The daily job's: the ones to go, and the uploads that never came.
    { name: 'state_changedAt', key: { state: 1, changedAt: 1 } },
  ],
  expiry: {
    job: 'The daily job tells media to delete the files that were dropped, and then forgets them (D-552 rule 8).',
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
    },
  },
  indexes: [
    { name: 'accountId', key: { accountId: 1 }, unique: true },
    // A GSTIN is one seller's (D-552 rule 9).
    { name: 'gstin', key: { 'gstins.gstin': 1 }, unique: true },
  ],
  expiry: {
    never: 'A seller stays as long as the account, and for the years after it that the law asks.',
  },
  accountDelete: {
    none: 'A seller closes by its own steps first (D-193 rule 2): the tax records stay their years.',
  },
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
  expiry: { never: 'A brand stays: its listings and their orders name it.' },
  accountDelete: { none: 'The name of a brand, and an id: nothing about a person.' },
});
