import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  CATALOG_ROUTES,
  catalogMediaPurposes,
  catalogRoutes,
  mySellerApplicationSchema,
  sellerApplicationOptionsSchema,
  sellerBrandSchema,
  sellerBusinessSchema,
  sellerContactsSchema,
  sellerDecisionSchema,
  sellerDocumentUploadSchema,
  sellerGstSchema,
  sellerStatusChangedEvent,
} from '../src/index.ts';

// What each check of a seller's application says, word for word and at its field, where each pattern
// begins and ends, and what each route takes, gives and refuses (D-552).

const ID = '0123456789abcdef01234567';
const DOCUMENT_ID = 'A'.repeat(21) + '_';
const AT = '2026-12-30T06:00:00.000Z';

const BUSINESS = {
  name: 'Unibelle Beauty Pvt Ltd',
  addressLines: ['Plot 4, Market Yard'],
  city: 'Pune',
  stateCode: 27,
  pincode: '411037',
  website: null as string | null,
  msmeNumber: null as string | null,
  epr: { kind: 'smallEnterprise' } as object,
  relatedParty: false,
  platformEquityPercent: 0,
};
const BRAND = { name: 'Unibelle', relation: 'owner' };
const GST = { registrations: [{ stateCode: 27, gstin: '27DUMMY1234Z1ZA' }] };
const CONTACTS = {
  customerCare: { email: 'care@unibelle.example.com', phone: '02024260000' },
  grievanceOfficer: {
    name: 'Asha Kulkarni',
    email: 'grievance@unibelle.example.com',
    phone: '9876543210',
  },
};
const APPLICATION = {
  id: ID,
  status: 'rejected',
  version: 9,
  sections: { business: 'fix', brand: 'done', gst: 'toDo', contacts: 'done', agreement: 'done' },
  business: { version: 2, value: BUSINESS },
  brand: { version: 1, value: BRAND },
  gst: { version: 0, value: null },
  contacts: { version: 1, value: CONTACTS },
  documents: [
    { id: DOCUMENT_ID, kind: 'pan', stateCode: null, type: 'pdf', bytes: 10, addedAt: AT },
  ],
  agreement: { current: 'v1.0.0', agreed: { version: 'v1.0.0', at: AT } },
  sentAt: AT,
  rejection: {
    at: AT,
    problems: [{ section: 'business', reason: 'nameMismatch', note: null }],
    appeal: { state: 'kept', text: 'The name is right.', sentAt: AT, note: 'It is not.' },
  },
  deletedOn: AT,
  documentsDeletedOn: AT,
};

/** What is wrong with a value: each field with its message. */
function wrong(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => `${issue.path.join('.') || '(all)'}: ${issue.message}`);
}

