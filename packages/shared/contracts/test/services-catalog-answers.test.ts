import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  catalogRoutes,
  SELLER_ANSWER_STOPS,
  SELLER_APPEAL_MAX,
  SELLER_APPEAL_STATES,
  SELLER_MARKS,
  SELLER_NOTE_MAX,
  SELLER_QUEUE_PAGE,
  SELLER_QUEUES,
  SELLER_REJECT_REASONS,
  sellerAppealKeptEvent,
  sellerQueueCountsSchema,
  sellerQueueSchema,
  sellerReviewSchema,
  sellerStoreSchema,
  STORE_STATE_STATUSES,
  storeStateAnsweredEvent,
  storeStateDecisionSchema,
  storeStateOpenedEvent,
  storeStateReviewsSchema,
} from '../src/index.ts';

// The staff's lists and answers, an appeal, and one more state of an approved seller (D-553): what
// each takes and gives, word for word and at its field.

const ID = '0123456789abcdef01234567';
const DOCUMENT_ID = 'A'.repeat(21) + '_';
const AT = '2026-12-30T06:00:00.000Z';
const NOT_A_TIME = 'today';

/** What is wrong with a value: each field with its message. */
function wrong(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => `${issue.path.join('.') || '(all)'}: ${issue.message}`);
}

const DOCUMENT = {
  id: DOCUMENT_ID,
  kind: 'gstCertificate',
  stateCode: 27,
  type: 'pdf',
  bytes: 10,
  addedAt: AT,
};

it('the lists of words, and their limits', () => {
  expect(SELLER_QUEUES).toEqual(['toCheck', 'appeals', 'sentBack', 'approved']);
  expect(SELLER_MARKS).toEqual(['sameBrand', 'sameGstin', 'brandHasDistributor', 'relatedParty']);
  expect(SELLER_APPEAL_STATES).toEqual(['open', 'sent', 'kept', 'closed']);
  expect(STORE_STATE_STATUSES).toEqual(['toDo', 'submitted', 'rejected', 'approved']);
  expect(SELLER_ANSWER_STOPS).toEqual(['ownRejection', 'relatedToSeller']);
  expect([SELLER_APPEAL_MAX, SELLER_QUEUE_PAGE]).toEqual([500, 20]);
});

describe('an appeal (D-553 rule 6)', () => {
  const { body } = catalogRoutes.appealSend;
  const text = 'The proof is of 2027.';
  const of = (value: unknown) => wrong(body, { version: 3, text: value });

  it('says why the answer is wrong, in 10 to 500 characters, with no link', () => {
    expect(of(text)).toEqual([]);
    expect(of('x'.repeat(10))).toEqual([]);
    expect(of('x'.repeat(SELLER_APPEAL_MAX))).toEqual([]);
    expect(of(` ${'x'.repeat(9)} `)).toEqual(['text: text is 10 characters or more.']);
    expect(of('x'.repeat(SELLER_APPEAL_MAX + 1))).toEqual([
      'text: text is 500 characters or less.',
    ]);
    expect(of('See https://example.com/proof')).toEqual(['text: text has no link.']);
    expect(of(5)).toEqual(['text: text is text.']);
    expect(wrong(body, { text })).toEqual(['version: version is a whole number.']);
    // On more than one line, as a person writes.
    expect(body.parse({ version: 3, text: ` ${text}\nSee page 3. ` })).toEqual({
      version: 3,
      text: `${text}\nSee page 3.`,
    });
  });

  it('is kept with a note, which the seller reads', () => {
    const keep = (note: unknown) => wrong(catalogRoutes.appealKeep.body, { version: 3, note });
    expect(keep('It ended in May.')).toEqual([]);
    expect(keep('  ')).toContain('note: note is not empty.');
    expect(keep(null)).toEqual(['note: note is text.']);
    expect(keep('x'.repeat(SELLER_NOTE_MAX))).toEqual([]);
    expect(keep('x'.repeat(SELLER_NOTE_MAX + 1))).toEqual([
      `note: note is ${String(SELLER_NOTE_MAX)} characters or less.`,
    ]);
    expect(keep('One.\nTwo.')).toEqual(['note: note is one line of plain text.']);
    expect(wrong(catalogRoutes.appealApprove.body, { version: 3, note: 'x' })).toHaveLength(1);
  });
});

