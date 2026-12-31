import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  BRAND_NAME_MAX,
  CATALOG_ROUTES,
  catalogAuditActions,
  catalogErrors,
  catalogMediaPurposes,
  catalogPermissions,
  catalogRoutes,
  MEDIA_PURPOSES,
  mySellerApplicationSchema,
  type PermissionDefinition,
  SELLER_DOCUMENT_KINDS,
  SELLER_DOCUMENT_MAX,
  SELLER_DOCUMENT_MAX_BYTES,
  SELLER_DOCUMENT_TYPES,
  SELLER_FORM_SECTIONS,
  SELLER_GST_STATES_MAX,
  SELLER_NOTE_MAX,
  SELLER_REJECT_REASON_WORDS,
  SELLER_REJECT_REASONS,
  SELLER_SECTIONS,
  sellerApplicationOptionsSchema,
  sellerBrandSchema,
  sellerBusinessSchema,
  sellerContactsSchema,
  sellerDecisionSchema,
  sellerDocumentUploadSchema,
  sellerGstSchema,
  sellerStatusChangedEvent,
} from '../src/index.ts';

// The application of a seller (D-552): its shapes and limits, each check in its own words, and its
// routes with who may call them.

const ID = '0123456789abcdef01234567';
const DOCUMENT_ID = 'A'.repeat(21) + '_';
const AT = '2026-12-30T06:00:00.000Z';