describe('each field says what it is, when it is something else', () => {
  it('the business', () => {
    expect(
      wrong(sellerBusinessSchema, {
        name: 5,
        addressLines: 5,
        city: 5,
        stateCode: 'x',
        pincode: 5,
        website: 5,
        msmeNumber: 5,
        epr: { kind: 'registered', number: 5 },
        relatedParty: 5,
        platformEquityPercent: 'x',
      }),
    ).toEqual([
      'name: name is text.',
      'addressLines: addressLines is a list.',
      'city: city is text.',
      'stateCode: stateCode is an LGD code, a whole number.',
      'pincode: pincode is text.',
      'website: website is text.',
      'msmeNumber: msmeNumber is text.',
      'epr.number: epr.number is text.',
      'relatedParty: relatedParty is true or false.',
      'platformEquityPercent: platformEquityPercent is a whole number.',
    ]);
    expect(wrong(sellerBusinessSchema, { ...BUSINESS, addressLines: [5] })).toEqual([
      'addressLines.0: addressLines[] is text.',
    ]);
  });

  it('the plastic EPR, whose two answers have fields of their own (D-256)', () => {
    const epr = (value: object) => wrong(sellerBusinessSchema, { ...BUSINESS, epr: value });
    expect(epr({ kind: 'registered', number: 'DUMMY-1', more: 1 })).toEqual([
      'epr: epr is { kind, number }.',
    ]);
    expect(epr({ kind: 'smallEnterprise', more: 1 })).toEqual(['epr: epr is { kind }.']);
  });

  it('the brand and GST', () => {
    expect(wrong(sellerBrandSchema, { ...BRAND, more: 1 })).toEqual([
      '(all): The brand is { name, relation }.',
    ]);
    expect(wrong(sellerGstSchema, { ...GST, more: 1 })).toEqual([
      '(all): GST is { registrations }.',
    ]);
    expect(wrong(sellerGstSchema, { registrations: 5 })).toEqual([
      'registrations: registrations is a list.',
    ]);
    expect(wrong(sellerGstSchema, { registrations: [{ stateCode: 27, gstin: 5 }] })).toEqual([
      'registrations.0.gstin: gstin is text.',
    ]);
    expect(
      wrong(sellerGstSchema, { registrations: [{ ...GST.registrations[0], more: 1 }] }),
    ).toEqual(['registrations.0: A registration is { stateCode, gstin }.']);
  });

  it('the contacts', () => {
    expect(
      wrong(sellerContactsSchema, {
        customerCare: { email: 5, phone: 5 },
        grievanceOfficer: { name: 5, email: 5, phone: 5 },
      }),
    ).toEqual([
      'customerCare.email: customerCare.email is text.',
      'customerCare.phone: customerCare.phone is text.',
      'grievanceOfficer.name: grievanceOfficer.name is text.',
      'grievanceOfficer.email: grievanceOfficer.email is text.',
      'grievanceOfficer.phone: grievanceOfficer.phone is text.',
    ]);
    const { customerCare, grievanceOfficer } = CONTACTS;
    expect(
      wrong(sellerContactsSchema, { customerCare: { ...customerCare, more: 1 }, grievanceOfficer }),
    ).toEqual(['customerCare: customerCare is { email, phone }.']);
    expect(
      wrong(sellerContactsSchema, {
        customerCare,
        grievanceOfficer: { ...grievanceOfficer, x: 1 },
      }),
    ).toEqual(['grievanceOfficer: grievanceOfficer is { name, email, phone }.']);
    expect(wrong(sellerContactsSchema, { ...CONTACTS, more: 1 })).toEqual([
      '(all): The contacts are { customerCare, grievanceOfficer }.',
    ]);
  });

  it('a problem of a rejection, at the field that is to change', () => {
    const { body } = catalogRoutes.sellerReject;
    const problem = { section: 'business', reason: 'nameMismatch', note: null as unknown };
    const one = (change: object) =>
      wrong(body, { version: 3, problems: [{ ...problem, ...change }] });
    expect(wrong(body, { version: 3, problems: 5 })).toEqual(['problems: problems is a list.']);
    expect(one({ more: 1 })).toEqual(['problems.0: A problem is { section, reason, note }.']);
    expect(one({ reason: 5 })).toEqual(['problems.0.reason: reason is text.']);
    expect(one({ reason: 'x'.repeat(41) })).toContain(
      'problems.0.reason: reason is 40 characters or less.',
    );
    expect(one({ reason: 'notReachable' })).toEqual([
      'problems.0.reason: reason is one of the section’s list.',
    ]);
    expect(one({ note: 5 })).toEqual(['problems.0.note: note is text.']);
    expect(one({ reason: 'other' })).toEqual([
      'problems.0.note: note says what is wrong when no reason of the list does.',
    ]);
  });

  it('an upload and a document', () => {
    const { body } = catalogRoutes.documentUpload;
    expect(wrong(body, { kind: 'pan', stateCode: null, type: 'pdf', bytes: 'x' })).toEqual([
      'bytes: bytes is a whole number.',
    ]);
    const { params } = catalogRoutes.documentLink;
    expect(wrong(params, { documentId: 5 })).toEqual(['documentId: documentId is text.']);
  });
});

