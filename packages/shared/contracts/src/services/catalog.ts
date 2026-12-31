// The catalog's side of the contracts (docs/tasks/11-catalog/TASK.md §3.1 and §3.8, D-552, D-553): a
// seller's application with its five sections and its documents, the staff's lists and answers, an
// appeal, the GSTIN of one more state of an approved seller, and the news of each. Listings, prices
// and search join with their own work.
import {
  array,
  boolean,
  discriminatedUnion,
  enum as enumOf,
  int,
  iso,
  literal,
  record,
  strictObject,
  string,
  type output,
  type ZodType,
} from 'zod';

import { defineErrors } from '../error-codes.ts';
import { defineEvent } from '../event.ts';
import { defineRoute } from '../route.ts';
import { LGD_CODE } from './areas.ts';
import { catalogPermissions } from './catalog-access.ts';
import { LINK_LIKE, PERSON_NAME } from './identity.ts';
import { defineMediaPurpose, type MediaFileType } from './media.ts';

const OBJECT_ID = /^[a-f0-9]{24}$/;
const {
  applicationManage,
  sellerRead,
  documentOpen,
  sellerDecide,
  appealAnswer,
  storeRead,
  storeStateAdd,
  storeContactsChange,
} = catalogPermissions;

/** The life of an application (D-552 rule 3): `rejected` may be put right and sent again. */
export const SELLER_APPLICATION_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export type SellerApplicationStatus = (typeof SELLER_APPLICATION_STATUSES)[number];

/** The parts of an application, in the order of the checklist (D-552 rule 3). */
export const SELLER_SECTIONS = ['business', 'brand', 'gst', 'contacts', 'agreement'] as const;
export type SellerSection = (typeof SELLER_SECTIONS)[number];
/** Those with a form: the agreement is agreed to, not filled in. */
export const SELLER_FORM_SECTIONS = ['business', 'brand', 'gst', 'contacts'] as const;
export type SellerFormSection = (typeof SELLER_FORM_SECTIONS)[number];
/** What the checklist says of a section: "To do", "Done" or "Fix this". */
export const SELLER_SECTION_STATES = ['toDo', 'done', 'fix'] as const;
export type SellerSectionState = (typeof SELLER_SECTION_STATES)[number];

/** Who sells the brand (D-032): its owner, or the one distributor it has authorised. */
export const BRAND_RELATIONS = ['owner', 'distributor'] as const;
export type BrandRelation = (typeof BRAND_RELATIONS)[number];

/** The documents of an application (D-552 rule 8): never an Aadhaar, never a typed PAN. */
export const SELLER_DOCUMENT_KINDS = ['pan', 'gstCertificate', 'brandProof'] as const;
export type SellerDocumentKind = (typeof SELLER_DOCUMENT_KINDS)[number];
/** How many files of a kind: one PAN card, one certificate a state, one to three proofs of a brand. */
export const SELLER_DOCUMENT_MAX: Readonly<Record<SellerDocumentKind, number>> = Object.freeze({
  pan: 1,
  gstCertificate: 1,
  brandProof: 3,
});

/** The most states a seller gives a GSTIN for: every state and union territory of India. */
export const SELLER_GST_STATES_MAX = 40;
export const SELLER_NOTE_MAX = 300;
/** What a seller says of an answer that they think is wrong (D-553 rule 6). */
export const SELLER_APPEAL_MAX = 500;

/**
 * An appeal of the answer to an application (D-553 rule 6): `open` can be sent, `sent` waits for its
 * answer, `kept` was answered and the answer stays, and `closed` is past: taken back, the application
 * was changed, or its files went.
 */
export const SELLER_APPEAL_STATES = ['open', 'sent', 'kept', 'closed'] as const;
export type SellerAppealState = (typeof SELLER_APPEAL_STATES)[number];

/**
 * The GSTIN of one more state of an approved seller (D-553 rule 10): `toDo` has nothing sent,
 * `rejected` is put right and sent again, `approved` is on the store.
 */
export const STORE_STATE_STATUSES = ['toDo', 'submitted', 'rejected', 'approved'] as const;
export type StoreStateStatus = (typeof STORE_STATE_STATUSES)[number];

/** The lists of Seller Ops (D-553 rule 5), in the order of their tabs. */
export const SELLER_QUEUES = ['toCheck', 'appeals', 'sentBack', 'approved'] as const;
export type SellerQueue = (typeof SELLER_QUEUES)[number];
export const SELLER_QUEUE_PAGE = 20;

/** What Seller Ops looks at first on a row (D-553 rule 5). */
export const SELLER_MARKS = [
  'sameBrand',
  'sameGstin',
  'brandHasDistributor',
  'relatedParty',
] as const;
export type SellerMark = (typeof SELLER_MARKS)[number];

/** Why a section is sent back (D-552 rule 11): one of the section's own list, with a short note. */
export const SELLER_REJECT_REASONS = Object.freeze({
  business: [
    'nameMismatch',
    'documentUnreadable',
    'documentWrong',
    'addressIncomplete',
    'numberWrong',
    'other',
  ],
  brand: [
    'proofMissingRight',
    'proofExpired',
    'nameMismatch',
    'documentUnreadable',
    'brandTaken',
    'other',
  ],
  gst: ['numberMismatch', 'warehouseMissing', 'documentUnreadable', 'documentWrong', 'other'],
  contacts: ['notReachable', 'notTheBusiness', 'other'],
} as const satisfies Readonly<Record<SellerFormSection, readonly string[]>>);
export type SellerRejectReason =
  (typeof SELLER_REJECT_REASONS)[keyof typeof SELLER_REJECT_REASONS][number];

/** Each reason in the words the seller reads. */
export const SELLER_REJECT_REASON_WORDS: Readonly<Record<SellerRejectReason, string>> =
  Object.freeze({
    nameMismatch: 'The name on the document does not match.',
    documentUnreadable: 'The document cannot be read.',
    documentWrong: 'This is not the document that was asked for.',
    addressIncomplete: 'The address is not complete.',
    numberWrong: 'A registration number is not right.',
    proofMissingRight: 'The proof does not show your right to sell this brand.',
    proofExpired: 'The proof has run out.',
    brandTaken: 'This brand already has a seller.',
    numberMismatch: 'The GSTIN on the certificate does not match.',
    warehouseMissing: 'The certificate does not name our warehouse as a place of business.',
    notReachable: 'The contact does not answer.',
    notTheBusiness: 'The contact is not of this business.',
    other: 'See the note.',
  });

