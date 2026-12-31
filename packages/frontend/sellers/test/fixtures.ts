import {
  catalogPermissions,
  type SellerDocument,
  type SellerQueueItem,
  type SellerReview,
  type StoreStateReview,
} from '@beautinique/shared-contracts';

// Applications and new states, as catalog answers: for the tests and the playground.

export const id = (n: number) => n.toString(16).padStart(24, '0');
export const documentId = (n: number) => String(n).padStart(22, 'd');
export const ACCOUNT_ID = id(900);

const READS = [catalogPermissions.sellerRead.name];
const ANSWERS = [catalogPermissions.documentOpen.name, catalogPermissions.sellerDecide.name];
export const EXECUTIVE = [...READS, ...ANSWERS];
export const LEAD = [...EXECUTIVE, catalogPermissions.appealAnswer.name];
/** Who only reads, as Master does (D-553 rule 4). */
export const READER = READS;

/** A person of the staff, with a session that a test does not outlive. */
export const session = (permissions: readonly string[]) => ({
  accountId: ACCOUNT_ID,
  email: 'ops@example.com',
  app: 'admin' as const,
  permissions,
  stepUpUntil: null,
  idleExpiresAt: '2099-01-01T00:30:00.000Z',
  endsAt: '2099-01-01T12:00:00.000Z',
});

export const queued = (n: number, over: Partial<SellerQueueItem> = {}): SellerQueueItem => ({
  applicationId: id(n),
  business: `Rose Labs ${String(n)}`,
  brand: `Rosy ${String(n)}`,
  relation: 'owner',
  at: '2026-12-28T05:30:00.000Z',
  days: 2,
  late: false,
  marks: [],
  ...over,
});

export const documentOf = (n: number, over: Partial<SellerDocument> = {}): SellerDocument => ({
  id: documentId(n),
  kind: 'pan',
  stateCode: null,
  type: 'pdf',
  bytes: 200_000,
  addedAt: '2026-12-27T05:30:00.000Z',
  ...over,
});

/** An application of a business in Maharashtra that waits for its answer. */
export const reviewOf = (n: number, over: Partial<SellerReview> = {}): SellerReview => ({
  applicationId: id(n),
  status: 'submitted',
  version: 7,
  sentAt: '2026-12-28T05:30:00.000Z',
  days: 2,
  late: false,
  marks: [],
  business: {
    name: `Rose Labs ${String(n)}`,
    addressLines: ['12 Mill Road'],
    city: 'Pune',
    stateCode: 27,
    pincode: '411001',
    website: null,
    msmeNumber: null,
    epr: { kind: 'smallEnterprise' },
    relatedParty: false,
    platformEquityPercent: 0,
  },
  brand: { name: `Rosy ${String(n)}`, relation: 'owner' },
  gst: { registrations: [{ stateCode: 27, gstin: '27DUMMY1234A1Z5' }] },
  contacts: {
    customerCare: { email: 'care@example.com', phone: '9000000001' },
    grievanceOfficer: { name: 'Asha Patil', email: 'asha@example.com', phone: '9000000002' },
  },
  states: [{ code: 27, name: 'Maharashtra' }],
  documents: [
    documentOf(1, { kind: 'gstCertificate', stateCode: 27 }),
    documentOf(2),
    documentOf(3, { kind: 'brandProof', type: 'png' }),
    documentOf(4, { kind: 'brandProof' }),
  ],
  agreement: { version: 'v1.0.0', at: '2026-12-27T05:30:00.000Z' },
  decision: null,
  appeal: null,
  waitsFor: 'answer',
  stop: null,
  ...over,
});

/** One that was sent back for its brand, and whose seller appeals. */
export const appealedOf = (n: number, over: Partial<SellerReview> = {}): SellerReview =>
  reviewOf(n, {
    status: 'rejected',
    decision: {
      result: 'rejected',
      at: '2026-12-28T09:30:00.000Z',
      problems: [
        { section: 'brand', reason: 'proofExpired', note: 'The letter ended in October.' },
      ],
    },
    appeal: {
      text: 'The letter has no end.\nIt says so on page 2.',
      sentAt: '2026-12-29T05:30:00.000Z',
      note: null,
    },
    waitsFor: 'appeal',
    ...over,
  });

export const stateOf = (n: number, over: Partial<StoreStateReview> = {}): StoreStateReview => ({
  requestId: id(n),
  sellerId: id(500 + n),
  business: `Rose Labs ${String(n)}`,
  brands: ['Rosy'],
  relatedParty: false,
  platformEquityPercent: 0,
  stateCode: 24,
  stateName: 'Gujarat',
  gstin: '24DUMMY1234A1Z5',
  document: documentOf(20 + n, { kind: 'gstCertificate', stateCode: 24 }),
  sentAt: '2026-12-28T05:30:00.000Z',
  days: 2,
  late: false,
  version: 3,
  stop: null,
  ...over,
});