describe('what the service gives is checked, field by field', () => {
  const later = 'tomorrow';

  it('the application', () => {
    const of = (change: object) =>
      wrong(mySellerApplicationSchema, {
        notice: { version: 'v1.0.0', agreed: true },
        application: { ...APPLICATION, ...change },
      });
    expect(of({})).toEqual([]);
    expect(
      of({
        id: 5,
        version: 1.5,
        business: { version: 'x', value: null },
        documents: [{ ...APPLICATION.documents[0], addedAt: later }],
        agreement: { current: 'v1.0.0', agreed: { version: 'v1.0.0', at: later } },
        sentAt: later,
        rejection: {
          at: later,
          problems: [],
          appeal: { state: 'sent', text: 'x', sentAt: later, note: null },
        },
        deletedOn: later,
        documentsDeletedOn: later,
      }),
    ).toEqual([
      'application.id: id is text.',
      'application.version: version is a whole number.',
      'application.business.version: version is a whole number.',
      'application.documents.0.addedAt: addedAt is an ISO date and time in UTC.',
      'application.agreement.agreed.at: at is an ISO date and time in UTC.',
      'application.sentAt: sentAt is an ISO date and time in UTC.',
      'application.rejection.at: at is an ISO date and time in UTC.',
      'application.rejection.appeal.sentAt: sentAt is an ISO date and time in UTC.',
      'application.deletedOn: deletedOn is an ISO date and time in UTC.',
      'application.documentsDeletedOn: documentsDeletedOn is an ISO date and time in UTC.',
    ]);
  });

  it('a signed upload, a link and an added document', () => {
    const upload = { method: 'PUT', url: 'https://s3.example/x', headers: {} };
    expect(
      wrong(sellerDocumentUploadSchema, { documentId: DOCUMENT_ID, upload, expiresAt: later }),
    ).toEqual(['expiresAt: expiresAt is an ISO date and time in UTC.']);

    const link = catalogRoutes.documentLink.response;
    expect(wrong(link, { url: 'https://s3.example/x', expiresAt: AT })).toEqual([]);
    expect(wrong(link, { url: 'https://s3.example/x', expiresAt: later })).toEqual([
      'expiresAt: expiresAt is an ISO date and time in UTC.',
    ]);
    expect(wrong(link, {})).toHaveLength(2);

    const added = catalogRoutes.documentAdd.response;
    expect(wrong(added, { added: false, application: APPLICATION })).toEqual([]);
    expect(wrong(added, {})).toHaveLength(2);
  });

  it('an answer, and the event of a status', () => {
    expect(
      wrong(sellerDecisionSchema, {
        applicationId: 'x',
        status: 'approved',
        version: 'x',
        sellerId: 'x',
      }),
    ).toEqual([
      'applicationId: applicationId is an id.',
      'version: version is a whole number.',
      'sellerId: sellerId is an id.',
    ]);
    const envelope = {
      eventId: ID,
      type: 'catalog.seller.statusChanged',
      version: 1,
      occurredAt: AT,
      producer: 'catalog',
      aggregate: { type: 'seller_application', id: ID, version: 3 },
      actor: { type: 'account', id: ID },
      correlationId: 'r',
      causationId: 'r',
    };
    expect(
      wrong(sellerStatusChangedEvent.schema, {
        ...envelope,
        data: { applicationId: 'x', accountId: 'x', status: 'gone', sellerId: 'x' },
      }),
    ).toEqual([
      'data.applicationId: applicationId is an id.',
      'data.accountId: accountId is an id.',
      'data.status: status is a status of an application.',
      'data.sellerId: sellerId is an id.',
      'data.sections: sections is a list.',
      'data.byAppeal: byAppeal is true or false.',
    ]);
    expect(sellerStatusChangedEvent.description).toBe(
      'An application of a seller was sent, taken back, approved or sent back to be put right.',
    );
  });
});