/** Catalog's own answers. */
export const catalogErrors = defineErrors('catalog', {
  /** The notice about the business's details is not agreed to yet, in its version of now. */
  NOTICE_REQUIRED: 409,
  /** The application is with Seller Ops: it is taken back before anything changes. */
  APPLICATION_SENT: 409,
  /** The seller is approved: these details change with a check of their own. */
  APPLICATION_APPROVED: 409,
  /** A section is still to do, or to put right. */
  APPLICATION_INCOMPLETE: 409,
  /** No warehouse is open in any state yet (D-552 rule 10). */
  NO_WAREHOUSE: 409,
  /** The brand has a seller (D-075, AC-CATALOG-1). */
  BRAND_TAKEN: 409,
  /** The brand's owner applies while a distributor sells it: the change of the seller comes first (D-552 rule 5). */
  BRAND_WITH_DISTRIBUTOR: 409,
  /** Another seller has this GSTIN. */
  GSTIN_TAKEN: 409,
  /** As many files of this kind as there may be. */
  DOCUMENTS_FULL: 409,
  /** The file was turned back: not the type it says, or another size (SR-061). */
  DOCUMENT_REFUSED: 422,
  /** The application is not with Seller Ops any more: taken back, or answered by someone else. */
  APPLICATION_NOT_SENT: 409,
  /** This answer cannot be appealed, or not any more (D-553 rule 6). */
  APPEAL_CLOSED: 409,
  /** The appeal is with the Lead: it is taken back before anything changes. */
  APPEAL_SENT: 409,
  /** The appeal does not wait for an answer any more: taken back, or answered by someone else. */
  APPEAL_NOT_SENT: 409,
  /** Another one took this state's GSTIN in, or it is on the store already. */
  STORE_STATE_CLOSED: 409,
  /** The state's GSTIN is with Seller Ops: it is taken back before anything changes. */
  STORE_STATE_SENT: 409,
  /** The state's GSTIN is not with Seller Ops any more: taken back, or answered by someone else. */
  STORE_STATE_NOT_SENT: 409,
});

/** Which GSTINs the forms take (D-552 rule 9): `dummy` ones only, or `real` ones. */
export const GSTIN_CHECKS = ['dummy', 'real'] as const;
export type GstinCheck = (typeof GSTIN_CHECKS)[number];

/**
 * The private files of an application, a purpose for each kind (D-552 rule 8): a certificate of GST
 * is a tax record and stays longer than the rest once a seller has left (D-227).
 */
export const catalogMediaPurposes = Object.freeze({
  pan: defineMediaPurpose({
    name: 'catalog.seller_pan',
    owner: 'catalog',
    visibility: 'private',
    types: ['pdf', 'jpeg', 'png', 'webp'],
    folder: 'seller-pan',
    dayLimit: 'common',
  }),
  gstCertificate: defineMediaPurpose({
    name: 'catalog.seller_gst_certificate',
    owner: 'catalog',
    visibility: 'private',
    types: ['pdf', 'jpeg', 'png', 'webp'],
    folder: 'seller-gst-certificates',
    dayLimit: 'common',
  }),
  brandProof: defineMediaPurpose({
    name: 'catalog.brand_proof',
    owner: 'catalog',
    visibility: 'private',
    types: ['pdf', 'jpeg', 'png', 'webp'],
    folder: 'brand-proofs',
    dayLimit: 'common',
  }),
} satisfies Record<SellerDocumentKind, ReturnType<typeof defineMediaPurpose>>);

/** The types a document may be, as media names them. */
export const SELLER_DOCUMENT_TYPES = [
  'pdf',
  'jpeg',
  'png',
  'webp',
] as const satisfies readonly MediaFileType[];
export type SellerDocumentType = (typeof SELLER_DOCUMENT_TYPES)[number];

const MB = 1024 * 1024;
/**
 * The largest file of each type (D-552 rule 8), so a form can say no before anything is sent. Media
 * has the last word with its own limits (SR-061); a test of media keeps the two the same.
 */
export const SELLER_DOCUMENT_MAX_BYTES: Readonly<Record<SellerDocumentType, number>> =
  Object.freeze({ pdf: 10 * MB, jpeg: 5 * MB, png: 5 * MB, webp: 5 * MB });

const time = (key: string) => iso.datetime(`${key} is an ISO date and time in UTC.`);
const objectId = (key: string) => string(`${key} is text.`).regex(OBJECT_ID, `${key} is an id.`);

/** One line of text as a person types it: no line breaks and no control characters, and no link. */
const line = (key: string, min: number, max: number) =>
  string(`${key} is text.`)
    .trim()
    .min(min, min === 1 ? `${key} is not empty.` : `${key} is ${String(min)} characters or more.`)
    .max(max, `${key} is ${String(max)} characters or less.`)
    .regex(PERSON_NAME.letters, `${key} is one line of plain text.`)
    .refine((text) => !LINK_LIKE.test(text), `${key} is not a link.`);

const contactEmail = (key: string) =>
  string(`${key} is text.`)
    .trim()
    .toLowerCase()
    .max(254, `${key} is 254 characters or less.`)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, `${key} is an email address.`);

/** A mobile, a landline with its code, or a toll-free number: shown to customers, never sent to. */
const contactPhone = (key: string) =>
  string(`${key} is text.`)
    .trim()
    .regex(/^\d{10,11}$/, `${key} is 10 or 11 digits.`);

const stateCode = int('stateCode is an LGD code, a whole number.')
  .min(1, 'stateCode is an LGD code of 1 or more.')
  .max(999_999, 'stateCode is an LGD code of at most 6 digits.');

/** A registration's number as its office writes it. The dummy ones start with DUMMY. */
const registrationNumber = (key: string) =>
  string(`${key} is text.`)
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9/-]{4,39}$/, `${key} is 5 to 40 letters, digits, / and -.`);

