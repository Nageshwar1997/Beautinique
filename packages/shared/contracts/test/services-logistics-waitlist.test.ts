import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  AREA_CLOSING_MINUTES,
  LEGAL_DISTRICT_ITEMS,
  LEGAL_ITEM_NAMES,
  LEGAL_ITEMS_ADDED_MAX,
  LEGAL_NAME_MAX,
  LEGAL_NOTE_MAX,
  LEGAL_NUMBER_MAX,
  LEGAL_STATE_ITEMS,
  LEGAL_STATUSES,
  legalChecklistSchema,
  legalFieldsSchema,
  legalItemSchema,
  LOGISTICS_ROUTES,
  logisticsAuditActions,
  logisticsErrors,
  logisticsPermissions,
  logisticsRoutes,
  myWaitlistSchema,
  notifyPermissions,
  notifyRoutes,
  openWorkSchema,
  pushSchema,
  stateAreaSchema,
  WAITLIST_OPEN_MINUTES,
  WAITLIST_PINCODES_MAX,
  WAITLIST_RECENT_DAYS,
  waitlistDistrictSchema,
  waitlistEntrySchema,
  waitlistOpenedEvent,
  waitlistPincodeSchema,
  waitlistSummarySchema,
} from '../src/index.ts';

// The waitlist, "Closing" and the legal checklist (D-541): shapes, limits and routes, each check in
// its own words.

const objectId = '0123456789abcdef01234567';
const AT = '2026-12-23T06:00:00.000Z';