describe('a pattern is of the whole text', () => {
  it.each([
    ['pincode', '1411037', 'pincode is six digits, the first not 0.'],
    ['pincode', '411037x', 'pincode is six digits, the first not 0.'],
    ['website', 'see https://unibelle.example.com', 'website starts with https://.'],
    ['website', 'https://unibelle.example.com today', 'website starts with https://.'],
    ['msmeNumber', '!DUMMY-1', 'msmeNumber is 5 to 40 letters, digits, / and -.'],
    ['msmeNumber', 'DUMMY-1!', 'msmeNumber is 5 to 40 letters, digits, / and -.'],
  ])('%s is not %j', (field, value, message) => {
    expect(wrong(sellerBusinessSchema, { ...BUSINESS, [field]: value })).toEqual([
      `${field}: ${message}`,
    ]);
  });

  it('a website may be only its name, and is trimmed', () => {
    const website = (value: string) =>
      sellerBusinessSchema.parse({ ...BUSINESS, website: value }).website;
    expect(website('https://unibelle.example.com')).toBe('https://unibelle.example.com');
    expect(website('  https://unibelle.example.com/about ')).toBe(
      'https://unibelle.example.com/about',
    );
  });

  it('a GSTIN, an email and a phone', () => {
    for (const gstin of ['127DUMMY1234Z1ZA', '27DUMMY1234Z1ZA1']) {
      expect(wrong(sellerGstSchema, { registrations: [{ stateCode: 27, gstin }] })).toEqual([
        'registrations.0.gstin: gstin is 15 letters and digits.',
      ]);
    }
    const care = (change: object) =>
      wrong(sellerContactsSchema, {
        ...CONTACTS,
        customerCare: { ...CONTACTS.customerCare, ...change },
      });
    for (const email of ['my care@unibelle.in', 'care@unibelle.in now']) {
      expect(care({ email })).toEqual([
        'customerCare.email: customerCare.email is an email address.',
      ]);
    }
    for (const phone of ['+919876543210', '9876543210x', '987654321012']) {
      expect(care({ phone })).toEqual([
        'customerCare.phone: customerCare.phone is 10 or 11 digits.',
      ]);
    }
    expect(
      sellerContactsSchema.parse({
        ...CONTACTS,
        customerCare: { email: ' Care@Unibelle.example.com ', phone: ' 02024260000 ' },
      }),
    ).toEqual(CONTACTS);
  });

  it('an id, a document’s id and the first digits of a GSTIN', () => {
    const { params } = catalogRoutes.sellerApprove;
    for (const applicationId of [`0${ID}`, `${ID}0`]) {
      expect(wrong(params, { applicationId })).toEqual(['applicationId: applicationId is an id.']);
    }
    expect(wrong(params, { applicationId: ID })).toEqual([]);
    for (const documentId of [`A${DOCUMENT_ID}`, `!${DOCUMENT_ID}`, `${DOCUMENT_ID}!`]) {
      expect(wrong(catalogRoutes.documentAdd.params, { documentId })).toEqual([
        'documentId: documentId is a document’s id.',
      ]);
    }
    const options = (gstCode: string) =>
      sellerApplicationOptionsSchema.safeParse({
        states: [{ code: 27, name: 'Maharashtra', gstCode, warehouse: true }],
        gstinCheck: 'dummy',
      }).success;
    expect(['27', '127', '27x'].map(options)).toEqual([true, false, false]);
  });
});