/** The business behind the seller (CL-060, D-238), as its papers have it. */
export const sellerBusinessSchema = strictObject(
  {
    name: line('name', 2, 120),
    addressLines: array(line('addressLines[]', 1, 120), 'addressLines is a list.')
      .min(1, 'addressLines has at least one line.')
      .max(3, 'addressLines has at most 3 lines.'),
    city: line('city', 2, 80),
    stateCode,
    pincode: string('pincode is text.')
      .trim()
      .regex(/^[1-9]\d{5}$/, 'pincode is six digits, the first not 0.'),
    /** Its own website, if it has one (CL-060). */
    website: string('website is text.')
      .trim()
      .max(200, 'website is 200 characters or less.')
      .regex(/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i, 'website starts with https://.')
      .nullable(),
    /** Its MSME (Udyam) number, if it has one (CL-060). */
    msmeNumber: registrationNumber('msmeNumber').nullable(),
    /** Plastic EPR (D-256, CL-118): the number, or the declaration that none is asked of it. */
    epr: discriminatedUnion(
      'kind',
      [
        strictObject(
          { kind: literal('registered'), number: registrationNumber('epr.number') },
          'epr is { kind, number }.',
        ),
        strictObject({ kind: literal('smallEnterprise') }, 'epr is { kind }.'),
      ],
      'epr is a number, or the declaration of a micro or small enterprise.',
    ),
    /** A related party of the platform (CL-015), and how much of it the platform's group owns (D-271). */
    relatedParty: boolean('relatedParty is true or false.'),
    platformEquityPercent: int('platformEquityPercent is a whole number.')
      .min(0, 'platformEquityPercent is 0 or more.')
      .max(100, 'platformEquityPercent is 100 or less.'),
  },
  'The business is its name, address, numbers and relation, and nothing else.',
);
export type SellerBusiness = output<typeof sellerBusinessSchema>;

/** What a brand's name is made of: `brandNameKey` says when two are the same one. */
export const BRAND_NAME_MAX = 60;

/** The brand of the application (D-552 rule 4): one, with who the seller is to it. */
export const sellerBrandSchema = strictObject(
  {
    name: line('name', 1, BRAND_NAME_MAX).regex(/[\p{L}\p{N}]/u, 'name has a letter or a number.'),
    relation: enumOf(BRAND_RELATIONS, 'relation is owner or distributor.'),
  },
  'The brand is { name, relation }.',
);
export type SellerBrand = output<typeof sellerBrandSchema>;

/** The registrations of GST, one a state (D-036, D-552 rules 9 and 10). */
export const sellerGstSchema = strictObject(
  {
    registrations: array(
      strictObject(
        {
          stateCode,
          gstin: string('gstin is text.')
            .trim()
            .toUpperCase()
            .regex(/^[0-9A-Z]{15}$/, 'gstin is 15 letters and digits.'),
        },
        'A registration is { stateCode, gstin }.',
      ),
      'registrations is a list.',
    )
      .min(1, 'registrations has at least one state.')
      .max(
        SELLER_GST_STATES_MAX,
        `registrations has at most ${String(SELLER_GST_STATES_MAX)} states.`,
      )
      .refine(
        (all) => new Set(all.map((one) => one.stateCode)).size === all.length,
        'registrations has each state once.',
      ),
  },
  'GST is { registrations }.',
);
export type SellerGst = output<typeof sellerGstSchema>;

/** Who the customers reach (D-238, CL-060): shown on the page of every product. */
export const sellerContactsSchema = strictObject(
  {
    customerCare: strictObject(
      { email: contactEmail('customerCare.email'), phone: contactPhone('customerCare.phone') },
      'customerCare is { email, phone }.',
    ),
    grievanceOfficer: strictObject(
      {
        name: line('grievanceOfficer.name', PERSON_NAME.min, PERSON_NAME.max),
        email: contactEmail('grievanceOfficer.email'),
        phone: contactPhone('grievanceOfficer.phone'),
      },
      'grievanceOfficer is { name, email, phone }.',
    ),
  },
  'The contacts are { customerCare, grievanceOfficer }.',
);
export type SellerContacts = output<typeof sellerContactsSchema>;

const version = (key: string) =>
  int(`${key} is a whole number.`).min(0, `${key} is 0 or more.`).max(1_000_000_000);

const saved = <S extends ZodType>(schema: S) =>
  strictObject({
    /** Counts its saves: a save names the one its form was opened with (0 before the first). */
    version: version('version'),
    value: schema.nullable(),
  });

export const sellerDocumentSchema = strictObject({
  id: string(),
  kind: enumOf(SELLER_DOCUMENT_KINDS),
  /** The state of a certificate of GST; null for the others. */
  stateCode: stateCode.nullable(),
  type: enumOf(SELLER_DOCUMENT_TYPES),
  bytes: int().min(0),
  addedAt: time('addedAt'),
});
export type SellerDocument = output<typeof sellerDocumentSchema>;

const problem = strictObject({
  section: enumOf(SELLER_FORM_SECTIONS),
  reason: string(),
  note: string().nullable(),
});

/** An appeal as its seller sees it: never who answered it. */
export const sellerAppealSchema = strictObject({
  state: enumOf(SELLER_APPEAL_STATES),
  text: string().nullable(),
  sentAt: time('sentAt').nullable(),
  /** The Lead's note, once the answer stays. */
  note: string().nullable(),
});
export type SellerAppeal = output<typeof sellerAppealSchema>;

/** An application as its seller sees it: never who answered it, only "Seller Ops". */
export const sellerApplicationSchema = strictObject({
  id: objectId('id'),
  status: enumOf(SELLER_APPLICATION_STATUSES),
  /** Counts every change of it: the one that is sent is the one that was read. */
  version: version('version'),
  /** What the checklist says of each section. */
  sections: record(enumOf(SELLER_SECTIONS), enumOf(SELLER_SECTION_STATES)),
  business: saved(sellerBusinessSchema),
  brand: saved(sellerBrandSchema),
  gst: saved(sellerGstSchema),
  contacts: saved(sellerContactsSchema),
  documents: array(sellerDocumentSchema),
  agreement: strictObject({
    /** The version there is now, and the one agreed to with its time; null before that. */
    current: string(),
    agreed: strictObject({ version: string(), at: time('at') }).nullable(),
  }),
  sentAt: time('sentAt').nullable(),
  /** The last answer while it stands: what to put right, when it was said, and its appeal. */
  rejection: strictObject({
    at: time('at'),
    problems: array(problem),
    appeal: sellerAppealSchema,
  }).nullable(),
  /** When an untouched draft goes, with its files; null while it stays. */
  deletedOn: time('deletedOn').nullable(),
  /** When the files of a rejected application go, unless it is sent again. */
  documentsDeletedOn: time('documentsDeletedOn').nullable(),
});
export type SellerApplication = output<typeof sellerApplicationSchema>;

