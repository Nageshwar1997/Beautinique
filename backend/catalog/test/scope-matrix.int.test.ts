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
  MAHARASHTRA,
  openBench,
  sellerOf,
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

type Input = { params?: Record<string, string>; body?: unknown };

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

it('RT-35: has an entry for every route of catalog for less than the whole country', () => {
  expect(Object.keys(MATRIX).sort()).toEqual(SCOPED.map((route) => route.id).sort());
  // All of them are for what is the seller's own.
  expect(
    new Set(SCOPED.map((route) => route.permission !== 'public' && route.permission.scope)),
  ).toEqual(new Set(['self']));
});

describe.skipIf(!runs)('RT-35, SR-034: whose things the routes of catalog reach', () => {
  let bench: Bench;
  let collections: string[] = [];

  beforeAll(async () => {
    bench = await openBench('scope', clock);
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
    await started(bench, OTHER);
    const { id } = await bench.read(OTHER);
    const marks = [OTHER.accountId, id, 'Meghna', ...Object.values(input.params ?? {})];
    return { input, marks, before: await theirs(marks) };
  }

  describe.each(SCOPED.map((route): [string, AnyRoute] => [route.id, route]))('%s', (id, route) => {
    it('reaches the asker’s own, and leaves the other seller’s as it is', async () => {
      const { marks, before } = await other(route);
      const answer = await bench.call(id, SELLER, await readyFor(id)(bench, SELLER));
      expect(answer.code).toBeUndefined();
      expect(answer.status).toBe(route.status);
      for (const mark of marks) expect(JSON.stringify(answer.body)).not.toContain(mark);
      expect(await theirs(marks)).toEqual(before);
    });

    it('has nothing for a seller who has nothing', async () => {
      const { input, marks, before } = await other(route);
      const answer = await bench.call(id, SELLER, input);
      expect(answer.status).toBe(BEFORE_THE_START.has(id) ? route.status : 404);
      for (const mark of marks) expect(JSON.stringify(answer.body)).not.toContain(mark);
      expect(await theirs(marks)).toEqual(before);
    });

    // The id is in the path: the asker has an application, so only the filter by owner says no.
    if (route.params !== undefined) {
      it('answers 404 for the other seller’s', async () => {
        const { input, marks, before } = await other(route);
        await started(bench, SELLER);
        expect(await bench.call(id, SELLER, input)).toMatchObject({
          status: 404,
          code: 'NOT_FOUND',
        });
        expect(await theirs(marks)).toEqual(before);
      });
    }

    it('is not for a grant of a place', async () => {
      const places: Scope[] = [
        { type: 'seller', id: SELLER.accountId },
        { type: 'state', id: '27' },
        { type: 'district', id: '490' },
        { type: 'subDistrict', id: '4185' },
        { type: 'hub', id: 'h1' },
        { type: 'warehouse', id: 'w1' },
        { type: 'national' },
      ];
      for (const scope of places) {
        const actor = { ...SELLER, grants: SELLER.grants.map((grant) => ({ ...grant, scope })) };
        expect(await bench.call(id, actor), scope.type).toMatchObject({
          status: 403,
          code: 'FORBIDDEN',
        });
      }
    });
  });
});