describe('the lists of Seller Ops (D-553 rule 5)', () => {
  it('are asked for by their name, and go on from the cursor of the page before', () => {
    const { query } = catalogRoutes.sellerQueue;
    expect(wrong(query, { queue: 'toCheck' })).toEqual([]);
    expect(wrong(query, { queue: 'sentBack', cursor: `1735538400000.${ID}` })).toEqual([]);
    expect(wrong(query, {})).toEqual(['queue: queue is a list of Seller Ops.']);
    for (const cursor of ['x', ID, `17.${ID}0`, `x17.${ID}`, `${'1'.repeat(16)}.${ID}`]) {
      expect(wrong(query, { queue: 'toCheck', cursor }), cursor).toEqual([
        'cursor: cursor is the next of the page before.',
      ]);
    }
    expect(wrong(catalogRoutes.storeStateQueue.query, { cursor: 5 })).toEqual([
      'cursor: cursor is text.',
    ]);
    expect(wrong(catalogRoutes.storeStateQueue.query, {})).toEqual([]);
  });

  it('have what is looked at first, and never a person', () => {
    const item = {
      applicationId: ID,
      business: 'Unibelle Beauty Pvt Ltd',
      brand: 'Unibelle',
      relation: 'owner',
      at: AT,
      days: 4,
      late: true,
      marks: ['sameBrand', 'relatedParty'],
    };
    const of = (change: object) =>
      wrong(sellerQueueSchema, { items: [{ ...item, ...change }], next: null });
    expect(of({})).toEqual([]);
    expect(of({ days: null })).toEqual([]);
    expect(of({ accountId: ID })).toHaveLength(1);
    expect(of({ days: -1 })).toHaveLength(1);
    expect(of({ marks: ['late'] })).toHaveLength(1);
    expect(of({ at: NOT_A_TIME, applicationId: 'x' })).toEqual([
      'items.0.applicationId: applicationId is an id.',
      'items.0.at: at is an ISO date and time in UTC.',
    ]);
    const counts = { toCheck: 0, appeals: 1, states: 2 };
    expect(wrong(sellerQueueCountsSchema, counts)).toEqual([]);
    for (const queue of Object.keys(counts))
      expect(wrong(sellerQueueCountsSchema, { ...counts, [queue]: -1 }), queue).toHaveLength(1);
  });
});

describe('one application, as Seller Ops and Master read it', () => {
  const review = {
    applicationId: ID,
    status: 'rejected',
    version: 9,
    sentAt: AT,
    days: null,
    late: false,
    marks: [],
    business: null,
    brand: { name: 'Unibelle', relation: 'owner' },
    gst: null,
    contacts: null,
    states: [{ code: 27, name: 'Maharashtra' }],
    documents: [DOCUMENT],
    agreement: { version: 'v1.0.0', at: AT },
    decision: {
      result: 'rejected',
      at: AT,
      problems: [{ section: 'gst', reason: 'other', note: 'Read it.' }],
    },
    appeal: { text: 'The proof is of 2027.', sentAt: AT, note: null },
    waitsFor: 'appeal',
    stop: 'ownRejection',
  };
  const of = (change: object) => wrong(sellerReviewSchema, { ...review, ...change });

  it('has the sections, the names of the files, and why the reader cannot answer', () => {
    expect(of({})).toEqual([]);
    expect(
      of({ sentAt: null, agreement: null, decision: null, appeal: null, waitsFor: null }),
    ).toEqual([]);
    expect(
      of({ days: 4, waitsFor: 'answer', decision: { ...review.decision, result: 'approved' } }),
    ).toEqual([]);
    expect(of({ days: -1 })).toHaveLength(1);
    // Nobody is named, and no link of a file is in it: each opening is a call that is audited.
    expect(of({ by: ID })).toHaveLength(1);
    expect(of({ documents: [{ ...DOCUMENT, url: 'https://s3.example/x' }] })).toHaveLength(1);
    expect(of({ stop: 'busy', waitsFor: 'x' })).toHaveLength(2);
    expect(
      of({
        applicationId: 'x',
        version: 'x',
        sentAt: NOT_A_TIME,
        agreement: { version: 'v1.0.0', at: NOT_A_TIME },
        decision: { ...review.decision, at: NOT_A_TIME },
        appeal: { ...review.appeal, sentAt: NOT_A_TIME },
      }),
    ).toEqual([
      'applicationId: applicationId is an id.',
      'version: version is a whole number.',
      'sentAt: sentAt is an ISO date and time in UTC.',
      'agreement.at: at is an ISO date and time in UTC.',
      'decision.at: at is an ISO date and time in UTC.',
      'appeal.sentAt: sentAt is an ISO date and time in UTC.',
    ]);
  });

  it('a document of it is opened by both ids', () => {
    const { params, response } = catalogRoutes.sellerDocumentOpen;
    expect(wrong(params, { applicationId: ID, documentId: DOCUMENT_ID })).toEqual([]);
    expect(wrong(params, { applicationId: 'x', documentId: 'x' })).toEqual([
      'applicationId: applicationId is an id.',
      'documentId: documentId is a document’s id.',
    ]);
    expect(wrong(response, { url: 'https://s3.example/x', expiresAt: NOT_A_TIME })).toEqual([
      'expiresAt: expiresAt is an ISO date and time in UTC.',
    ]);
  });
});