/** The seller's page before and after an application is there. */
export const mySellerApplicationSchema = strictObject({
  /** The notice about the business's details: its version now, and whether it is agreed to. */
  notice: strictObject({ version: string(), agreed: boolean() }),
  application: sellerApplicationSchema.nullable(),
});

/** What the forms choose from: the states, those with an open warehouse, and which GSTINs count. */
export const sellerApplicationOptionsSchema = strictObject({
  states: array(
    strictObject({
      code: stateCode,
      name: string(),
      /** The first two digits of a GSTIN of the state. */
      gstCode: string().regex(/^\d{2}$/),
      /** It has an open warehouse: a GSTIN of the state is asked for (D-552 rule 10). */
      warehouse: boolean(),
    }),
  ),
  gstinCheck: enumOf(GSTIN_CHECKS),
});

/** Where a file goes: straight to the storage, never through a backend (SR-007). */
export const sellerDocumentUploadSchema = strictObject({
  documentId: string(),
  upload: strictObject({
    method: literal('PUT'),
    url: string(),
    headers: record(string(), string()),
  }),
  expiresAt: time('expiresAt'),
});

/** An answered application, for who answered it. */
export const sellerDecisionSchema = strictObject({
  applicationId: objectId('applicationId'),
  status: enumOf(SELLER_APPLICATION_STATUSES),
  version: version('version'),
  /** The seller that an approval made. */
  sellerId: objectId('sellerId').nullable(),
});

/** One application on a list of Seller Ops (D-553 rule 5). */
export const sellerQueueItemSchema = strictObject({
  applicationId: objectId('applicationId'),
  business: string(),
  brand: string(),
  relation: enumOf(BRAND_RELATIONS),
  /** When it was sent, or appealed, or answered: what its list is in the order of. */
  at: time('at'),
  /** Whole days since then, while it waits for an answer; null once it is answered. */
  days: int().min(0).nullable(),
  /** It waits longer than Master's setting says. */
  late: boolean(),
  marks: array(enumOf(SELLER_MARKS)),
});
export type SellerQueueItem = output<typeof sellerQueueItemSchema>;

/** A page of a list; `next` is the cursor of the page after it. */
export const sellerQueueSchema = strictObject({
  items: array(sellerQueueItemSchema),
  next: string().nullable(),
});
/** How many wait for an answer: the numbers on the tabs and in the menu. */
export const sellerQueueCountsSchema = strictObject({
  toCheck: int().min(0),
  appeals: int().min(0),
  states: int().min(0),
});

/**
 * Why the one who reads cannot answer (D-553 rules 3 and 11, D-554 rule 11): the appeal is of their own
 * rejection, or they have a seller themself, whose application was sent or approved, or work for one.
 */
export const SELLER_ANSWER_STOPS = ['ownRejection', 'relatedToSeller'] as const;
export type SellerAnswerStop = (typeof SELLER_ANSWER_STOPS)[number];

/** An application as Seller Ops and Master read it: what was sent, and never a document itself. */
export const sellerReviewSchema = strictObject({
  applicationId: objectId('applicationId'),
  status: enumOf(SELLER_APPLICATION_STATUSES),
  version: version('version'),
  sentAt: time('sentAt').nullable(),
  days: int().min(0).nullable(),
  late: boolean(),
  marks: array(enumOf(SELLER_MARKS)),
  /** The four sections; nothing of the person or their email, as the business is what is checked. */
  business: sellerBusinessSchema.nullable(),
  brand: sellerBrandSchema.nullable(),
  gst: sellerGstSchema.nullable(),
  contacts: sellerContactsSchema.nullable(),
  /** The names of the states that the forms name, by their code. */
  states: array(strictObject({ code: stateCode, name: string() })),
  documents: array(sellerDocumentSchema),
  agreement: strictObject({ version: string(), at: time('at') }).nullable(),
  /** The last answer, with the sections it named: "Seller Ops" and never a name. */
  decision: strictObject({
    result: enumOf(['approved', 'rejected']),
    at: time('at'),
    problems: array(problem),
  }).nullable(),
  /** The appeal of a rejection, while there is one. */
  appeal: strictObject({
    text: string(),
    sentAt: time('sentAt'),
    note: string().nullable(),
  }).nullable(),
  /** Whether it waits for an answer now, and what of. */
  waitsFor: enumOf(['answer', 'appeal']).nullable(),
  /** Why this reader cannot give that answer; null when they can, by their role. */
  stop: enumOf(SELLER_ANSWER_STOPS).nullable(),
});
export type SellerReview = output<typeof sellerReviewSchema>;

const stateRejection = strictObject({
  at: time('at'),
  reason: string(),
  note: string().nullable(),
});

/** One state of an approved seller's store, or one it can add (D-553 rule 10). */
export const storeStateSchema = strictObject({
  stateCode,
  name: string(),
  /** The first two digits of a GSTIN of the state. */
  gstCode: string().regex(/^\d{2}$/),
  status: enumOf(STORE_STATE_STATUSES),
  /** Counts every change of it: what is sent is what was read; 0 before the first. */
  version: version('version'),
  gstin: string().nullable(),
  /** The certificate; one sent with the application stays there. */
  document: sellerDocumentSchema.nullable(),
  /** Why it was sent back, while that stands. */
  rejection: stateRejection.nullable(),
});
export type StoreState = output<typeof storeStateSchema>;

/** An approved seller's own record, for its own people (D-553 rule 7). */
export const sellerStoreSchema = strictObject({
  sellerId: objectId('sellerId'),
  business: string(),
  brands: array(strictObject({ name: string(), relation: enumOf(BRAND_RELATIONS) })),
  approvedAt: time('approvedAt'),
  /** The states that are on the store, and those with an open warehouse that can be added. */
  states: array(storeStateSchema),
  gstinCheck: enumOf(GSTIN_CHECKS),
});
export type SellerStore = output<typeof sellerStoreSchema>;

/** Who customers reach at an approved store (D-554 rule 1), as its owner reads and changes it. */
export const storeContactsSchema = strictObject({
  /** Counts the changes of the store's record: a save names the one its form was opened with. */
  version: version('version'),
  value: sellerContactsSchema,
});
export type StoreContacts = output<typeof storeContactsSchema>;

