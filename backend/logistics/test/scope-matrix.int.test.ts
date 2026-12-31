import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  LOGISTICS_ROUTES,
  type AnyRoute,
  type App,
  type DeliverySettings,
  type MyAreas,
  type MyWaitlist,
  type ScopeType,
  type StateArea,
} from '@beautinique/shared-contracts';
import type { Document } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { actorOf, openBench, type Bench, type CallInput, type GrantScope } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

// Which places each route of logistics reaches (RT-35, SR-032, SR-035): each is asked for one place,
// Haveli in Pune in Maharashtra, by a grant of every kind and of every place around it. Which roles
// may call a route at all is identity's route-matrix.test.ts. A new route for less than the whole
// country fails here until it has its entry.

const runs = await integrationRuns('scope-matrix.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);

const MAHARASHTRA = 27;
const KARNATAKA = 29;
const PUNE = 490;
const SATARA = 491;
const BELAGAVI = 550;
const HAVELI = 4185;
const MULSHI = 4186;
const KARAD = 4187;
const KHANAPUR = 4300;
const inState = { stateCode: String(MAHARASHTRA) };
const inDistrict = { districtCode: String(PUNE) };
const inSubDistrict = { subDistrictCode: String(HAVELI) };
/** In the data of Haveli, which has it, and of Mulshi. */
const PINCODE = '411001';
const OTHER_PINCODE = '415110';

const keyOf = ({ type, id }: GrantScope) => (id === undefined ? type : `${type} ${id}`);

/** The grants that ask, by the kind and the place: `district 490`. */
const GRANTS: ReadonlyMap<string, GrantScope> = new Map(
  (
    [
      { type: 'global' },
      { type: 'national' },
      { type: 'state', id: String(MAHARASHTRA) },
      { type: 'state', id: String(KARNATAKA) },
      { type: 'district', id: String(PUNE) },
      { type: 'district', id: String(SATARA) },
      { type: 'district', id: String(BELAGAVI) },
      { type: 'subDistrict', id: String(HAVELI) },
      { type: 'subDistrict', id: String(MULSHI) },
      { type: 'subDistrict', id: String(KARAD) },
      { type: 'subDistrict', id: String(KHANAPUR) },
      // The number of one of the places above, at another level: another place.
      { type: 'state', id: String(PUNE) },
      { type: 'district', id: String(MAHARASHTRA) },
      { type: 'district', id: String(HAVELI) },
      { type: 'subDistrict', id: String(PUNE) },
      { type: 'hub', id: String(HAVELI) },
      { type: 'warehouse', id: String(PUNE) },
      { type: 'seller', id: String(HAVELI) },
      { type: 'self' },
    ] satisfies GrantScope[]
  ).map((scope) => [keyOf(scope), scope]),
);

const COUNTRY = ['global', 'national'];
const OF_THE_STATE = [...COUNTRY, `state ${String(MAHARASHTRA)}`];
const OF_THE_DISTRICT = [...OF_THE_STATE, `district ${String(PUNE)}`];
const OF_THE_SUB_DISTRICT = [...OF_THE_DISTRICT, `subDistrict ${String(HAVELI)}`];
/** A pincode is of every sub-district that its data has it in. */
const OF_THE_PINCODE = [...OF_THE_SUB_DISTRICT, `subDistrict ${String(MULSHI)}`];

/** The kinds of grant that a permission is held by; any other is a 403, as none at all. */
const HELD_BY: Partial<Record<ScopeType, readonly ScopeType[]>> = {
  state: ['global', 'national', 'state'],
  district: ['global', 'national', 'state', 'district'],
  subDistrict: ['global', 'national', 'state', 'district', 'subDistrict'],
};

type Input = CallInput | ((bench: Bench) => Promise<CallInput>);

/** A route of one place: the grants that reach it; any other that holds the permission gets a 404. */
interface OfPlace {
  reaches: readonly string[];
  input: Input;
  /** What has to be there first. */
  before?: (bench: Bench) => Promise<void>;
  /** The same place, with the id of something in another one: a 404 for everyone. */
  borrowed?: Input;
}
/** A list with no place in the call: what each grant sees of it; one that is not named sees nothing. */
interface List {
  shows: (body: unknown) => unknown;
  to: Readonly<Record<string, unknown>>;
  nothing: unknown;
}
/** The same for everyone who may ask, with why. */
interface ForAll {
  sameForAll: string;
  input: CallInput;
}
/** The asker's own: the pincodes that they wait for afterwards. */
interface Own {
  input: CallInput;
  waits: readonly string[];
}
type Entry = OfPlace | List | ForAll | Own;

const site = (name: string, pincode: string) => ({
  name,
  addressLines: ['Plot 4, Market Yard'],
  pincode,
  phone: '02024260000',
  roster: [],
});
const reason = 'Asked by the matrix of the scopes.';
const off = { on: false, reason };

/** The id of the open hub or warehouse of a place. */
const siteIn = async (bench: Bench, collection: 'hubs' | 'warehouses', place: Document) => {
  const found = await bench.db.collection(collection).findOne({ ...place, archived: false });
  if (found === null) throw new Error(`No site in ${JSON.stringify(place)}.`);
  return found._id.toHexString();
};
/** The item that a state added to its own checklist, with when it was last changed. */
const itemIn = async (bench: Bench, stateCode: number) => {
  const { body } = await bench.call('logistics.legal.get', actorIn('super-admin', 'global'), {
    params: { stateCode: String(stateCode) },
  });
  const { areas } = body as {
    areas: { items: { id: string; added: boolean; changedAt: string | null }[] }[];
  };
  const item = areas.flatMap((area) => area.items).find((one) => one.added);
  if (item === undefined) throw new Error(`No item in ${String(stateCode)}.`);
  return { itemId: item.id, seen: item.changedAt };
};
const legalFields = { status: 'applied', number: null, validUntil: null, note: null };

const deliveryChange = (route: string, params: Record<string, string>) => async (bench: Bench) => {
  const { body } = await bench.call(route, actorIn('master', 'global'), { params });
  const { version } = body as DeliverySettings;
  return {
    params,
    body: { change: { setting: 'deliveryDays', value: 2 }, version, reason },
  };
};

const MATRIX: Readonly<Record<string, Entry>> = {
  // All of India.
  'logistics.staff_plan.get': { reaches: COUNTRY, input: {} },
  'logistics.india_delivery.get': { reaches: COUNTRY, input: {} },
  'logistics.india_delivery.change': {
    reaches: COUNTRY,
    input: deliveryChange('logistics.india_delivery.get', {}),
  },

  // A state.
  'logistics.state.get': { reaches: OF_THE_STATE, input: { params: inState } },
  'logistics.state.switch': {
    reaches: OF_THE_STATE,
    input: { params: inState, body: off },
    before: (bench) =>
      bench.putSwitch({ level: 'state', code: MAHARASHTRA, state: MAHARASHTRA }, true),
  },
  'logistics.state_delivery.get': { reaches: OF_THE_STATE, input: { params: inState } },
  'logistics.state_delivery.change': {
    reaches: OF_THE_STATE,
    input: deliveryChange('logistics.state_delivery.get', inState),
  },
  'logistics.legal.get': { reaches: OF_THE_STATE, input: { params: inState } },
  'logistics.legal.add': {
    reaches: OF_THE_STATE,
    input: { params: inState, body: { districtCode: null, name: 'Labour licence' } },
  },
  'logistics.legal.change': {
    reaches: OF_THE_STATE,
    input: async (bench) => {
      const { itemId, seen } = await itemIn(bench, MAHARASHTRA);
      return { params: { ...inState, itemId }, body: { ...legalFields, seen } };
    },
    borrowed: async (bench) => {
      const { itemId, seen } = await itemIn(bench, KARNATAKA);
      return { params: { ...inState, itemId }, body: { ...legalFields, seen } };
    },
  },
  'logistics.legal.remove': {
    reaches: OF_THE_STATE,
    input: async (bench) => ({
      params: { ...inState, itemId: (await itemIn(bench, MAHARASHTRA)).itemId },
    }),
    borrowed: async (bench) => ({
      params: { ...inState, itemId: (await itemIn(bench, KARNATAKA)).itemId },
    }),
  },

  // A district.
  'logistics.district.get': { reaches: OF_THE_DISTRICT, input: { params: inDistrict } },
  'logistics.district.switch': {
    reaches: OF_THE_DISTRICT,
    input: { params: inDistrict, body: off },
    before: (bench) => bench.putSwitch({ level: 'district', code: PUNE, state: MAHARASHTRA }, true),
  },
  'logistics.district_delivery.get': { reaches: OF_THE_DISTRICT, input: { params: inDistrict } },
  'logistics.district_delivery.change': {
    reaches: OF_THE_DISTRICT,
    input: deliveryChange('logistics.district_delivery.get', inDistrict),
  },
  'logistics.warehouse.save': {
    reaches: OF_THE_DISTRICT,
    input: async (bench) => ({
      params: inDistrict,
      body: {
        ...site('Pune warehouse, moved', PINCODE),
        seen: await seenOf(bench, 'warehouses', { districtCode: PUNE }),
      },
    }),
  },
  'logistics.warehouse.archive': {
    reaches: OF_THE_DISTRICT,
    input: async (bench) => ({
      params: inDistrict,
      body: { id: await siteIn(bench, 'warehouses', { districtCode: PUNE }) },
    }),
    borrowed: async (bench) => ({
      params: inDistrict,
      body: { id: await siteIn(bench, 'warehouses', { districtCode: SATARA }) },
    }),
  },

  // A sub-district.
  'logistics.sub_district.get': { reaches: OF_THE_SUB_DISTRICT, input: { params: inSubDistrict } },
  'logistics.sub_district.switch': {
    reaches: OF_THE_SUB_DISTRICT,
    input: { params: inSubDistrict, body: off },
    before: (bench) =>
      bench.putSwitch({ level: 'subDistrict', code: HAVELI, state: MAHARASHTRA }, true),
  },
  'logistics.sub_district_delivery.get': {
    reaches: OF_THE_SUB_DISTRICT,
    input: { params: inSubDistrict },
  },
  'logistics.sub_district_delivery.change': {
    reaches: OF_THE_SUB_DISTRICT,
    input: deliveryChange('logistics.sub_district_delivery.get', inSubDistrict),
  },
  'logistics.hub.save': {
    reaches: OF_THE_SUB_DISTRICT,
    input: async (bench) => ({
      params: inSubDistrict,
      body: {
        ...site('Haveli hub, moved', PINCODE),
        seen: await seenOf(bench, 'hubs', { subDistrictCode: HAVELI }),
      },
    }),
  },
  'logistics.hub.archive': {
    reaches: OF_THE_SUB_DISTRICT,
    input: async (bench) => ({
      params: inSubDistrict,
      body: { id: await siteIn(bench, 'hubs', { subDistrictCode: HAVELI }) },
    }),
    borrowed: async (bench) => ({
      params: inSubDistrict,
      body: { id: await siteIn(bench, 'hubs', { subDistrictCode: MULSHI }) },
    }),
  },
  'logistics.pincode.list': { reaches: OF_THE_SUB_DISTRICT, input: { params: inSubDistrict } },
  'logistics.pincode.unmapped': { reaches: OF_THE_SUB_DISTRICT, input: { params: inSubDistrict } },

  // A pincode, in a state.
  'logistics.pincode.look': {
    reaches: OF_THE_PINCODE,
    input: { params: { pincode: PINCODE }, body: { stateCode: MAHARASHTRA } },
  },
  'logistics.pincode.look_again': {
    reaches: OF_THE_PINCODE,
    input: { params: { pincode: PINCODE }, body: { stateCode: MAHARASHTRA } },
  },
  'logistics.pincode.primary': {
    reaches: OF_THE_PINCODE,
    input: {
      params: { pincode: PINCODE },
      body: { stateCode: MAHARASHTRA, subDistrictCode: MULSHI, reason },
    },
  },
  'logistics.pincode.override': {
    // Satara's pincode, moved to Haveli: whoever has Haveli's district does it.
    reaches: OF_THE_DISTRICT,
    input: {
      params: { pincode: OTHER_PINCODE },
      body: { stateCode: MAHARASHTRA, subDistrictCode: HAVELI, reason },
    },
  },
  'logistics.pincode.places': {
    sameForAll: 'The public location data: which sub-districts have a pincode (D-537 rule 5).',
    input: { params: { pincode: PINCODE } },
  },

  // Lists of what is the asker's.
  'logistics.state.list': {
    shows: (body) => (body as { items: StateArea[] }).items.map((state) => state.code).sort(),
    to: {
      global: [MAHARASHTRA, KARNATAKA],
      national: [MAHARASHTRA, KARNATAKA],
      [`state ${String(MAHARASHTRA)}`]: [MAHARASHTRA],
      [`state ${String(KARNATAKA)}`]: [KARNATAKA],
    },
    nothing: [],
  },
  'logistics.area.mine': {
    shows: (body) => {
      const { wide, subDistricts } = body as MyAreas;
      return wide ? 'wide' : subDistricts.map((place) => place.code).sort();
    },
    to: {
      global: 'wide',
      national: 'wide',
      [`state ${String(MAHARASHTRA)}`]: 'wide',
      [`state ${String(KARNATAKA)}`]: 'wide',
      [`state ${String(PUNE)}`]: 'wide',
      [`district ${String(PUNE)}`]: [HAVELI, MULSHI],
      [`district ${String(SATARA)}`]: [KARAD],
      [`district ${String(BELAGAVI)}`]: [KHANAPUR],
      [`subDistrict ${String(HAVELI)}`]: [HAVELI],
      [`subDistrict ${String(MULSHI)}`]: [MULSHI],
      [`subDistrict ${String(KARAD)}`]: [KARAD],
      [`subDistrict ${String(KHANAPUR)}`]: [KHANAPUR],
    },
    nothing: [],
  },

  // A customer's own waitlist: each of the two waits for `PINCODE` before.
  'logistics.waitlist.mine': { input: {}, waits: [PINCODE] },
  'logistics.waitlist.join': {
    input: { params: { pincode: OTHER_PINCODE }, body: { stateCode: MAHARASHTRA } },
    waits: [PINCODE, OTHER_PINCODE],
  },
  'logistics.waitlist.leave': { input: { params: { pincode: PINCODE } }, waits: [] },
};

const SCOPED: readonly AnyRoute[] = LOGISTICS_ROUTES.filter(
  ({ permission }) => permission !== 'public' && !['national', 'global'].includes(permission.scope),
);

/** The app that a route is asked in: a contract has one at least. */
const appOf = (route: AnyRoute) => route.apps[0] as App;

function actorIn(app: App, key: string): Actor {
  const scope = GRANTS.get(key);
  if (scope === undefined) throw new Error(`No grant ${key}.`);
  return actorOf(app, 'test-role', scope, 'a', NOW);
}

const seenOf = async (bench: Bench, collection: 'hubs' | 'warehouses', place: Document) => {
  const found = await bench.db.collection(collection).findOne({ ...place, archived: false });
  return (found?.['updatedAt'] as Date | undefined)?.toISOString() ?? null;
};

it('RT-35: has an entry for every route of logistics for less than the whole country', () => {
  expect(Object.keys(MATRIX).sort()).toEqual(SCOPED.map((route) => route.id).sort());
});

describe.skipIf(!runs)('RT-35, SR-035: which places the routes of logistics reach', () => {
  let bench: Bench;
  let collections: string[] = [];
  /** Every record as each test begins. */
  let first: Map<string, Document[]>;

  const records = async () =>
    new Map(
      await Promise.all(
        collections.map(async (name): Promise<[string, Document[]]> => [
          name,
          await bench.db.collection(name).find().sort({ _id: 1 }).toArray(),
        ]),
      ),
    );
  const text = (of: ReadonlyMap<string, Document[]>) =>
    [...of].map(([name, list]) => `${name} ${JSON.stringify(list)}`);

  /** Puts every record back as it was. */
  async function putBack() {
    const now = await records();
    await Promise.all(
      [...first].map(async ([name, list]) => {
        if (JSON.stringify(now.get(name)) === JSON.stringify(list)) return;
        await bench.db.collection(name).deleteMany({});
        if (list.length > 0) await bench.db.collection(name).insertMany(list);
      }),
    );
  }

  beforeAll(async () => {
    bench = await openBench('scope', clock);
    await putPlaces(bench.db, NOW, {
      states: [
        [MAHARASHTRA, 'Maharashtra'],
        [KARNATAKA, 'Karnataka'],
      ],
      districts: [
        [PUNE, 'Pune', MAHARASHTRA],
        [SATARA, 'Satara', MAHARASHTRA],
        [BELAGAVI, 'Belagavi', KARNATAKA],
      ],
      subDistricts: [
        [HAVELI, 'Haveli', PUNE, MAHARASHTRA],
        [MULSHI, 'Mulshi', PUNE, MAHARASHTRA],
        [KARAD, 'Karad', SATARA, MAHARASHTRA],
        [KHANAPUR, 'Khanapur', BELAGAVI, KARNATAKA],
      ],
    });
    await bench.putPincode(
      PINCODE,
      { [MAHARASHTRA]: HAVELI },
      {
        subDistricts: [
          { code: HAVELI, villages: 5 },
          { code: MULSHI, villages: 1 },
        ],
      },
    );
    await bench.putPincode(OTHER_PINCODE, { [MAHARASHTRA]: KARAD });
    // Two sites of each kind and an item of each state: one of the place that is asked for, and one
    // of another.
    const master = actorIn('super-admin', 'global');
    for (const [subDistrictCode, name] of [
      [HAVELI, 'Haveli hub'],
      [MULSHI, 'Mulshi hub'],
    ] as const) {
      const saved = await bench.call('logistics.hub.save', actorIn('admin', 'global'), {
        params: { subDistrictCode: String(subDistrictCode) },
        body: { ...site(name, PINCODE), seen: null },
      });
      expect(saved.status, name).toBe(200);
    }
    for (const [districtCode, name, pincode] of [
      [PUNE, 'Pune warehouse', PINCODE],
      [SATARA, 'Satara warehouse', OTHER_PINCODE],
    ] as const) {
      const saved = await bench.call('logistics.warehouse.save', master, {
        params: { districtCode: String(districtCode) },
        body: { ...site(name, pincode), seen: null },
      });
      expect(saved.status, name).toBe(200);
    }
    for (const stateCode of [MAHARASHTRA, KARNATAKA]) {
      const added = await bench.call('logistics.legal.add', master, {
        params: { stateCode: String(stateCode) },
        body: { districtCode: null, name: `Trade licence ${String(stateCode)}` },
      });
      expect(added.status).toBe(201);
    }
    collections = (await bench.db.listCollections({ type: 'collection' }).toArray()).map(
      ({ name }) => name,
    );
    first = await records();
  });
  beforeEach(putBack);
  afterAll(async () => {
    await bench.close();
  });

  const inputOf = (input: Input): Promise<CallInput> =>
    typeof input === 'function' ? input(bench) : Promise.resolve(input);

  /** The grants that hold the route's permission; every other is a 403 that changes nothing. */
  async function holders(route: AnyRoute, input: CallInput): Promise<string[]> {
    if (route.permission === 'public') throw new Error(`${route.id} is public.`);
    const held = HELD_BY[route.permission.scope] ?? [];
    const own: string[] = [];
    for (const [key, { type }] of GRANTS) {
      if (held.includes(type)) {
        own.push(key);
        continue;
      }
      const answer = await bench.call(route.id, actorIn(appOf(route), key), input);
      expect(answer, key).toMatchObject({ status: 403, body: { error: { code: 'FORBIDDEN' } } });
    }
    return own;
  }

  describe.each(SCOPED.map((route): [string, AnyRoute] => [route.id, route]))('%s', (id, route) => {
    const entry = MATRIX[id];
    if (entry === undefined) return;
    const app = appOf(route);

    if ('reaches' in entry) {
      it('is for its own place alone: a 404 from any other, and nothing is changed', async () => {
        await entry.before?.(bench);
        const input = await inputOf(entry.input);
        const before = text(await records());
        for (const key of await holders(route, input)) {
          if (entry.reaches.includes(key)) continue;
          expect(await bench.call(id, actorIn(app, key), input), key).toMatchObject({
            status: 404,
            body: { error: { code: 'NOT_FOUND' } },
          });
        }
        expect(text(await records())).toEqual(before);
      });

      it.each(entry.reaches)('is reached by %s', async (key) => {
        await entry.before?.(bench);
        const answer = await bench.call(id, actorIn(app, key), await inputOf(entry.input));
        expect(answer.status, JSON.stringify(answer.body)).toBe(route.status);
      });

      const { borrowed } = entry;
      if (borrowed !== undefined) {
        it('takes no id of another place, whoever asks', async () => {
          const input = await inputOf(borrowed);
          const before = text(await records());
          for (const key of entry.reaches) {
            expect((await bench.call(id, actorIn(app, key), input)).status, key).toBe(404);
          }
          expect(text(await records())).toEqual(before);
        });
      }
    } else if ('shows' in entry) {
      it('shows each asker what is in their own places', async () => {
        const seen: Record<string, unknown> = {};
        const expected: Record<string, unknown> = {};
        for (const key of await holders(route, {})) {
          const answer = await bench.call(id, actorIn(app, key));
          expect(answer.status, key).toBe(route.status);
          seen[key] = entry.shows(answer.body);
          expected[key] = entry.to[key] ?? entry.nothing;
        }
        expect(seen).toEqual(expected);
      });
    } else if ('sameForAll' in entry) {
      it(`is the same for everyone who may ask: ${entry.sameForAll}`, async () => {
        const answers = new Set<string>();
        for (const key of await holders(route, entry.input)) {
          const answer = await bench.call(id, actorIn(app, key), entry.input);
          expect(answer.status, key).toBe(route.status);
          answers.add(JSON.stringify(answer.body));
        }
        expect(answers.size).toBe(1);
      });
    } else {
      it('is of the asker’s own account, and leaves another’s as it is', async () => {
        const waitlist = (letter: string) =>
          actorOf('customer', 'customer', { type: 'self' }, letter, NOW);
        const [other, asker] = [waitlist('b'), waitlist('c')];
        const mine = async (who: Actor) =>
          ((await bench.call('logistics.waitlist.mine', who)).body as MyWaitlist).items
            .map((item) => item.pincode)
            .sort();
        /** Every record that names the other's account: their entry, for one. */
        const theirs = async () =>
          [...(await records())]
            .flatMap(([name, list]) => list.map((record) => `${name} ${JSON.stringify(record)}`))
            .filter((line) => line.includes(other.accountId));
        // The other waits for both places, so a call that forgot the account would find theirs.
        for (const [who, pincode] of [
          [other, PINCODE],
          [other, OTHER_PINCODE],
          [asker, PINCODE],
        ] as const) {
          const joined = await bench.call('logistics.waitlist.join', who, {
            params: { pincode },
            body: { stateCode: MAHARASHTRA },
          });
          expect(joined.status).toBe(200);
        }
        const before = await theirs();
        expect(before).not.toEqual([]);

        const answer = await bench.call(id, asker, entry.input);
        expect(answer.status).toBe(route.status);
        expect(JSON.stringify(answer.body ?? null)).not.toContain(other.accountId);
        expect(await mine(asker)).toEqual([...entry.waits].sort());
        expect(await theirs()).toEqual(before);
      });

      it('is not for a grant of a place', async () => {
        for (const [key, { type }] of GRANTS) {
          if (type === 'self' || type === 'global') continue;
          const answer = await bench.call(id, actorIn(app, key), entry.input);
          expect(answer.status, key).toBe(403);
        }
      });
    }
  });
});