function messages(schema: ZodType, value: unknown): string[] {
  const result = schema.safeParse(value);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

const MAHARASHTRA = { code: 27, name: 'Maharashtra' };
const SWITCH = { on: false, changedAt: AT, changedBy: objectId, closing: null };
const OPEN = { orders: 0, returns: 0 };
const DISTRICT = {
  code: 490,
  name: 'Pune',
  stateCode: 27,
  switch: SWITCH,
  live: false,
  open: OPEN,
  warehouse: false,
  subDistricts: 14,
  subDistrictsOn: 0,
  hubs: 0,
  waiting: 12,
  gaps: ['noWarehouse'],
};
const SUB_DISTRICT = {
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: SWITCH,
  live: false,
  open: OPEN,
  hub: false,
  short: [],
  pincodesToLook: 0,
  gaps: ['noHub'],
};
const WAITED = { pincode: '411001', people: 12, recent: 3 };

describe('"Closing" (D-541 rule 5)', () => {
  const STATE = {
    ...MAHARASHTRA,
    switch: SWITCH,
    live: false,
    open: OPEN,
    districts: 36,
    districtsOn: 0,
    gaps: [],
  };
  it('a switch that closes says since when, and from when it can be off', () => {
    expect(AREA_CLOSING_MINUTES).toBe(30);
    const closing = { since: AT, offFrom: '2026-12-23T06:30:00.000Z' };
    const state = { ...STATE, switch: { ...SWITCH, closing }, open: { orders: 3, returns: 1 } };
    expect(stateAreaSchema.parse(state)).toEqual(state);
    expect(
      messages(stateAreaSchema, {
        ...STATE,
        switch: { ...SWITCH, closing: { since: 'x', offFrom: 5 } },
      }),
    ).toEqual(['since is an ISO date and time in UTC.', 'offFrom is an ISO date and time in UTC.']);
    expect(messages(openWorkSchema, { orders: 1 })).toHaveLength(1);
  });

  it('audits the switch turned, and the system turning it off', () => {
    expect(logisticsAuditActions.actions.get('logistics.area.closed')?.description).toBe(
      'A place that was closing went off: its time was up and no order or return was open there. The system does it.',
    );
    expect(logisticsAuditActions.actions.get('logistics.area.switched')?.description).toBe(
      'A switch of a state, a district or a sub-district and its hub was turned on or off, with the reason. Turned off, it is closing first; turned on while closing, it was kept open.',
    );
  });
});

describe('the waitlist (D-541 rules 1, 3 and 4)', () => {
  it('its limits', () => {
    expect([WAITLIST_PINCODES_MAX, WAITLIST_OPEN_MINUTES, WAITLIST_RECENT_DAYS]).toEqual([
      5, 30, 30,
    ]);
  });

  it('a person reads, joins and leaves their own, in the Customer app only', () => {
    const { waitlistMine, waitlistJoin, waitlistLeave } = logisticsRoutes;
    expect(
      [waitlistMine, waitlistJoin, waitlistLeave].map((route) => [
        route.id,
        route.method,
        route.path,
        route.rateLimit,
        route.status,
      ]),
    ).toEqual([
      ['logistics.waitlist.mine', 'GET', '/api/v1/logistics/waitlist', 'read', 200],
      ['logistics.waitlist.join', 'PUT', '/api/v1/logistics/waitlist/:pincode', 'write', 200],
      ['logistics.waitlist.leave', 'DELETE', '/api/v1/logistics/waitlist/:pincode', 'write', 204],
    ]);
    for (const route of [waitlistMine, waitlistJoin, waitlistLeave]) {
      expect(route.apps).toEqual(['customer']);
      expect(route.permission).toBe(logisticsPermissions.waitlistManage);
    }
    expect(logisticsPermissions.waitlistManage).toEqual({
      name: 'logistics.waitlist.manage',
      scope: 'self',
      authenticator: false,
      stepUp: false,
      subRoleAllowed: false,
    });
    expect(messages(waitlistJoin.params, { pincode: '011001' })).toEqual([
      'pincode is six digits, the first not 0.',
    ]);
    expect(waitlistJoin.body.parse({ stateCode: 27 })).toEqual({ stateCode: 27 });
    expect(messages(waitlistJoin.body, { stateCode: 0 })).toEqual([
      'stateCode is an LGD code of 1 or more.',
    ]);
    expect(Object.keys(waitlistJoin.errors).sort()).toEqual([
      'LOGISTICS_PINCODE_STATE',
      'LOGISTICS_PLACE_RETIRED',
      'LOGISTICS_WAITLIST_FULL',
      'LOGISTICS_WAITLIST_SERVED',
    ]);
    expect(logisticsErrors.LOGISTICS_WAITLIST_SERVED).toBe(409);
    expect(logisticsErrors.LOGISTICS_WAITLIST_FULL).toBe(409);
  });

  it('an entry is its pincode, its place in words and since when; five at most', () => {
    const entry = {
      pincode: '411001',
      state: MAHARASHTRA,
      place: { subDistrict: 'Haveli', district: 'Pune', state: 'Maharashtra' },
      joinedAt: AT,
      available: false,
    };
    expect(waitlistEntrySchema.parse(entry)).toEqual(entry);
    expect(waitlistEntrySchema.parse({ ...entry, place: null }).place).toBeNull();
    expect(messages(waitlistEntrySchema, 'x')).toEqual([
      'A waitlist entry is { pincode, state, place, joinedAt, available }.',
    ]);
    expect(
      messages(waitlistEntrySchema, { ...entry, place: 'x', joinedAt: 'x', available: 1 }),
    ).toEqual([
      'A place is { subDistrict, district, state }.',
      'joinedAt is an ISO date and time in UTC.',
      'available is true or false.',
    ]);
    const five = { items: Array.from({ length: 5 }, () => entry) };
    expect(messages(myWaitlistSchema, five)).toEqual([]);
    expect(messages(myWaitlistSchema, { items: [...five.items, entry] })).toEqual([
      'items has at most 5.',
    ]);
    expect(messages(myWaitlistSchema, { items: 'x' })).toEqual(['items is a list.']);
    expect(messages(myWaitlistSchema, 'x')).toEqual(['My waitlist is { items }.']);
  });

  it('Master reads who waits, as counts only: no field of a person', () => {
    const { waitlist, waitlistDistrict } = logisticsRoutes;
    expect(
      [waitlist, waitlistDistrict].map((route) => [route.id, route.method, route.path, route.apps]),
    ).toEqual([
      ['logistics.waitlist.summary', 'GET', '/api/v1/logistics/areas/waitlist', ['master']],
      [
        'logistics.waitlist.district',
        'GET',
        '/api/v1/logistics/areas/districts/:districtCode/waitlist',
        ['master'],
      ],
    ]);
    for (const route of [waitlist, waitlistDistrict]) {
      expect(route.permission).toBe(logisticsPermissions.waitlistRead);
      expect(route.rateLimit).toBe('read');
    }
    expect(logisticsPermissions.waitlistRead).toEqual({
      name: 'logistics.waitlist.read',
      scope: 'global',
      authenticator: true,
      stepUp: false,
      subRoleAllowed: true,
    });
    const summary = {
      people: 14,
      pincodes: 3,
      districts: [{ state: MAHARASHTRA, district: DISTRICT, recent: 3, pincodes: 2 }],
      unmapped: [{ state: MAHARASHTRA, people: 2, recent: 1, pincodes: [WAITED] }],
    };
    expect(waitlistSummarySchema.parse(summary)).toEqual(summary);
    for (const person of ['accountId', 'email', 'name']) {
      expect(waitlistPincodeSchema.safeParse({ ...WAITED, [person]: 'x' }).success).toBe(false);
      expect(
        waitlistSummarySchema.safeParse({
          ...summary,
          districts: [{ ...summary.districts[0], [person]: 'x' }],
        }).success,
      ).toBe(false);
    }
  });

  it('says what is wrong with the summary and with a district', () => {
    expect(messages(waitlistSummarySchema, 'x')).toEqual([
      'The waitlist is { people, pincodes, districts, unmapped }.',
    ]);
    expect(
      messages(waitlistSummarySchema, { people: -1, pincodes: -1, districts: 'x', unmapped: 'x' }),
    ).toEqual([
      'people is 0 or more.',
      'pincodes is 0 or more.',
      'districts is a list.',
      'unmapped is a list.',
    ]);
    expect(
      messages(waitlistSummarySchema, {
        people: 0,
        pincodes: 0,
        districts: ['x'],
        unmapped: ['x'],
      }),
    ).toEqual([
      'A waited district is { state, district, recent, pincodes }.',
      "A state's waited pincodes with no mapping are { state, people, recent, pincodes }.",
    ]);
    expect(
      messages(waitlistSummarySchema, {
        people: 0,
        pincodes: 0,
        districts: [{ state: MAHARASHTRA, district: DISTRICT, recent: -1, pincodes: -1 }],
        unmapped: [{ state: MAHARASHTRA, people: -1, recent: -1, pincodes: 'x' }],
      }),
    ).toEqual([
      'recent is 0 or more.',
      'pincodes is 0 or more.',
      'people is 0 or more.',
      'recent is 0 or more.',
      'pincodes is a list.',
    ]);
    const page = {
      state: MAHARASHTRA,
      district: DISTRICT,
      recent: 3,
      subDistricts: [{ subDistrict: SUB_DISTRICT, people: 12, recent: 3, pincodes: [WAITED] }],
    };
    expect(waitlistDistrictSchema.parse(page)).toEqual(page);
    expect(messages(waitlistDistrictSchema, 'x')).toEqual([
      "A district's waitlist is { state, district, recent, subDistricts }.",
    ]);
    expect(messages(waitlistDistrictSchema, { ...page, recent: -1, subDistricts: 'x' })).toEqual([
      'recent is 0 or more.',
      'subDistricts is a list.',
    ]);
    expect(messages(waitlistDistrictSchema, { ...page, subDistricts: ['x'] })).toEqual([
      'A waited sub-district is { subDistrict, people, recent, pincodes }.',
    ]);
    expect(
      messages(waitlistDistrictSchema, {
        ...page,
        subDistricts: [{ subDistrict: SUB_DISTRICT, people: -1, recent: -1, pincodes: 'x' }],
      }),
    ).toEqual(['people is 0 or more.', 'recent is 0 or more.', 'pincodes is a list.']);
    expect(messages(waitlistPincodeSchema, 'x')).toEqual([
      'A waited pincode is { pincode, people, recent }.',
    ]);
    expect(messages(waitlistPincodeSchema, { pincode: '1', people: -1, recent: -1 })).toEqual([
      'pincode is six digits, the first not 0.',
      'people is 0 or more.',
      'recent is 0 or more.',
    ]);
  });

  it('its event tells one account of one pincode, and nothing more', () => {
    const event = {
      eventId: objectId,
      type: 'logistics.waitlist.opened',
      version: 1,
      occurredAt: AT,
      producer: 'logistics',
      aggregate: { type: 'waitlist', id: objectId, version: 1 },
      actor: { type: 'system', id: 'logistics' },
      correlationId: 'logistics.waitlist.open',
      causationId: 'logistics.waitlist.open',
      data: { accountId: objectId, pincode: '411001', stateCode: 27 },
    };
    expect(waitlistOpenedEvent.schema.parse(event)).toEqual(event);
    expect(waitlistOpenedEvent.description).toBe(
      'A pincode an account waited for is served now: the account is told once.',
    );
    expect(
      messages(waitlistOpenedEvent.schema, {
        ...event,
        data: { accountId: 'x', pincode: 'x', stateCode: 0 },
      }),
    ).toEqual([
      'accountId is an id.',
      'pincode is six digits, the first not 0.',
      'stateCode is an LGD code of 1 or more.',
    ]);
    expect(
      messages(waitlistOpenedEvent.schema, {
        ...event,
        data: { pincode: '411001', stateCode: 27 },
      }),
    ).toEqual(['accountId is required.']);
    expect(
      waitlistOpenedEvent.schema.safeParse({ ...event, data: { ...event.data, email: 'a@b.co' } })
        .success,
    ).toBe(false);
  });
});

describe('the legal checklist of a state (D-541 rule 8)', () => {
  const { legal, legalAdd, legalChange, legalRemove } = logisticsRoutes;
  const FIELDS = {
    status: 'applied',
    number: '27ABCDE1234F1Z5',
    validUntil: '2027-03-31',
    note: 'Asked on Monday.',
  };
  const ITEM = {
    ...FIELDS,
    id: 'gst-registration',
    name: 'GST registration',
    added: false,
    changedAt: AT,
    changedBy: objectId,
  };

  it('its fixed items each have a name, its three states and its limits', () => {
    expect(
      [...LEGAL_STATE_ITEMS, ...LEGAL_DISTRICT_ITEMS].map((id) => LEGAL_ITEM_NAMES[id]),
    ).toEqual([
      'GST registration',
      'TCS registration',
      'Gig-worker rules',
      'Shops and Establishments',
      'Fire Safety approval',
    ]);
    expect(Object.isFrozen(LEGAL_ITEM_NAMES)).toBe(true);
    expect(LEGAL_STATUSES).toEqual(['notStarted', 'applied', 'done']);
    expect([LEGAL_NAME_MAX, LEGAL_NUMBER_MAX, LEGAL_NOTE_MAX, LEGAL_ITEMS_ADDED_MAX]).toEqual([
      80, 40, 500, 50,
    ]);
    for (const id of [...LEGAL_STATE_ITEMS, ...LEGAL_DISTRICT_ITEMS]) {
      expect(messages(legalChange.params, { stateCode: '27', itemId: `490-${id}` }), id).toEqual(
        [],
      );
    }
  });

  it("is the State Admin's, in the Super Admin app, with no code", () => {
    expect(
      [legal, legalAdd, legalChange, legalRemove].map((route) => [
        route.id,
        route.method,
        route.path,
        route.rateLimit,
        route.status,
      ]),
    ).toEqual([
      [
        'logistics.legal.get',
        'GET',
        '/api/v1/logistics/areas/states/:stateCode/legal',
        'read',
        200,
      ],
      [
        'logistics.legal.add',
        'POST',
        '/api/v1/logistics/areas/states/:stateCode/legal',
        'write',
        201,
      ],
      [
        'logistics.legal.change',
        'PUT',
        '/api/v1/logistics/areas/states/:stateCode/legal/:itemId',
        'write',
        200,
      ],
      [
        'logistics.legal.remove',
        'DELETE',
        '/api/v1/logistics/areas/states/:stateCode/legal/:itemId',
        'write',
        200,
      ],
    ]);
    for (const route of [legal, legalAdd, legalChange, legalRemove]) {
      expect(route.apps).toEqual(['super-admin']);
      expect(route.permission).toBe(logisticsPermissions.legalManage);
      expect(route.stepUp).toBe(false);
    }
    // Only a state-wide scope, or a wider one, reaches it: how the app knows whose the page is.
    expect(logisticsPermissions.legalManage).toEqual({
      name: 'logistics.legal.manage',
      scope: 'state',
      authenticator: true,
      stepUp: false,
      subRoleAllowed: true,
    });
    expect(legalAdd.errors).toEqual({ LOGISTICS_LEGAL_ITEMS_FULL: 409 });
  });

  it('an item is filled in with its status, number, date and note, each of them or none', () => {
    expect(legalFieldsSchema.parse({ ...FIELDS, number: ' 27AB ' }).number).toBe('27AB');
    const none = { status: 'notStarted', number: null, validUntil: null, note: null };
    expect(legalChange.body.parse(none)).toEqual(none);
    expect(messages(legalFieldsSchema, 'x')).toEqual([
      'An item is filled in with { status, number, validUntil, note }.',
    ]);
    expect(
      messages(legalFieldsSchema, { status: 'x', number: 5, validUntil: 'soon', note: 5 }),
    ).toEqual([
      'status is notStarted, applied or done.',
      'number is text.',
      'validUntil is a date, like 2027-03-31.',
      'note is text.',
    ]);
    expect(messages(legalFieldsSchema, { ...FIELDS, number: ' ', note: ' ' })).toEqual([
      'number is not empty.',
      'note is not empty.',
    ]);
    expect(
      messages(legalFieldsSchema, { ...FIELDS, number: 'x'.repeat(41), note: 'x'.repeat(501) }),
    ).toEqual(['number is at most 40 characters.', 'note is at most 500 characters.']);
  });

  it('a change takes a day of this century only, an answer the day that was kept', () => {
    for (const validUntil of ['2000-01-01', '2099-12-31']) {
      expect(legalChange.body.parse({ ...FIELDS, validUntil }).validUntil).toBe(validUntil);
    }
    for (const validUntil of ['0027-03-31', '1999-12-31', '2100-01-01']) {
      expect(messages(legalChange.body, { ...FIELDS, validUntil }), validUntil).toEqual([
        'validUntil is from 2000-01-01 to 2099-12-31.',
      ]);
      expect(legalItemSchema.parse({ ...ITEM, validUntil }).validUntil).toBe(validUntil);
    }
  });

  it('a change may say which one its form was opened with, which is no part of the item', () => {
    for (const seen of [null, AT]) {
      expect(legalChange.body.parse({ ...FIELDS, seen })).toEqual({ ...FIELDS, seen });
    }
    expect(messages(legalChange.body, { ...FIELDS, seen: 'today' })).toEqual([
      'seen is an ISO date and time in UTC.',
    ]);
    expect(messages(legalItemSchema, { ...ITEM, seen: AT })).toHaveLength(1);
  });

  it('an added item has a name, for the state or one of its districts', () => {
    expect(legalAdd.body.parse({ districtCode: null, name: ' Trade licence ' })).toEqual({
      districtCode: null,
      name: 'Trade licence',
    });
    expect(messages(legalAdd.body, { districtCode: 0, name: ' ' })).toEqual([
      'districtCode is an LGD code of 1 or more.',
      'name is not empty.',
    ]);
    expect(messages(legalAdd.body, { districtCode: 490, name: 5 })).toEqual(['name is text.']);
    expect(messages(legalAdd.body, { districtCode: 490, name: 'x'.repeat(81) })).toEqual([
      'name is at most 80 characters.',
    ]);
    expect(messages(legalRemove.params, { stateCode: '27', itemId: 'x/../y' })).toEqual([
      'itemId is the id of an item of the checklist.',
    ]);
    expect(messages(legalRemove.params, { stateCode: '27', itemId: 5 })).toEqual([
      'itemId is text.',
    ]);
  });

  it('the checklist is its items by area, with how many are done', () => {
    const checklist = {
      state: MAHARASHTRA,
      done: 0,
      total: 1,
      areas: [{ district: null, items: [ITEM] }],
    };
    expect(legalChecklistSchema.parse(checklist)).toEqual(checklist);
    expect(messages(legalChecklistSchema, 'x')).toEqual([
      'A legal checklist is { state, done, total, areas }.',
    ]);
    expect(
      messages(legalChecklistSchema, { ...checklist, done: -1, total: -1, areas: 'x' }),
    ).toEqual(['done is 0 or more.', 'total is 0 or more.', 'areas is a list.']);
    expect(messages(legalChecklistSchema, { ...checklist, areas: ['x'] })).toEqual([
      "An area's items are { district, items }.",
    ]);
    expect(
      messages(legalChecklistSchema, { ...checklist, areas: [{ district: null, items: 'x' }] }),
    ).toEqual(['items is a list.']);
    expect(messages(legalItemSchema, 'x')).toEqual([
      'An item is its name, what is filled in and its last change.',
    ]);
    expect(messages(legalItemSchema, { ...ITEM, added: 1, changedAt: 'x', changedBy: 5 })).toEqual([
      'added is true or false.',
      'changedAt is an ISO date and time in UTC.',
      'changedBy is an account id.',
    ]);
  });

  it('keeps its note out of the audit trail', () => {
    const shownOf = (name: string) => [
      ...(logisticsAuditActions.actions.get(`logistics.legalItem.${name}`)?.shown ?? []),
    ];
    expect(shownOf('added')).toEqual(['name', 'district']);
    expect(shownOf('changed')).toEqual(['status', 'number', 'validUntil']);
    expect(shownOf('removed')).toEqual(['name', 'district']);
  });
});

describe('the routes of D-541', () => {
  it('each says what it does, once', () => {
    const ours = LOGISTICS_ROUTES.filter(
      (route) =>
        route.id.startsWith('logistics.waitlist') || route.id.startsWith('logistics.legal'),
    );
    expect(ours).toHaveLength(9);
    for (const route of ours) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });
});

describe("a person's news by push (SR-074, D-541 rule 2)", () => {
  it('is on or off for the browser they are signed in on, in the Customer app', () => {
    const { get, subscribe, unsubscribe } = notifyRoutes.push;
    expect([get, subscribe, unsubscribe].map((route) => [route.id, route.method])).toEqual([
      ['notify.push.get', 'GET'],
      ['notify.push.subscribe', 'PUT'],
      ['notify.push.unsubscribe', 'DELETE'],
    ]);
    for (const route of [get, subscribe, unsubscribe]) {
      expect(route.path).toBe('/api/v1/notify/push');
      expect(route.apps).toEqual(['customer']);
      expect(route.permission).toBe(notifyPermissions.pushManage);
      expect(route.rateLimit).toBe(route.method === 'GET' ? 'read' : 'write');
      expect(route.status).toBe(route.method === 'GET' ? 200 : 204);
    }
    expect(pushSchema.parse({ publicKey: 'B', on: true })).toEqual({ publicKey: 'B', on: true });
    expect(pushSchema.safeParse({ publicKey: 'B', on: true, sessionId: 'x' }).success).toBe(false);
  });

  it('takes only an https address of a browser push service (SR-072)', () => {
    const keys = { p256dh: `B${'a'.repeat(86)}`, auth: 'a'.repeat(22) };
    const { body } = notifyRoutes.push.subscribe;
    expect(messages(body, { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys })).toEqual([]);
    expect(messages(body, { endpoint: 'https://push.example.com/x', keys })).toEqual([
      'endpoint is an https address of a browser push service.',
    ]);
  });
});