/** One state's GSTIN that waits for Seller Ops, or that was answered. */
export const storeStateReviewSchema = strictObject({
  requestId: objectId('requestId'),
  sellerId: objectId('sellerId'),
  business: string(),
  brands: array(string()),
  relatedParty: boolean(),
  platformEquityPercent: int().min(0),
  stateCode,
  stateName: string(),
  gstin: string(),
  document: sellerDocumentSchema.nullable(),
  sentAt: time('sentAt'),
  days: int().min(0),
  late: boolean(),
  version: version('version'),
  stop: enumOf(SELLER_ANSWER_STOPS).nullable(),
});
export type StoreStateReview = output<typeof storeStateReviewSchema>;
export const storeStateReviewsSchema = strictObject({
  items: array(storeStateReviewSchema),
  next: string().nullable(),
});

/** The answer to a state's GSTIN, for who gave it. */
export const storeStateDecisionSchema = strictObject({
  requestId: objectId('requestId'),
  status: enumOf(STORE_STATE_STATUSES),
  version: version('version'),
});

/**
 * A seller's status changed (docs/tasks/11-catalog/TASK.md §3.1 rule 4): identity gives an approved
 * one its role from it, and notify tells the person (D-553 rules 7 and 8). One aggregate an
 * application, its version counting up.
 */
export const sellerStatusChangedEvent = defineEvent({
  type: 'catalog.seller.statusChanged',
  version: 1,
  description:
    'An application of a seller was sent, taken back, approved or sent back to be put right.',
  data: {
    applicationId: objectId('applicationId'),
    accountId: objectId('accountId'),
    status: enumOf(SELLER_APPLICATION_STATUSES, 'status is a status of an application.'),
    /** The seller, once there is one. */
    sellerId: objectId('sellerId').nullable(),
    /** The sections to put right, of one that was sent back. */
    sections: array(enumOf(SELLER_FORM_SECTIONS), 'sections is a list.'),
    /** The answer was to an appeal of an answer before it. */
    byAppeal: boolean('byAppeal is true or false.'),
  },
});

/** An appeal was answered and the answer stays (D-553 rule 6): notify tells the person. */
export const sellerAppealKeptEvent = defineEvent({
  type: 'catalog.appeal.kept',
  version: 1,
  description: 'An appeal of a seller was answered, and the answer to the application stays.',
  data: { applicationId: objectId('applicationId'), accountId: objectId('accountId') },
});

/** The GSTIN of one more state was answered (D-553 rule 10): notify tells the person. */
export const storeStateAnsweredEvent = defineEvent({
  type: 'catalog.storeState.answered',
  version: 1,
  description: 'The GSTIN of one more state of an approved seller was approved or sent back.',
  data: {
    sellerId: objectId('sellerId'),
    accountId: objectId('accountId'),
    stateName: string('stateName is text.').min(1).max(80),
    approved: boolean('approved is true or false.'),
  },
});

/** A warehouse opened in a state that an approved seller has not (D-553 rule 10): one news in the app. */
export const storeStateOpenedEvent = defineEvent({
  type: 'catalog.storeState.opened',
  version: 1,
  description: 'A state with a new warehouse can be added to the store of an approved seller.',
  data: {
    sellerId: objectId('sellerId'),
    accountId: objectId('accountId'),
    stateName: string('stateName is text.').min(1).max(80),
  },
});

const documentId = string('documentId is text.').regex(
  /^[A-Za-z0-9_-]{22}$/,
  'documentId is a document’s id.',
);
const documentOf = {
  kind: enumOf(SELLER_DOCUMENT_KINDS, 'kind is pan, gstCertificate or brandProof.'),
  /** Of a certificate of GST: the state it is for. */
  stateCode: stateCode.nullable(),
};
const formVersion = { version: version('version') };
const applicationParams = { applicationId: objectId('applicationId') };
const stateParams = {
  stateCode: string('stateCode is text.').regex(LGD_CODE, 'stateCode is an LGD code.'),
};
const requestParams = { requestId: objectId('requestId') };
const pageCursor = {
  cursor: string('cursor is text.')
    .regex(/^\d{1,15}\.[a-f0-9]{24}$/, 'cursor is the next of the page before.')
    .optional(),
};
const gstinField = string('gstin is text.')
  .trim()
  .toUpperCase()
  .regex(/^[0-9A-Z]{15}$/, 'gstin is 15 letters and digits.');
const documentLink = strictObject({ url: string(), expiresAt: time('expiresAt') });

const noteField = string('note is text.')
  .trim()
  .min(1, 'note is not empty.')
  .max(SELLER_NOTE_MAX, `note is ${String(SELLER_NOTE_MAX)} characters or less.`)
  .regex(PERSON_NAME.letters, 'note is one line of plain text.');

const formErrors = {
  CATALOG_APPLICATION_SENT: catalogErrors.CATALOG_APPLICATION_SENT,
  CATALOG_APPLICATION_APPROVED: catalogErrors.CATALOG_APPLICATION_APPROVED,
  CATALOG_APPEAL_SENT: catalogErrors.CATALOG_APPEAL_SENT,
};
const uploadErrors = {
  ...formErrors,
  CATALOG_DOCUMENTS_FULL: catalogErrors.CATALOG_DOCUMENTS_FULL,
  MEDIA_TYPE_NOT_ALLOWED: 422,
  MEDIA_TOO_LARGE: 413,
  MEDIA_DAY_LIMIT: 429,
  MEDIA_UPLOADS_PAUSED: 503,
} as const;