function messages(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

const BUSINESS = {
  name: 'Unibelle Beauty Pvt Ltd',
  addressLines: ['Plot 4, Market Yard'],
  city: 'Pune',
  stateCode: 27,
  pincode: '411037',
  website: 'https://unibelle.example.com/about',
  msmeNumber: 'DUMMY-MH-26-0001234',
  epr: { kind: 'registered', number: 'DUMMY-EPR/123' },
  relatedParty: true,
  platformEquityPercent: 51,
};
const CONTACTS = {
  customerCare: { email: 'care@unibelle.example.com', phone: '02024260000' },
  grievanceOfficer: {
    name: 'Asha Kulkarni',
    email: 'grievance@unibelle.example.com',
    phone: '9876543210',
  },
};
const GST = { registrations: [{ stateCode: 27, gstin: '27DUMMY1234Z1ZA' }] };

describe('the business of an application (CL-060, D-256, D-271)', () => {
  it('takes the whole of it, and one with nothing optional', () => {
    expect(sellerBusinessSchema.parse(BUSINESS)).toEqual(BUSINESS);
    const least = {
      ...BUSINESS,
      website: null,
      msmeNumber: null,
      epr: { kind: 'smallEnterprise' },
      relatedParty: false,
      platformEquityPercent: 0,
    };
    expect(sellerBusinessSchema.parse(least)).toEqual(least);
  });

  it('trims, and writes a number in capitals', () => {
    const parsed = sellerBusinessSchema.parse({
      ...BUSINESS,
      name: '  Unibelle ',
      pincode: ' 411037 ',
      msmeNumber: ' dummy-mh-1 ',
      epr: { kind: 'registered', number: 'dummy-9' },
    });
    expect(parsed).toMatchObject({
      name: 'Unibelle',
      pincode: '411037',
      msmeNumber: 'DUMMY-MH-1',
      epr: { number: 'DUMMY-9' },
    });
  });

  it.each([
    [{ name: 'U' }, 'name is 2 characters or more.'],
    [{ name: 'U'.repeat(121) }, 'name is 120 characters or less.'],
    [{ name: 'Uni\nbelle' }, 'name is one line of plain text.'],
    [{ name: 'www.unibelle.com' }, 'name is not a link.'],
    [{ addressLines: [] }, 'addressLines has at least one line.'],
    [{ addressLines: ['a', 'b', 'c', 'd'] }, 'addressLines has at most 3 lines.'],
    [{ addressLines: [' '] }, 'addressLines[] is not empty.'],
    [{ city: 'P' }, 'city is 2 characters or more.'],
    [{ city: 'P'.repeat(81) }, 'city is 80 characters or less.'],
    [{ stateCode: 0 }, 'stateCode is an LGD code of 1 or more.'],
    [{ stateCode: 1_000_000 }, 'stateCode is an LGD code of at most 6 digits.'],
    [{ stateCode: 2.5 }, 'stateCode is an LGD code, a whole number.'],
    [{ pincode: '011037' }, 'pincode is six digits, the first not 0.'],
    [{ website: 'http://unibelle.example.com' }, 'website starts with https://.'],
    [{ website: 'https://unibelle' }, 'website starts with https://.'],
    [{ website: `https://a.example/${'x'.repeat(200)}` }, 'website is 200 characters or less.'],
    [{ msmeNumber: 'A' }, 'msmeNumber is 5 to 40 letters, digits, / and -.'],
    [
      { epr: { kind: 'registered', number: 'has space' } },
      'epr.number is 5 to 40 letters, digits, / and -.',
    ],
    [
      { epr: { kind: 'none' } },
      'epr is a number, or the declaration of a micro or small enterprise.',
    ],
    [{ relatedParty: 'no' }, 'relatedParty is true or false.'],
    [{ platformEquityPercent: -1 }, 'platformEquityPercent is 0 or more.'],
    [{ platformEquityPercent: 101 }, 'platformEquityPercent is 100 or less.'],
  ])('refuses %j', (change, message) => {
    expect(messages(sellerBusinessSchema, { ...BUSINESS, ...change })).toEqual([message]);
  });

  it('takes no field that is not asked for, a PAN above all (D-552 rule 8)', () => {
    expect(messages(sellerBusinessSchema, { ...BUSINESS, pan: 'x' })).toEqual([
      'The business is its name, address, numbers and relation, and nothing else.',
    ]);
  });
});

describe('the brand, GST and the contacts', () => {
  it('a brand has a letter or a number, and is its owner’s or a distributor’s (D-032)', () => {
    expect(sellerBrandSchema.parse({ name: ' Uni-Belle ', relation: 'owner' })).toEqual({
      name: 'Uni-Belle',
      relation: 'owner',
    });
    expect(messages(sellerBrandSchema, { name: '--', relation: 'owner' })).toEqual([
      'name has a letter or a number.',
    ]);
    expect(messages(sellerBrandSchema, { name: '', relation: 'owner' })).toContain(
      'name is not empty.',
    );
    expect(
      messages(sellerBrandSchema, { name: 'u'.repeat(BRAND_NAME_MAX + 1), relation: 'owner' }),
    ).toEqual(['name is 60 characters or less.']);
    expect(messages(sellerBrandSchema, { name: 'Unibelle', relation: 'reseller' })).toEqual([
      'relation is owner or distributor.',
    ]);
  });

  it('GST is one number a state, at least one (D-036)', () => {
    expect(
      sellerGstSchema.parse({ registrations: [{ stateCode: 27, gstin: ' 27dummy1234z1za ' }] }),
    ).toEqual(GST);
    expect(messages(sellerGstSchema, { registrations: [] })).toEqual([
      'registrations has at least one state.',
    ]);
    expect(
      messages(sellerGstSchema, { registrations: [...GST.registrations, ...GST.registrations] }),
    ).toEqual(['registrations has each state once.']);
    expect(
      messages(sellerGstSchema, { registrations: [{ stateCode: 27, gstin: '27DUMMY' }] }),
    ).toEqual(['gstin is 15 letters and digits.']);
    const many = Array.from({ length: SELLER_GST_STATES_MAX + 1 }, (_, at) => ({
      stateCode: at + 1,
      gstin: '27DUMMY1234Z1ZA',
    }));
    expect(messages(sellerGstSchema, { registrations: many })).toEqual([
      'registrations has at most 40 states.',
    ]);
    expect(messages(sellerGstSchema, { registrations: many.slice(1) })).toEqual([]);
  });

  it('the contacts are customer care and the grievance officer, each with an email and a phone (D-238)', () => {
    expect(sellerContactsSchema.parse(CONTACTS)).toEqual(CONTACTS);
    expect(
      messages(sellerContactsSchema, {
        customerCare: { email: 'care', phone: '123' },
        grievanceOfficer: { name: 'A', email: 'x'.repeat(250) + '@a.in', phone: '12345678901' },
      }),
    ).toEqual([
      'customerCare.email is an email address.',
      'customerCare.phone is 10 or 11 digits.',
      'grievanceOfficer.name is 2 characters or more.',
      'grievanceOfficer.email is 254 characters or less.',
    ]);
    expect(messages(sellerContactsSchema, { customerCare: CONTACTS.customerCare })).toHaveLength(1);
  });
});

describe('the documents (D-552 rule 8)', () => {
  it('each kind has its own private purpose, of a PDF or an image, and its most', () => {
    expect(SELLER_DOCUMENT_KINDS).toEqual(['pan', 'gstCertificate', 'brandProof']);
    expect(SELLER_DOCUMENT_MAX).toEqual({ pan: 1, gstCertificate: 1, brandProof: 3 });
    expect(Object.keys(catalogMediaPurposes)).toEqual([...SELLER_DOCUMENT_KINDS]);
    expect(SELLER_DOCUMENT_TYPES).toEqual(['pdf', 'jpeg', 'png', 'webp']);
    expect(SELLER_DOCUMENT_MAX_BYTES).toEqual({
      pdf: 10_485_760,
      jpeg: 5_242_880,
      png: 5_242_880,
      webp: 5_242_880,
    });
    for (const purpose of Object.values(catalogMediaPurposes)) {
      expect(purpose).toMatchObject({
        owner: 'catalog',
        visibility: 'private',
        types: ['pdf', 'jpeg', 'png', 'webp'],
        dayLimit: 'common',
      });
      expect(purpose.maxBytes).toBeUndefined();
      expect(MEDIA_PURPOSES).toContain(purpose);
    }
  });

  it('an upload is a PUT of the storage’s own', () => {
    const upload = {
      documentId: DOCUMENT_ID,
      upload: { method: 'PUT', url: 'https://s3.example/x', headers: { 'content-type': 'x' } },
      expiresAt: AT,
    };
    expect(sellerDocumentUploadSchema.parse(upload)).toEqual(upload);
    expect(
      sellerDocumentUploadSchema.safeParse({
        ...upload,
        upload: { method: 'POST', url: 'x', fields: {} },
      }).success,
    ).toBe(false);
    const { body, params } = {
      body: catalogRoutes.documentUpload.body,
      params: catalogRoutes.documentAdd.params,
    };
    expect(messages(body, { kind: 'pan', stateCode: null, type: 'pdf', bytes: 1 })).toEqual([]);
    expect(messages(body, { kind: 'aadhaar', stateCode: null, type: 'gif', bytes: 0 })).toEqual([
      'kind is pan, gstCertificate or brandProof.',
      'type is pdf, jpeg, png or webp.',
      'bytes is 1 or more.',
    ]);
    expect(messages(params, { documentId: DOCUMENT_ID })).toEqual([]);
    expect(messages(params, { documentId: 'x' })).toEqual(['documentId is a document’s id.']);
  });
});

describe('the answer to an application (D-552 rules 2 and 11)', () => {
  const body = catalogRoutes.sellerReject.body;
  const problem = { section: 'business', reason: 'nameMismatch', note: null };

  it('a rejection is of a section with a form, for a reason of its own list', () => {
    expect(SELLER_SECTIONS).toEqual([...SELLER_FORM_SECTIONS, 'agreement']);
    expect(Object.keys(SELLER_REJECT_REASONS)).toEqual([...SELLER_FORM_SECTIONS]);
    for (const section of SELLER_FORM_SECTIONS) {
      for (const reason of SELLER_REJECT_REASONS[section]) {
        expect(SELLER_REJECT_REASON_WORDS[reason], reason).toMatch(/^[A-Z].+\.$/);
        expect(
          messages(body, { version: 3, problems: [{ section, reason, note: 'See page 2.' }] }),
        ).toEqual([]);
      }
    }
    expect(messages(body, { version: 3, problems: [problem] })).toEqual([]);
    expect(
      messages(body, { version: 3, problems: [{ ...problem, section: 'agreement' }] }),
    ).toContain('section is a section with a form.');
    expect(
      messages(body, { version: 3, problems: [{ ...problem, reason: 'notReachable' }] }),
    ).toEqual(['reason is one of the section’s list.']);
  });

  it('“other” says what is wrong in its note, and a note is one short line', () => {
    expect(messages(body, { version: 3, problems: [{ ...problem, reason: 'other' }] })).toEqual([
      'note says what is wrong when no reason of the list does.',
    ]);
    const note = (text: string) =>
      messages(body, { version: 3, problems: [{ ...problem, note: text }] });
    expect(note('n'.repeat(SELLER_NOTE_MAX))).toEqual([]);
    expect(note('n'.repeat(SELLER_NOTE_MAX + 1))).toEqual(['note is 300 characters or less.']);
    expect(note(' ')).toEqual(['note is not empty.']);
    expect(note('a\u0007b')).toEqual(['note is one line of plain text.']);
  });

  it('has one to ten problems, and names the version that was read', () => {
    expect(messages(body, { version: 3, problems: [] })).toEqual(['problems has at least one.']);
    expect(
      messages(body, { version: 3, problems: Array.from({ length: 11 }, () => problem) }),
    ).toEqual(['problems has at most 10.']);
    expect(messages(body, { problems: [problem] })).toEqual(['version is a whole number.']);
    expect(messages(catalogRoutes.sellerApprove.body, { version: -1 })).toEqual([
      'version is 0 or more.',
    ]);
    const decision = { applicationId: ID, status: 'approved', version: 4, sellerId: ID };
    expect(sellerDecisionSchema.parse(decision)).toEqual(decision);
  });
});

describe('the seller’s view of it', () => {
  it('is none before it is started, and whole after', () => {
    const none = { notice: { version: 'v1.0.0', agreed: false }, application: null };
    expect(mySellerApplicationSchema.parse(none)).toEqual(none);
    const application = {
      id: ID,
      status: 'rejected',
      version: 9,
      sections: {
        business: 'fix',
        brand: 'done',
        gst: 'toDo',
        contacts: 'done',
        agreement: 'done',
      },
      business: { version: 2, value: BUSINESS },
      brand: { version: 1, value: { name: 'Unibelle', relation: 'owner' } },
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
        appeal: { state: 'open', text: null, sentAt: null, note: null },
      },
      deletedOn: null,
      documentsDeletedOn: AT,
    };
    const mine = { notice: { version: 'v1.0.0', agreed: true }, application };
    expect(mySellerApplicationSchema.parse(mine)).toEqual(mine);
    // Every section has its state, and who answered is nowhere (D-552 rule 11).
    const four = Object.fromEntries(
      Object.entries(application.sections).filter(([section]) => section !== 'agreement'),
    );
    expect(
      mySellerApplicationSchema.safeParse({
        ...mine,
        application: { ...application, sections: four },
      }).success,
    ).toBe(false);
    expect(
      mySellerApplicationSchema.safeParse({ ...mine, application: { ...application, by: ID } })
        .success,
    ).toBe(false);
  });

  it('the forms choose from the states, and know which GSTINs count', () => {
    const options = {
      states: [{ code: 27, name: 'Maharashtra', gstCode: '27', warehouse: true }],
      gstinCheck: 'dummy',
    };
    expect(sellerApplicationOptionsSchema.parse(options)).toEqual(options);
  });
});

