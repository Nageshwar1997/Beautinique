import { OUTBOX_COLLECTION } from '@beautinique/backend-events';
import type { Actor, Scope } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { CATALOG_ROUTES, type AnyRoute } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ANDHRA,
  BRAND,
  BUSINESS,
  CONTACTS,
  gstOf,
  KERALA,
  MAHARASHTRA,
  openBench,
  ownerOf,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

// Whose things each route of catalog reaches (RT-35, SR-032, SR-034): a seller asks it while another
// seller has the same things, in the same state. Which roles may call a route at all is identity's
// route-matrix.test.ts. A new route for less than the whole country fails here until it has its entry.

const runs = await integrationRuns('scope-matrix.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const SELLER = sellerOf('a', NOW);
const OTHER = sellerOf('b', NOW);

/** What a route is asked with, and as whom: an approved seller has a grant of their store (D-553). */
type Input = { params?: Record<string, string>; body?: unknown; as?: Actor };

/** What each of the two has: no GSTIN is of both, and the other's words are in no one else's answer. */
const PARTS = new Map([
  [SELLER.accountId, { business: BUSINESS, brand: BRAND, gst: gstOf(MAHARASHTRA) }],
  [
    OTHER.accountId,
    {
      business: { ...BUSINESS, name: 'Meghna Botanics LLP' },
      brand: { ...BRAND, name: 'Meghna' },
      gst: gstOf(ANDHRA),
    },
  ],
]);

/** Brings a seller to where the route has something to do, and gives what it is asked with then. */
type Ready = (bench: Bench, who: Actor) => Promise<Input>;

const started: Ready = async (bench, who) => {
  expect((await bench.call('catalog.application.start', who)).status).toBe(200);
  return {};
};
const section =
  (value: unknown): Ready =>
  async (bench, who) => {
    await started(bench, who);
    return { body: { version: 0, value } };
  };
const upload: Ready = async (bench, who) => {
  await started(bench, who);
  return { body: { kind: 'pan', stateCode: null, type: 'pdf', bytes: 2_000 } };
};
const uploaded: Ready = async (bench, who) => {
  const signed = await bench.call('catalog.document.upload', who, await upload(bench, who));
  const { documentId } = signed.body as { documentId: string };
  const file = bench.files.get(documentId);
  if (file === undefined) throw new Error('The upload left no file.');
  file.state = 'ready';
  return { params: { documentId } };
};
const document: Ready = async (bench, who) => {
  await started(bench, who);
  return { params: { documentId: await bench.add(who, 'pan') } };
};
const filled: Ready = async (bench, who) => {
  const { version } = await bench.fill(who, PARTS.get(who.accountId));
  return { body: { version } };
};

const rejected: Ready = async (bench, who) => {
  const { id, version } = await bench.sent(who, PARTS.get(who.accountId));
  const answer = await bench.call('catalog.seller.reject', staffOf('f', NOW), {
    params: { applicationId: id },
    body: { version, problems: [{ section: 'brand', reason: 'proofExpired', note: null }] },
  });
  expect(answer.status).toBe(200);
  return { body: { version: version + 1, text: 'The proof is of 2027.' } };
};
const appealed: Ready = async (bench, who) => {
  const input = await rejected(bench, who);
  expect((await bench.call('catalog.appeal.send', who, input)).status).toBe(200);
  return {};
};

/** The one state that neither of the two has, with a GSTIN of each for it. */
const NEW_STATE = { params: { stateCode: String(KERALA) } };
const NEW_GSTINS = new Map([
  [SELLER.accountId, gstOf(KERALA).registrations[0]?.gstin],
  [OTHER.accountId, '32DUMMY0001Z1ZB'],
]);
const NEW_CONTACTS = {
  ...CONTACTS,
  customerCare: { email: 'help@kavya.example', phone: '02024260001' },
};
const approved: Ready = async (bench, who) => {
  const letter = who.accountId[0] ?? '';
  const { owner } = await bench.store(letter, PARTS.get(who.accountId));
  return { as: owner };
};
const newState: Ready = async (bench, who) => ({
  ...NEW_STATE,
  ...(await approved(bench, who)),
  body: { type: 'pdf', bytes: 2_000 },
});
const newDocument: Ready = async (bench, who) => {
  const input = await newState(bench, who);
  const signed = await bench.call('catalog.store_state.upload', input.as ?? who, input);
  const { documentId } = signed.body as { documentId: string };
  const file = bench.files.get(documentId);
  if (file === undefined) throw new Error('The upload left no file.');
  file.state = 'ready';
  return { as: input.as ?? who, params: { ...NEW_STATE.params, documentId } };
};
const certified: Ready = async (bench, who) => {
  const { as = who } = await approved(bench, who);
  await bench.certify(as, KERALA);
  return { ...NEW_STATE, as, body: { version: 1, gstin: NEW_GSTINS.get(who.accountId) } };
};
const stateSent: Ready = async (bench, who) => {
  const input = await certified(bench, who);
  const answer = await bench.call('catalog.store_state.send', input.as ?? who, input);
  expect(answer.code).toBeUndefined();
  return { ...NEW_STATE, as: input.as ?? who };
};

const MATRIX: Readonly<Record<string, Ready>> = {
  'catalog.application.mine': started,
  'catalog.application.options': started,
  'catalog.application.start': () => Promise.resolve({}),
  'catalog.application.business': section(BUSINESS),
  'catalog.application.brand': section(BRAND),
  'catalog.application.gst': section(gstOf(MAHARASHTRA)),
  'catalog.application.contacts': section(CONTACTS),
  'catalog.application.send': filled,
  'catalog.application.take_back': async (bench, who) => {
    await bench.sent(who, PARTS.get(who.accountId));
    return {};
  },
  'catalog.document.upload': upload,
  'catalog.document.add': uploaded,
  'catalog.document.link': document,
  'catalog.document.remove': document,
  'catalog.appeal.send': rejected,
  'catalog.appeal.take_back': appealed,
  'catalog.store.mine': approved,
  'catalog.store_contacts.mine': approved,
  'catalog.store_contacts.change': async (bench, who) => ({
    ...(await approved(bench, who)),
    body: { version: 1, value: NEW_CONTACTS },
  }),
  'catalog.store_state.upload': newState,
  'catalog.store_state.document': newDocument,
  'catalog.store_state.send': certified,
  'catalog.store_state.take_back': stateSent,
};

const readyFor = (id: string): Ready => {
  const ready = MATRIX[id];
  if (ready === undefined) throw new Error(`The matrix has no entry for ${id}.`);
  return ready;
};

/** What a seller may ask before they have an application. */
const BEFORE_THE_START: ReadonlySet<string> = new Set([
  'catalog.application.mine',
  'catalog.application.options',
  'catalog.application.start',
]);

const SCOPED: readonly AnyRoute[] = CATALOG_ROUTES.filter(
  ({ permission }) => permission !== 'public' && !['national', 'global'].includes(permission.scope),
);

const scopeOf = ({ permission }: AnyRoute) => permission !== 'public' && permission.scope;

it('RT-35: has an entry for every route of catalog for less than the whole country', () => {
  expect(Object.keys(MATRIX).sort()).toEqual(SCOPED.map((route) => route.id).sort());
  // The application is of the account, and the store of an approved one is the grant's.
  expect(new Set(SCOPED.map(scopeOf))).toEqual(new Set(['self', 'seller']));
});

describe.skipIf(!runs)('RT-35, SR-034: whose things the routes of catalog reach', () => {
  let bench: Bench;
  let collections: string[] = [];

  beforeAll(async () => {
    bench = await openBench('scope', clock);
    // One state is of neither seller, and can be added to the store of both.
    for (const state of bench.others.states) state.warehouse = true;
    collections = (await bench.db.listCollections({ type: 'collection' }).toArray()).map(
      ({ name }) => name,
    );
  });
  beforeEach(async () => {
    await Promise.all(collections.map((name) => bench.db.collection(name).deleteMany({})));
    bench.files.clear();
    // Each has agreed to the notice, which the start asks for.
    bench.others.notice.add(SELLER.accountId).add(OTHER.accountId);
    bench.others.agreed.clear();
  });
  afterAll(async () => {
    await bench.close();
  });

  /** An event's delivery goes on by itself meanwhile: of an event, what it says is what is compared. */
  const fieldsOf = (name: string) => (name === OUTBOX_COLLECTION ? { payload: 1 } : {});
  /** Every record and file that names the other seller, or a thing of theirs. */
  async function theirs(marks: readonly string[]): Promise<string[]> {
    const files = [...bench.files].map((file) => `file ${JSON.stringify(file)}`);
    const records = await Promise.all(
      collections.map(async (name) =>
        (
          await bench.db
            .collection(name)
            .find({}, { projection: fieldsOf(name) })
            .toArray()
        ).map((record) => `${name} ${JSON.stringify(record)}`),
      ),
    );
    return [...files, ...records.flat()]
      .filter((text) => marks.some((mark) => text.includes(mark)))
      .sort();
  }

  /** The other seller, as ready for the route as the asker, first in every collection. */
  async function other(route: AnyRoute) {
    const input = await readyFor(route.id)(bench, OTHER);
    if (scopeOf(route) === 'self') await started(bench, OTHER);
    const { id } = await bench.read(OTHER);
    // What names a thing of theirs: a state is of everybody.
    const ids = Object.entries(input.params ?? {}).filter(([name]) => name !== 'stateCode');
    const store = input.as?.grants.find(({ scope }) => scope.type === 'seller')?.scope.id;
    const marks = [
      OTHER.accountId,
      id,
      'Meghna',
      ...ids.map(([, value]) => value),
      ...(store === undefined ? [] : [store]),
    ];
    return { input, marks, before: await theirs(marks) };
  }

  describe.each(SCOPED.map((route): [string, AnyRoute] => [route.id, route]))('%s', (id, route) => {
    it('reaches the asker’s own, and leaves the other seller’s as it is', async () => {
      const { marks, before } = await other(route);
      const input = await readyFor(id)(bench, SELLER);
      const answer = await bench.call(id, input.as ?? SELLER, input);
      expect(answer.code).toBeUndefined();
      expect(answer.status).toBe(route.status);
      for (const mark of marks) expect(JSON.stringify(answer.body)).not.toContain(mark);
      expect(await theirs(marks)).toEqual(before);
    });

    it('has nothing for a seller who has nothing', async () => {
      const { input, marks, before } = await other(route);
      // Of a store that is none: an id that no seller has.
      const nobody = scopeOf(route) === 'seller' ? ownerOf('a', NOW, 'f'.repeat(24)) : SELLER;
      const answer = await bench.call(id, nobody, input);
      expect(answer.status).toBe(BEFORE_THE_START.has(id) ? route.status : 404);
      for (const mark of marks) expect(JSON.stringify(answer.body)).not.toContain(mark);
      expect(await theirs(marks)).toEqual(before);
    });

    // The id is in the path: the asker has as much, so only the filter by owner says no.
    if (route.path.includes(':documentId')) {
      it('answers 404 for the other seller’s', async () => {
        const { input, marks, before } = await other(route);
        const own = scopeOf(route) === 'seller' ? approved : started;
        const { as = SELLER } = await own(bench, SELLER);
        expect(await bench.call(id, as, input)).toMatchObject({
          status: 404,
          code: 'NOT_FOUND',
        });
        expect(await theirs(marks)).toEqual(before);
      });
    }

    it('is not for a grant of a place, or of the other kind', async () => {
      const asker = scopeOf(route) === 'seller' ? ownerOf('a', NOW, 'f'.repeat(24)) : SELLER;
      const places: Scope[] = [
        scopeOf(route) === 'seller' ? { type: 'self' } : { type: 'seller', id: SELLER.accountId },
        { type: 'state', id: '27' },
        { type: 'district', id: '490' },
        { type: 'subDistrict', id: '4185' },
        { type: 'hub', id: 'h1' },
        { type: 'warehouse', id: 'w1' },
        { type: 'national' },
      ];
      for (const scope of places) {
        const actor = { ...asker, grants: asker.grants.map((grant) => ({ ...grant, scope })) };
        expect(await bench.call(id, actor), scope.type).toMatchObject({
          status: 403,
          code: 'FORBIDDEN',
        });
      }
    });
  });
});