export const catalogRoutes = Object.freeze({
  application: defineRoute({
    id: 'catalog.application.mine',
    method: 'GET',
    path: '/api/v1/catalog/application',
    summary: "The asker's own application to sell, with its checklist; none before it is started.",
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'read',
    response: mySellerApplicationSchema,
  }),
  applicationOptions: defineRoute({
    id: 'catalog.application.options',
    method: 'GET',
    path: '/api/v1/catalog/application/options',
    summary: 'What the forms choose from: the states, and those with an open warehouse.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'read',
    response: sellerApplicationOptionsSchema,
  }),
  applicationStart: defineRoute({
    id: 'catalog.application.start',
    method: 'POST',
    path: '/api/v1/catalog/application',
    summary:
      'Starts an application, once the notice about the business’s details is agreed to; one that is there is left as it is.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    response: sellerApplicationSchema,
    errors: { CATALOG_NOTICE_REQUIRED: catalogErrors.CATALOG_NOTICE_REQUIRED },
  }),
  applicationBusiness: defineRoute({
    id: 'catalog.application.business',
    method: 'PUT',
    path: '/api/v1/catalog/application/business',
    summary: 'Saves the business of an application, unless it was changed since its form opened.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: { ...formVersion, value: sellerBusinessSchema },
    response: sellerApplicationSchema,
    errors: formErrors,
  }),
  applicationBrand: defineRoute({
    id: 'catalog.application.brand',
    method: 'PUT',
    path: '/api/v1/catalog/application/brand',
    summary: 'Saves the brand of an application: one, and who the seller is to it.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: { ...formVersion, value: sellerBrandSchema },
    response: sellerApplicationSchema,
    errors: formErrors,
  }),
  applicationGst: defineRoute({
    id: 'catalog.application.gst',
    method: 'PUT',
    path: '/api/v1/catalog/application/gst',
    summary:
      'Saves the GSTINs of an application, one a state with an open warehouse; the certificate of a state that is left out goes.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: { ...formVersion, value: sellerGstSchema },
    response: sellerApplicationSchema,
    errors: formErrors,
  }),
  applicationContacts: defineRoute({
    id: 'catalog.application.contacts',
    method: 'PUT',
    path: '/api/v1/catalog/application/contacts',
    summary: 'Saves who customers reach: customer care and the grievance officer.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: { ...formVersion, value: sellerContactsSchema },
    response: sellerApplicationSchema,
    errors: formErrors,
  }),
  documentUpload: defineRoute({
    id: 'catalog.document.upload',
    method: 'POST',
    path: '/api/v1/catalog/application/documents',
    summary: 'A signed upload for one document, straight to the private storage.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'upload',
    body: {
      ...documentOf,
      type: enumOf(SELLER_DOCUMENT_TYPES, 'type is pdf, jpeg, png or webp.'),
      bytes: int('bytes is a whole number.').min(1, 'bytes is 1 or more.'),
    },
    response: sellerDocumentUploadSchema,
    status: 201,
    errors: uploadErrors,
  }),
  documentAdd: defineRoute({
    id: 'catalog.document.add',
    method: 'PUT',
    path: '/api/v1/catalog/application/documents/:documentId',
    summary:
      'Checks an uploaded document and adds it, in place of the one before it; not `added` yet means that it is asked again in a moment.',
    apps: ['seller'],
    permission: applicationManage,
    // Not `upload`: that counts files a day (SR-008), and one file may be asked about many times.
    rateLimit: 'write',
    params: { documentId },
    response: strictObject({ added: boolean(), application: sellerApplicationSchema }),
    errors: {
      ...formErrors,
      CATALOG_DOCUMENTS_FULL: catalogErrors.CATALOG_DOCUMENTS_FULL,
      CATALOG_DOCUMENT_REFUSED: catalogErrors.CATALOG_DOCUMENT_REFUSED,
      MEDIA_NOT_READY: 409,
      MEDIA_UPLOAD_EXPIRED: 409,
    },
  }),
  documentRemove: defineRoute({
    id: 'catalog.document.remove',
    method: 'DELETE',
    path: '/api/v1/catalog/application/documents/:documentId',
    summary: 'Takes a document off the application, and its file is deleted.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    params: { documentId },
    response: sellerApplicationSchema,
    errors: formErrors,
  }),
  documentLink: defineRoute({
    id: 'catalog.document.link',
    method: 'POST',
    path: '/api/v1/catalog/application/documents/:documentId/link',
    summary: 'A link to one of the asker’s own documents, good for 5 minutes (SR-062).',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'read',
    params: { documentId },
    response: documentLink,
  }),
  applicationSend: defineRoute({
    id: 'catalog.application.send',
    method: 'POST',
    path: '/api/v1/catalog/application/send',
    summary: 'Sends a whole application to Seller Ops, as it was read; nothing in it changes then.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: formVersion,
    response: sellerApplicationSchema,
    errors: {
      CATALOG_NOTICE_REQUIRED: catalogErrors.CATALOG_NOTICE_REQUIRED,
      CATALOG_APPLICATION_APPROVED: catalogErrors.CATALOG_APPLICATION_APPROVED,
      CATALOG_APPLICATION_INCOMPLETE: catalogErrors.CATALOG_APPLICATION_INCOMPLETE,
      CATALOG_NO_WAREHOUSE: catalogErrors.CATALOG_NO_WAREHOUSE,
      CATALOG_BRAND_TAKEN: catalogErrors.CATALOG_BRAND_TAKEN,
      CATALOG_GSTIN_TAKEN: catalogErrors.CATALOG_GSTIN_TAKEN,
      CATALOG_APPEAL_SENT: catalogErrors.CATALOG_APPEAL_SENT,
    },
  }),
  applicationTakeBack: defineRoute({
    id: 'catalog.application.take_back',
    method: 'POST',
    path: '/api/v1/catalog/application/take-back',
    summary: 'Takes a sent application back to a draft, as long as it is not answered.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    response: sellerApplicationSchema,
    errors: { CATALOG_APPLICATION_APPROVED: catalogErrors.CATALOG_APPLICATION_APPROVED },
  }),
  appealSend: defineRoute({
    id: 'catalog.appeal.send',
    method: 'POST',
    path: '/api/v1/catalog/application/appeal',
    summary:
      'Appeals the answer to an application, which goes as it was answered: once for each answer, while its files are there.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    body: {
      ...formVersion,
      text: string('text is text.')
        .trim()
        .min(10, 'text is 10 characters or more.')
        .max(SELLER_APPEAL_MAX, `text is ${String(SELLER_APPEAL_MAX)} characters or less.`)
        .refine((text) => !LINK_LIKE.test(text), 'text has no link.'),
    },
    response: sellerApplicationSchema,
    errors: { CATALOG_APPEAL_CLOSED: catalogErrors.CATALOG_APPEAL_CLOSED },
  }),
  appealTakeBack: defineRoute({
    id: 'catalog.appeal.take_back',
    method: 'POST',
    path: '/api/v1/catalog/application/appeal/take-back',
    summary: 'Takes an appeal back, as long as it is not answered: the form opens again.',
    apps: ['seller'],
    permission: applicationManage,
    rateLimit: 'write',
    response: sellerApplicationSchema,
    errors: { CATALOG_APPEAL_NOT_SENT: catalogErrors.CATALOG_APPEAL_NOT_SENT },
  }),
  store: defineRoute({
    id: 'catalog.store.mine',
    method: 'GET',
    path: '/api/v1/catalog/store',
    summary: "The asker's own approved seller: its brands, its states, and those it can add.",
    apps: ['seller'],
    permission: storeRead,
    rateLimit: 'read',
    response: sellerStoreSchema,
  }),
  storeContacts: defineRoute({
    id: 'catalog.store_contacts.mine',
    method: 'GET',
    path: '/api/v1/catalog/store/contacts',
    summary: "Who customers reach at the asker's own approved store.",
    apps: ['seller'],
    permission: storeContactsChange,
    rateLimit: 'read',
    response: storeContactsSchema,
  }),
  storeContactsChange: defineRoute({
    id: 'catalog.store_contacts.change',
    method: 'PUT',
    path: '/api/v1/catalog/store/contacts',
    summary:
      'Changes who customers reach at an approved store, at once, unless it was changed since its form opened.',
    apps: ['seller'],
    permission: storeContactsChange,
    rateLimit: 'write',
    body: { ...formVersion, value: sellerContactsSchema },
    response: storeContactsSchema,
  }),
  storeStateUpload: defineRoute({
    id: 'catalog.store_state.upload',
    method: 'POST',
    path: '/api/v1/catalog/store/states/:stateCode/document',
    summary: 'A signed upload for the GST certificate of one more state.',
    apps: ['seller'],
    permission: storeStateAdd,
    rateLimit: 'upload',
    params: stateParams,
    body: {
      type: enumOf(SELLER_DOCUMENT_TYPES, 'type is pdf, jpeg, png or webp.'),
      bytes: int('bytes is a whole number.').min(1, 'bytes is 1 or more.'),
    },
    response: sellerDocumentUploadSchema,
    status: 201,
    errors: {
      CATALOG_STORE_STATE_CLOSED: catalogErrors.CATALOG_STORE_STATE_CLOSED,
      CATALOG_STORE_STATE_SENT: catalogErrors.CATALOG_STORE_STATE_SENT,
      MEDIA_TYPE_NOT_ALLOWED: 422,
      MEDIA_TOO_LARGE: 413,
      MEDIA_DAY_LIMIT: 429,
      MEDIA_UPLOADS_PAUSED: 503,
    },
  }),
  storeStateDocument: defineRoute({
    id: 'catalog.store_state.document',
    method: 'PUT',
    path: '/api/v1/catalog/store/states/:stateCode/document/:documentId',
    summary:
      'Checks an uploaded certificate and adds it to the state, in place of the one before it; not `added` yet means that it is asked again in a moment.',
    apps: ['seller'],
    permission: storeStateAdd,
    rateLimit: 'write',
    params: { ...stateParams, documentId },
    response: strictObject({ added: boolean(), state: storeStateSchema }),
    errors: {
      CATALOG_STORE_STATE_CLOSED: catalogErrors.CATALOG_STORE_STATE_CLOSED,
      CATALOG_STORE_STATE_SENT: catalogErrors.CATALOG_STORE_STATE_SENT,
      CATALOG_DOCUMENT_REFUSED: catalogErrors.CATALOG_DOCUMENT_REFUSED,
      MEDIA_NOT_READY: 409,
      MEDIA_UPLOAD_EXPIRED: 409,
    },
  }),
  storeStateSend: defineRoute({
    id: 'catalog.store_state.send',
    method: 'POST',
    path: '/api/v1/catalog/store/states/:stateCode/send',
    summary: 'Sends the GSTIN of one more state, with its certificate, to Seller Ops.',
    apps: ['seller'],
    permission: storeStateAdd,
    rateLimit: 'write',
    params: stateParams,
    body: { ...formVersion, gstin: gstinField },
    response: storeStateSchema,
    errors: {
      CATALOG_STORE_STATE_CLOSED: catalogErrors.CATALOG_STORE_STATE_CLOSED,
      CATALOG_STORE_STATE_SENT: catalogErrors.CATALOG_STORE_STATE_SENT,
      CATALOG_GSTIN_TAKEN: catalogErrors.CATALOG_GSTIN_TAKEN,
    },
  }),
  storeStateTakeBack: defineRoute({
    id: 'catalog.store_state.take_back',
    method: 'POST',
    path: '/api/v1/catalog/store/states/:stateCode/take-back',
    summary: 'Takes the GSTIN of one more state back, as long as it is not answered.',
    apps: ['seller'],
    permission: storeStateAdd,
    rateLimit: 'write',
    params: stateParams,
    response: storeStateSchema,
    errors: { CATALOG_STORE_STATE_NOT_SENT: catalogErrors.CATALOG_STORE_STATE_NOT_SENT },
  }),
  sellerQueue: defineRoute({
    id: 'catalog.seller.queue',
    method: 'GET',
    path: '/api/v1/catalog/applications',
    summary:
      'The applications of one list of Seller Ops, a page at a time: those that wait the oldest first, the answered ones the newest first.',
    apps: ['admin', 'master'],
    permission: sellerRead,
    rateLimit: 'read',
    query: { queue: enumOf(SELLER_QUEUES, 'queue is a list of Seller Ops.'), ...pageCursor },
    response: sellerQueueSchema,
  }),
  sellerCounts: defineRoute({
    id: 'catalog.seller.counts',
    method: 'GET',
    path: '/api/v1/catalog/applications/counts',
    summary: 'How many applications, appeals and new states wait for an answer.',
    apps: ['admin', 'master'],
    permission: sellerRead,
    rateLimit: 'read',
    response: sellerQueueCountsSchema,
  }),
  sellerReview: defineRoute({
    id: 'catalog.seller.review',
    method: 'GET',
    path: '/api/v1/catalog/applications/:applicationId',
    summary:
      'One application as it was sent: its sections, and the names and types of its documents.',
    apps: ['admin', 'master'],
    permission: sellerRead,
    rateLimit: 'read',
    params: applicationParams,
    response: sellerReviewSchema,
  }),
  sellerDocumentOpen: defineRoute({
    id: 'catalog.seller.document',
    method: 'POST',
    path: '/api/v1/catalog/applications/:applicationId/documents/:documentId/link',
    summary: 'A link to a document of an application, good for 5 minutes; each one is audited.',
    apps: ['admin'],
    permission: documentOpen,
    rateLimit: 'read',
    params: { ...applicationParams, documentId },
    response: documentLink,
  }),
  sellerApprove: defineRoute({
    id: 'catalog.seller.approve',
    method: 'POST',
    path: '/api/v1/catalog/applications/:applicationId/approve',
    summary: 'Approves an application as it was read: its seller and its brand are made, once.',
    apps: ['admin'],
    permission: sellerDecide,
    rateLimit: 'write',
    params: applicationParams,
    body: formVersion,
    response: sellerDecisionSchema,
    errors: {
      CATALOG_APPLICATION_NOT_SENT: catalogErrors.CATALOG_APPLICATION_NOT_SENT,
      CATALOG_BRAND_TAKEN: catalogErrors.CATALOG_BRAND_TAKEN,
      CATALOG_BRAND_WITH_DISTRIBUTOR: catalogErrors.CATALOG_BRAND_WITH_DISTRIBUTOR,
      CATALOG_GSTIN_TAKEN: catalogErrors.CATALOG_GSTIN_TAKEN,
    },
  }),
  sellerReject: defineRoute({
    id: 'catalog.seller.reject',
    method: 'POST',
    path: '/api/v1/catalog/applications/:applicationId/reject',
    summary: 'Sends an application back with the sections to put right, each with a reason.',
    apps: ['admin'],
    permission: sellerDecide,
    rateLimit: 'write',
    params: applicationParams,
    body: {
      ...formVersion,
      problems: array(
        strictObject(
          {
            section: enumOf(SELLER_FORM_SECTIONS, 'section is a section with a form.'),
            reason: string('reason is text.').max(40, 'reason is 40 characters or less.'),
            note: noteField.nullable(),
          },
          'A problem is { section, reason, note }.',
        )
          .refine(
            ({ section, reason }) =>
              (SELLER_REJECT_REASONS[section] as readonly string[]).includes(reason),
            { error: 'reason is one of the section’s list.', path: ['reason'] },
          )
          .refine(({ reason, note }) => reason !== 'other' || note !== null, {
            error: 'note says what is wrong when no reason of the list does.',
            path: ['note'],
          }),
        'problems is a list.',
      )
        .min(1, 'problems has at least one.')
        .max(10, 'problems has at most 10.'),
    },
    response: sellerDecisionSchema,
    errors: { CATALOG_APPLICATION_NOT_SENT: catalogErrors.CATALOG_APPLICATION_NOT_SENT },
  }),
  appealApprove: defineRoute({
    id: 'catalog.appeal.approve',
    method: 'POST',
    path: '/api/v1/catalog/applications/:applicationId/appeal/approve',
    summary: 'Answers an appeal with an approval: the seller and the brand are made, once.',
    apps: ['admin'],
    permission: appealAnswer,
    rateLimit: 'write',
    params: applicationParams,
    body: formVersion,
    response: sellerDecisionSchema,
    errors: {
      CATALOG_APPEAL_NOT_SENT: catalogErrors.CATALOG_APPEAL_NOT_SENT,
      CATALOG_BRAND_TAKEN: catalogErrors.CATALOG_BRAND_TAKEN,
      CATALOG_BRAND_WITH_DISTRIBUTOR: catalogErrors.CATALOG_BRAND_WITH_DISTRIBUTOR,
      CATALOG_GSTIN_TAKEN: catalogErrors.CATALOG_GSTIN_TAKEN,
    },
  }),
  appealKeep: defineRoute({
    id: 'catalog.appeal.keep',
    method: 'POST',
    path: '/api/v1/catalog/applications/:applicationId/appeal/keep',
    summary: 'Answers an appeal: the answer to the application stays, with a note why.',
    apps: ['admin'],
    permission: appealAnswer,
    rateLimit: 'write',
    params: applicationParams,
    body: { ...formVersion, note: noteField },
    response: sellerDecisionSchema,
    errors: { CATALOG_APPEAL_NOT_SENT: catalogErrors.CATALOG_APPEAL_NOT_SENT },
  }),
  storeStateQueue: defineRoute({
    id: 'catalog.store_state.queue',
    method: 'GET',
    path: '/api/v1/catalog/store-states',
    summary: 'The new states of approved sellers that wait for an answer, the oldest first.',
    apps: ['admin', 'master'],
    permission: sellerRead,
    rateLimit: 'read',
    query: pageCursor,
    response: storeStateReviewsSchema,
  }),
  storeStateDocumentOpen: defineRoute({
    id: 'catalog.store_state.open_document',
    method: 'POST',
    path: '/api/v1/catalog/store-states/:requestId/document/link',
    summary:
      'A link to the GST certificate of a new state, good for 5 minutes; each one is audited.',
    apps: ['admin'],
    permission: documentOpen,
    rateLimit: 'read',
    params: requestParams,
    response: documentLink,
  }),
  storeStateApprove: defineRoute({
    id: 'catalog.store_state.approve',
    method: 'POST',
    path: '/api/v1/catalog/store-states/:requestId/approve',
    summary: 'Approves the GSTIN of a new state: the state is on the seller’s record.',
    apps: ['admin'],
    permission: sellerDecide,
    rateLimit: 'write',
    params: requestParams,
    body: formVersion,
    response: storeStateDecisionSchema,
    errors: {
      CATALOG_STORE_STATE_NOT_SENT: catalogErrors.CATALOG_STORE_STATE_NOT_SENT,
      CATALOG_GSTIN_TAKEN: catalogErrors.CATALOG_GSTIN_TAKEN,
    },
  }),
  storeStateReject: defineRoute({
    id: 'catalog.store_state.reject',
    method: 'POST',
    path: '/api/v1/catalog/store-states/:requestId/reject',
    summary: 'Sends the GSTIN of a new state back with a reason, to be put right.',
    apps: ['admin'],
    permission: sellerDecide,
    rateLimit: 'write',
    params: requestParams,
    body: {
      ...formVersion,
      reason: enumOf(SELLER_REJECT_REASONS.gst, 'reason is one of the list.'),
      note: noteField.nullable(),
    },
    response: storeStateDecisionSchema,
    errors: { CATALOG_STORE_STATE_NOT_SENT: catalogErrors.CATALOG_STORE_STATE_NOT_SENT },
  }),
});

/** The routes of catalog as one list, for the route manifest and the OpenAPI document. */
export const CATALOG_ROUTES = Object.freeze(Object.values(catalogRoutes));