describe('who may do what', () => {
  const national = { scope: 'national', authenticator: true, stepUp: false, subRoleAllowed: false };

  it('the seller’s routes are of their own application, with an authenticator (D-184)', () => {
    expect(catalogPermissions.applicationManage).toEqual({
      name: 'catalog.application.manage',
      scope: 'self',
      authenticator: true,
      stepUp: false,
      subRoleAllowed: false,
    });
    const own = CATALOG_ROUTES.filter(
      (route) => route.permission === catalogPermissions.applicationManage,
    );
    expect(own.map((route) => `${route.method} ${route.path} ${route.rateLimit}`)).toEqual([
      'GET /api/v1/catalog/application read',
      'GET /api/v1/catalog/application/options read',
      'POST /api/v1/catalog/application write',
      'PUT /api/v1/catalog/application/business write',
      'PUT /api/v1/catalog/application/brand write',
      'PUT /api/v1/catalog/application/gst write',
      'PUT /api/v1/catalog/application/contacts write',
      'POST /api/v1/catalog/application/documents upload',
      'PUT /api/v1/catalog/application/documents/:documentId write',
      'DELETE /api/v1/catalog/application/documents/:documentId write',
      'POST /api/v1/catalog/application/documents/:documentId/link read',
      'POST /api/v1/catalog/application/send write',
      'POST /api/v1/catalog/application/take-back write',
      'POST /api/v1/catalog/application/appeal write',
      'POST /api/v1/catalog/application/appeal/take-back write',
    ]);
    for (const route of own) expect(route.apps, route.id).toEqual(['seller']);
  });

  it('those of an approved store are the grant’s, and a change of it has a permission of its own', () => {
    const { storeRead, storeStateAdd, storeContactsChange } = catalogPermissions;
    const ofStore = { scope: 'seller', authenticator: true, stepUp: false, subRoleAllowed: false };
    expect([storeRead, storeStateAdd, storeContactsChange]).toEqual([
      // D-554 rule 4: three roles of a store have no authenticator, and each reads its record.
      { name: 'catalog.store.read', ...ofStore, authenticator: false },
      { name: 'catalog.store_state.add', ...ofStore },
      { name: 'catalog.store_contacts.change', ...ofStore },
    ]);
    const own = CATALOG_ROUTES.filter(
      ({ permission }) => permission !== 'public' && permission.scope === 'seller',
    );
    expect(
      own.map((route) => [
        `${route.method} ${route.path} ${route.rateLimit}`,
        route.permission === 'public' ? 'public' : route.permission.name,
      ]),
    ).toEqual([
      ['GET /api/v1/catalog/store read', storeRead.name],
      ['GET /api/v1/catalog/store/contacts read', storeContactsChange.name],
      ['PUT /api/v1/catalog/store/contacts write', storeContactsChange.name],
      ['POST /api/v1/catalog/store/states/:stateCode/document upload', storeStateAdd.name],
      [
        'PUT /api/v1/catalog/store/states/:stateCode/document/:documentId write',
        storeStateAdd.name,
      ],
      ['POST /api/v1/catalog/store/states/:stateCode/send write', storeStateAdd.name],
      ['POST /api/v1/catalog/store/states/:stateCode/take-back write', storeStateAdd.name],
    ]);
    for (const route of own) expect(route.apps, route.id).toEqual(['seller']);
  });

  it('SR-038, D-084: an application is answered in Admin, with a permission for all of India', () => {
    expect(catalogPermissions.sellerDecide).toEqual({ name: 'catalog.seller.decide', ...national });
    for (const route of [catalogRoutes.sellerApprove, catalogRoutes.sellerReject]) {
      expect(route.apps).toEqual(['admin']);
      expect(route.permission).toBe(catalogPermissions.sellerDecide);
      expect(messages(route.params, { applicationId: 'x' })).toEqual(['applicationId is an id.']);
    }
    expect(CATALOG_ROUTES).toHaveLength(34);
    for (const route of CATALOG_ROUTES) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });

  it('D-553 rules 3 and 4: Master reads, and opens and answers nothing; an appeal is the Lead’s', () => {
    const { sellerRead, documentOpen, sellerDecide, appealAnswer } = catalogPermissions;
    expect([sellerRead, documentOpen, appealAnswer]).toEqual([
      { name: 'catalog.seller.read', ...national },
      { name: 'catalog.document.open', ...national },
      { name: 'catalog.appeal.answer', ...national },
    ]);
    const staff = CATALOG_ROUTES.filter(
      ({ permission }) => permission !== 'public' && permission.scope === 'national',
    );
    const names = new Map<PermissionDefinition, string>([
      [sellerRead, 'read'],
      [documentOpen, 'open'],
      [sellerDecide, 'decide'],
      [appealAnswer, 'appeal'],
    ]);
    expect(
      staff.map((route) => [
        `${route.method} ${route.path} ${route.rateLimit}`,
        route.permission === 'public' ? 'public' : names.get(route.permission),
        route.apps,
      ]),
    ).toEqual([
      ['GET /api/v1/catalog/applications read', 'read', ['admin', 'master']],
      ['GET /api/v1/catalog/applications/counts read', 'read', ['admin', 'master']],
      ['GET /api/v1/catalog/applications/:applicationId read', 'read', ['admin', 'master']],
      [
        'POST /api/v1/catalog/applications/:applicationId/documents/:documentId/link read',
        'open',
        ['admin'],
      ],
      ['POST /api/v1/catalog/applications/:applicationId/approve write', 'decide', ['admin']],
      ['POST /api/v1/catalog/applications/:applicationId/reject write', 'decide', ['admin']],
      [
        'POST /api/v1/catalog/applications/:applicationId/appeal/approve write',
        'appeal',
        ['admin'],
      ],
      ['POST /api/v1/catalog/applications/:applicationId/appeal/keep write', 'appeal', ['admin']],
      ['GET /api/v1/catalog/store-states read', 'read', ['admin', 'master']],
      ['POST /api/v1/catalog/store-states/:requestId/document/link read', 'open', ['admin']],
      ['POST /api/v1/catalog/store-states/:requestId/approve write', 'decide', ['admin']],
      ['POST /api/v1/catalog/store-states/:requestId/reject write', 'decide', ['admin']],
    ]);
  });

  it('its settings are Master’s, with a fresh code (D-522)', () => {
    expect(catalogPermissions.settingsChange).toEqual({
      name: 'catalog.settings.change',
      scope: 'global',
      authenticator: true,
      stepUp: true,
      subRoleAllowed: false,
    });
  });
});