describe('one more state of an approved seller (D-553 rule 10)', () => {
  const state = {
    stateCode: 27,
    name: 'Maharashtra',
    gstCode: '27',
    status: 'rejected',
    version: 2,
    gstin: '27DUMMY1234Z1ZA',
    document: DOCUMENT,
    rejection: { at: AT, reason: 'numberMismatch', note: null },
  };
  const request = {
    requestId: ID,
    sellerId: ID,
    business: 'Unibelle Beauty Pvt Ltd',
    brands: ['Unibelle'],
    relatedParty: true,
    platformEquityPercent: 51,
    stateCode: 27,
    stateName: 'Maharashtra',
    gstin: '27DUMMY1234Z1ZA',
    document: DOCUMENT,
    sentAt: AT,
    days: 0,
    late: false,
    version: 2,
    stop: null,
  };

  it('is on the store of the seller, with what was said of it', () => {
    const store = {
      sellerId: ID,
      business: 'Unibelle Beauty Pvt Ltd',
      brands: [{ name: 'Unibelle', relation: 'owner' }],
      approvedAt: AT,
      states: [state],
      gstinCheck: 'dummy',
    };
    const of = (change: object) =>
      wrong(sellerStoreSchema, { ...store, states: [{ ...state, ...change }] });
    expect(of({})).toEqual([]);
    expect(
      of({ status: 'toDo', version: 0, gstin: null, document: null, rejection: null }),
    ).toEqual([]);
    for (const gstCode of ['7', '127', 'x7']) expect(of({ gstCode }), gstCode).toHaveLength(1);
    expect(of({ version: 'x', rejection: { ...state.rejection, at: NOT_A_TIME } })).toEqual([
      'states.0.version: version is a whole number.',
      'states.0.rejection.at: at is an ISO date and time in UTC.',
    ]);
    expect(wrong(sellerStoreSchema, { ...store, sellerId: 'x', approvedAt: NOT_A_TIME })).toEqual([
      'sellerId: sellerId is an id.',
      'approvedAt: approvedAt is an ISO date and time in UTC.',
    ]);
  });

  it('is sent with its GSTIN and the version that was read', () => {
    const { body, params } = catalogRoutes.storeStateSend;
    expect(body.parse({ version: 1, gstin: ' 27dummy1234z1za ' })).toEqual({
      version: 1,
      gstin: '27DUMMY1234Z1ZA',
    });
    expect(wrong(body, { gstin: 5 })).toEqual([
      'version: version is a whole number.',
      'gstin: gstin is text.',
    ]);
    for (const gstin of ['27DUMMY1234Z1Z', '27DUMMY1234Z1ZAA', '27DUMMY1234Z1Z-'])
      expect(wrong(body, { version: 1, gstin }), gstin).toEqual([
        'gstin: gstin is 15 letters and digits.',
      ]);
    expect(wrong(params, { stateCode: '27' })).toEqual([]);
    expect(wrong(params, { stateCode: 27 })).toEqual(['stateCode: stateCode is text.']);
    for (const stateCode of ['x', '0', '1234567'])
      expect(wrong(params, { stateCode }), stateCode).toEqual([
        'stateCode: stateCode is an LGD code.',
      ]);
  });

  it('has a certificate, which is uploaded and then added', () => {
    const { body } = catalogRoutes.storeStateUpload;
    expect(wrong(body, { type: 'pdf', bytes: 1 })).toEqual([]);
    expect(wrong(body, { type: 'gif', bytes: 0 })).toEqual([
      'type: type is pdf, jpeg, png or webp.',
      'bytes: bytes is 1 or more.',
    ]);
    expect(wrong(body, { type: 'pdf', bytes: 'x' })).toEqual(['bytes: bytes is a whole number.']);
    const { params, response } = catalogRoutes.storeStateDocument;
    expect(wrong(params, { stateCode: '27', documentId: 'x' })).toEqual([
      'documentId: documentId is a document’s id.',
    ]);
    expect(wrong(response, { added: false, state })).toEqual([]);
    expect(wrong(response, {})).toHaveLength(2);
  });

  it('is on a list of Seller Ops, who approve it or send it back with a reason', () => {
    const of = (change: object) =>
      wrong(storeStateReviewsSchema, { items: [{ ...request, ...change }], next: null });
    expect(of({})).toEqual([]);
    expect(of({ document: null, stop: 'relatedToSeller' })).toEqual([]);
    expect(of({ days: -1, platformEquityPercent: -1 })).toHaveLength(2);
    expect(of({ requestId: 'x', sellerId: 'x', sentAt: NOT_A_TIME, version: 'x' })).toEqual([
      'items.0.requestId: requestId is an id.',
      'items.0.sellerId: sellerId is an id.',
      'items.0.sentAt: sentAt is an ISO date and time in UTC.',
      'items.0.version: version is a whole number.',
    ]);
    const { body, params } = catalogRoutes.storeStateReject;
    for (const reason of SELLER_REJECT_REASONS.gst)
      expect(wrong(body, { version: 2, reason, note: null }), reason).toEqual([]);
    expect(wrong(body, { version: 2, reason: 'proofExpired', note: '' })).toContain(
      'reason: reason is one of the list.',
    );
    expect(wrong(params, { requestId: 'x' })).toEqual(['requestId: requestId is an id.']);
    expect(
      wrong(storeStateDecisionSchema, { requestId: 'x', status: 'approved', version: 'x' }),
    ).toEqual(['requestId: requestId is an id.', 'version: version is a whole number.']);
  });
});

