import { array, email, object, record, string, toJSONSchema, unknown, type ZodType } from 'zod';
import { describe, expect, it } from 'vitest';

import { CONTRACT_ROUTES } from '../src/index.ts';

// D-201, D-549 rule 5: a list for staff never shows a customer's details as they are. Admin and
// Super Admin have no list with customers yet, so what is kept here is the door: a field with a
// name, an email, a phone or an address, in an answer to either app, turns this red until somebody
// has decided whose it is. A customer's goes out masked, with "Show details" and its reason.

const APPS = ['admin', 'super-admin'] as const;
const PERSONAL = /name|email|phone|mobile|address|landmark|customer|buyer|recipient|person/i;

interface JsonNode {
  type?: unknown;
  properties?: Record<string, JsonNode>;
  items?: JsonNode;
  additionalProperties?: JsonNode | boolean;
  anyOf?: JsonNode[];
  oneOf?: JsonNode[];
  allOf?: JsonNode[];
  enum?: unknown;
  const?: unknown;
}

/** The fields of an answer that may tell who somebody is; one that can hold anything, too. */
function personalFields(response: ZodType): string[] {
  const found = new Set<string>();
  const walk = (node: JsonNode, path: string): void => {
    const either = [...(node.anyOf ?? []), ...(node.oneOf ?? []), ...(node.allOf ?? [])];
    const says = node.type ?? node.enum ?? node.const;
    if (says === undefined && either.length === 0) found.add(`${path}: anything`);
    for (const one of either) walk(one, path);
    for (const [key, child] of Object.entries(node.properties ?? {})) {
      const at = path === '' ? key : `${path}.${key}`;
      if (PERSONAL.test(key)) found.add(at);
      walk(child, at);
    }
    if (node.items !== undefined) walk(node.items, `${path}[]`);
    if (typeof node.additionalProperties === 'object') walk(node.additionalProperties, `${path}{}`);
  };
  walk(
    toJSONSchema(response, { unrepresentable: 'any', io: 'output', reused: 'inline' }) as JsonNode,
    '',
  );
  return [...found];
}

// Whose each one is. A place's name is nobody's; a hub's and a warehouse's own details, and those
// of the staff, are for the people who run them (D-529 rule 2, D-547).

/** A hub or a warehouse: its own address and phone, and the emails its staff sign in with. */
const SITE = ['name', 'addressLines', 'phone', 'roster[].email'];
const siteAt = (path: string) => SITE.map((field) => `${path}.${field}`);
/** The invited person: their name and the email they were invited on, the role's and the place's. */
const INVITE = ['name', 'email', 'subRole.name', 'place.name'];
/** The settings of a place's delivery: which place each comes from, and the holidays' names. */
const DELIVERY = [
  'area.name',
  'above[].name',
  ...['fee', 'times', 'deliveryDays', 'closedDays', 'payOnDelivery'].flatMap((setting) => [
    `${setting}.from.name`,
    `${setting}.above.from.name`,
  ]),
  'holidays[].name',
  'holidays[].from.name',
  'below.items[].area.name',
];
/** A state's legal list: the names of its places, and of the papers on it. */
const LEGAL = ['state.name', 'areas[].district.name', 'areas[].items[].name'];

const DECIDED: Readonly<Record<string, readonly string[]>> = {
  // What a seller sent of the business, for whoever checks it (D-553 rule 5): the grievance officer
  // is the one person in it, whom the law shows to every customer.
  'catalog.seller.review': [
    'business.name',
    'business.addressLines',
    'brand.name',
    'brand.name: anything',
    'contacts.customerCare',
    'contacts.customerCare.email',
    'contacts.customerCare.phone',
    'contacts.grievanceOfficer.name',
    'contacts.grievanceOfficer.email',
    'contacts.grievanceOfficer.phone',
    'states[].name',
  ],
  'catalog.store_state.queue': ['items[].stateName'],
  // The person's own email.
  'identity.setup.authenticator': ['email'],
  'identity.session.current': ['email'],
  // Staff, for whoever appoints them or answers for their places (D-547).
  'identity.staff.list': [
    'staff[].name',
    'staff[].email',
    'staff[].subRole.name',
    'staff[].grants[].place.name',
  ],
  'identity.staff.roles': ['subRoles[].name'],
  'identity.staff.of_state': [
    'superAdmins[].name',
    'escalations[].district.name',
    'escalations[].subDistrict.name',
    'escalations[].name',
  ],
  'identity.staff.of_district': ['admins[].name'],
  'identity.staff.give_role': ['place.name'],
  'identity.staff.change_role': ['place.name'],
  'identity.invites.list': ['invites', 'subRoleInvites'].flatMap((list) =>
    INVITE.map((field) => `${list}[].${field}`),
  ),
  'identity.invites.create': INVITE,
  'identity.invites.send_again': INVITE,
  // Hubs and warehouses.
  'logistics.district.get': [
    'district.name',
    'state.name',
    ...siteAt('warehouse'),
    'subDistricts[].name',
  ],
  'logistics.warehouse.save': SITE,
  'logistics.sub_district.get': [
    'subDistrict.name',
    'district.name',
    'state.name',
    ...siteAt('hub'),
  ],
  'logistics.hub.save': SITE,
  // Places alone.
  'logistics.state.list': ['items[].name'],
  'logistics.state.get': ['state.name', 'districts[].name'],
  'logistics.district.switch': ['name'],
  'logistics.sub_district.switch': ['name'],
  'logistics.district_delivery.get': DELIVERY,
  'logistics.sub_district_delivery.get': DELIVERY,
  'logistics.area.mine': [
    'subDistricts[].name',
    'subDistricts[].district.name',
    'subDistricts[].state.name',
  ],
  'logistics.pincode.list': [
    'items[].state.name',
    'items[].otherStates[].name',
    'items[].subDistricts[].name',
    'items[].subDistricts[].district.name',
    'items[].primary.name',
    'items[].primary.district.name',
  ],
  'logistics.pincode.unmapped': ['items[].state.name', 'items[].otherStates[].name'],
  'logistics.pincode.places': [
    'states[].state.name',
    'states[].subDistricts[].name',
    'states[].subDistricts[].district.name',
  ],
  'logistics.legal.get': LEGAL,
  'logistics.legal.add': LEGAL,
  'logistics.legal.change': LEGAL,
  'logistics.legal.remove': LEGAL,
};

describe('personal details in the answers to Admin and Super Admin (D-201, D-549 rule 5)', () => {
  it('are the decided ones alone, in every route of the two apps', () => {
    const answers = CONTRACT_ROUTES.filter(
      (route) => APPS.some((app) => route.apps.includes(app)) && route.status !== 204,
    ).map((route) => [route.id, personalFields(route.response).sort()] as const);
    expect(Object.fromEntries(answers.filter(([, fields]) => fields.length > 0))).toEqual(
      Object.fromEntries(Object.entries(DECIDED).map(([id, fields]) => [id, [...fields].sort()])),
    );
  });

  it('are found however deep an answer has them, and so is a field that can hold anything', () => {
    const customer = object({ fullName: string(), contact: object({ email: email() }) });
    const answer = object({
      orders: array(object({ id: string(), customer: customer.nullable() })),
      byPincode: record(string(), object({ deliveryAddress: string() })),
      extra: unknown(),
      total: string(),
    });
    expect(personalFields(answer).sort()).toEqual([
      'byPincode{}.deliveryAddress',
      'extra: anything',
      'orders[].customer',
      'orders[].customer.contact.email',
      'orders[].customer.fullName',
    ]);
  });
});