describe('what others hear', () => {
  it('the errors have their status', () => {
    expect(catalogErrors).toEqual({
      CATALOG_NOTICE_REQUIRED: 409,
      CATALOG_APPLICATION_SENT: 409,
      CATALOG_APPLICATION_APPROVED: 409,
      CATALOG_APPLICATION_INCOMPLETE: 409,
      CATALOG_NO_WAREHOUSE: 409,
      CATALOG_BRAND_TAKEN: 409,
      CATALOG_BRAND_WITH_DISTRIBUTOR: 409,
      CATALOG_GSTIN_TAKEN: 409,
      CATALOG_DOCUMENTS_FULL: 409,
      CATALOG_DOCUMENT_REFUSED: 422,
      CATALOG_APPLICATION_NOT_SENT: 409,
      CATALOG_APPEAL_CLOSED: 409,
      CATALOG_APPEAL_SENT: 409,
      CATALOG_APPEAL_NOT_SENT: 409,
      CATALOG_STORE_STATE_CLOSED: 409,
      CATALOG_STORE_STATE_SENT: 409,
      CATALOG_STORE_STATE_NOT_SENT: 409,
    });
  });

  it('audit keeps who sent, took back, approved and rejected, and shows no detail of the business', () => {
    expect(
      [...catalogAuditActions.actions.values()].map((action) => [action.id, [...action.shown]]),
    ).toEqual([
      ['catalog.application.sent', ['status', 'agreementVersion']],
      ['catalog.application.takenBack', ['status']],
      ['catalog.application.approved', ['status', 'sellerId']],
      ['catalog.application.rejected', ['status', 'sections']],
      ['catalog.document.opened', ['kind', 'documentId']],
      ['catalog.appeal.sent', ['appeal']],
      ['catalog.appeal.takenBack', ['appeal']],
      ['catalog.appeal.answered', ['appeal', 'status', 'sellerId']],
      ['catalog.storeState.sent', ['state', 'status']],
      ['catalog.storeState.takenBack', ['state', 'status']],
      ['catalog.storeState.approved', ['state', 'status']],
      ['catalog.storeState.rejected', ['state', 'status', 'reason']],
      ['catalog.storeContacts.changed', []],
      ['catalog.store.closed', ['status']],
      ['catalog.setting.changed', ['value', 'usesDefault']],
    ]);
  });

  it('the event has ids and a status, and nothing of the person (SR-071)', () => {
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
    const data = {
      applicationId: ID,
      accountId: ID,
      status: 'approved',
      sellerId: ID,
      sections: [],
      byAppeal: true,
    };
    expect(sellerStatusChangedEvent.schema.parse({ ...envelope, data })).toMatchObject({ data });
    expect(
      sellerStatusChangedEvent.schema.safeParse({
        ...envelope,
        data: { ...data, status: 'rejected', sellerId: null, sections: ['brand', 'gst'] },
      }).success,
    ).toBe(true);
    expect(
      sellerStatusChangedEvent.schema.safeParse({ ...envelope, data: { ...data, name: 'x' } })
        .success,
    ).toBe(false);
  });
});