describe('each route', () => {
  it('a form is saved with the version it was opened with, and its value', () => {
    const forms = [
      [catalogRoutes.applicationBusiness, BUSINESS],
      [catalogRoutes.applicationBrand, BRAND],
      [catalogRoutes.applicationGst, GST],
      [catalogRoutes.applicationContacts, CONTACTS],
    ] as const;
    for (const [route, value] of forms) {
      expect(wrong(route.body, { version: 0, value }), route.id).toEqual([]);
      expect(wrong(route.body, { value }), route.id).toEqual([
        'version: version is a whole number.',
      ]);
      expect(wrong(route.body, { version: 0 }), route.id).toHaveLength(1);
    }
  });

  it('says how it can refuse', () => {
    const form = {
      CATALOG_APPLICATION_SENT: 409,
      CATALOG_APPLICATION_APPROVED: 409,
      CATALOG_APPEAL_SENT: 409,
    };
    const upload = {
      MEDIA_TYPE_NOT_ALLOWED: 422,
      MEDIA_TOO_LARGE: 413,
      MEDIA_DAY_LIMIT: 429,
      MEDIA_UPLOADS_PAUSED: 503,
    };
    const uploaded = {
      CATALOG_DOCUMENT_REFUSED: 422,
      MEDIA_NOT_READY: 409,
      MEDIA_UPLOAD_EXPIRED: 409,
    };
    const oneSeller = {
      CATALOG_BRAND_TAKEN: 409,
      CATALOG_BRAND_WITH_DISTRIBUTOR: 409,
      CATALOG_GSTIN_TAKEN: 409,
    };
    const state = { CATALOG_STORE_STATE_CLOSED: 409, CATALOG_STORE_STATE_SENT: 409 };
    expect(Object.fromEntries(CATALOG_ROUTES.map((route) => [route.id, route.errors]))).toEqual({
      'catalog.application.mine': {},
      'catalog.application.options': {},
      'catalog.application.start': { CATALOG_NOTICE_REQUIRED: 409 },
      'catalog.application.business': form,
      'catalog.application.brand': form,
      'catalog.application.gst': form,
      'catalog.application.contacts': form,
      'catalog.document.upload': {
        ...form,
        CATALOG_DOCUMENTS_FULL: 409,
        ...upload,
      },
      'catalog.document.add': {
        ...form,
        CATALOG_DOCUMENTS_FULL: 409,
        ...uploaded,
      },
      'catalog.document.remove': form,
      'catalog.document.link': {},
      'catalog.application.send': {
        CATALOG_NOTICE_REQUIRED: 409,
        CATALOG_APPLICATION_APPROVED: 409,
        CATALOG_APPEAL_SENT: 409,
        CATALOG_APPLICATION_INCOMPLETE: 409,
        CATALOG_NO_WAREHOUSE: 409,
        CATALOG_BRAND_TAKEN: 409,
        CATALOG_GSTIN_TAKEN: 409,
      },
      'catalog.application.take_back': { CATALOG_APPLICATION_APPROVED: 409 },
      'catalog.appeal.send': { CATALOG_APPEAL_CLOSED: 409 },
      'catalog.appeal.take_back': { CATALOG_APPEAL_NOT_SENT: 409 },
      'catalog.store.mine': {},
      'catalog.store_contacts.mine': {},
      'catalog.store_contacts.change': {},
      'catalog.store_state.upload': { ...state, ...upload },
      'catalog.store_state.document': { ...state, ...uploaded },
      'catalog.store_state.send': { ...state, CATALOG_GSTIN_TAKEN: 409 },
      'catalog.store_state.take_back': { CATALOG_STORE_STATE_NOT_SENT: 409 },
      'catalog.seller.queue': {},
      'catalog.seller.counts': {},
      'catalog.seller.review': {},
      'catalog.seller.document': {},
      'catalog.seller.approve': { CATALOG_APPLICATION_NOT_SENT: 409, ...oneSeller },
      'catalog.seller.reject': { CATALOG_APPLICATION_NOT_SENT: 409 },
      'catalog.appeal.approve': { CATALOG_APPEAL_NOT_SENT: 409, ...oneSeller },
      'catalog.appeal.keep': { CATALOG_APPEAL_NOT_SENT: 409 },
      'catalog.store_state.queue': {},
      'catalog.store_state.open_document': {},
      'catalog.store_state.approve': {
        CATALOG_STORE_STATE_NOT_SENT: 409,
        CATALOG_GSTIN_TAKEN: 409,
      },
      'catalog.store_state.reject': { CATALOG_STORE_STATE_NOT_SENT: 409 },
    });
  });

  it('the staff’s two answers are writes', () => {
    expect(
      [catalogRoutes.sellerApprove, catalogRoutes.sellerReject].map(
        (route) => `${route.method} ${route.path} ${route.rateLimit}`,
      ),
    ).toEqual([
      'POST /api/v1/catalog/applications/:applicationId/approve write',
      'POST /api/v1/catalog/applications/:applicationId/reject write',
    ]);
  });

  it('each kind of document has a folder of its own', () => {
    expect(
      Object.values(catalogMediaPurposes).map((purpose) => [purpose.name, purpose.folder]),
    ).toEqual([
      ['catalog.seller_pan', 'seller-pan'],
      ['catalog.seller_gst_certificate', 'seller-gst-certificates'],
      ['catalog.brand_proof', 'brand-proofs'],
    ]);
  });
});