describe('the news of them (SR-071: ids, and nothing of a person)', () => {
  const envelope = (type: string) => ({
    eventId: ID,
    type,
    version: 1,
    occurredAt: AT,
    producer: 'catalog',
    aggregate: { type: 'seller', id: ID, version: 3 },
    actor: { type: 'account', id: ID },
    correlationId: 'r',
    causationId: 'r',
  });
  const ofState = { sellerId: ID, accountId: ID, stateName: 'Kerala' };
  it.each([
    [
      sellerAppealKeptEvent,
      'catalog.appeal.kept',
      { applicationId: ID, accountId: ID },
      'An appeal of a seller was answered, and the answer to the application stays.',
    ],
    [
      storeStateAnsweredEvent,
      'catalog.storeState.answered',
      { ...ofState, approved: false },
      'The GSTIN of one more state of an approved seller was approved or sent back.',
    ],
    [
      storeStateOpenedEvent,
      'catalog.storeState.opened',
      ofState,
      'A state with a new warehouse can be added to the store of an approved seller.',
    ],
  ] as const)('$type', (event, type, data, description) => {
    expect([event.type, event.version, event.description]).toEqual([type, 1, description]);
    expect(wrong(event.schema, { ...envelope(type), data })).toEqual([]);
    expect(wrong(event.schema, { ...envelope(type), data: { ...data, email: 'x' } })).toHaveLength(
      1,
    );
    const none = Object.fromEntries(Object.keys(data).map((key) => [key, 5]));
    const words = new Map([
      ['applicationId', 'applicationId is text.'],
      ['accountId', 'accountId is text.'],
      ['sellerId', 'sellerId is text.'],
      ['stateName', 'stateName is text.'],
      ['approved', 'approved is true or false.'],
    ]);
    expect(wrong(event.schema, { ...envelope(type), data: none })).toEqual(
      Object.keys(data).map((key) => `data.${key}: ${words.get(key) ?? ''}`),
    );
  });

  it('a state has a name', () => {
    for (const event of [storeStateOpenedEvent, storeStateAnsweredEvent]) {
      const of = (stateName: string) =>
        wrong(event.schema, {
          ...envelope(event.type),
          data: {
            ...ofState,
            stateName,
            ...(event === storeStateAnsweredEvent ? { approved: true } : {}),
          },
        });
      expect(of('x'.repeat(80))).toEqual([]);
      expect(of('')).toHaveLength(1);
      expect(of('x'.repeat(81))).toHaveLength(1);
    }
  });
});
