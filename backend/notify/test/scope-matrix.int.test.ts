import { randomUUID } from 'node:crypto';

import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import {
  createServerKit,
  type Actor,
  type Registration,
  type Scope,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { NOTIFY_ROUTES, notifyPermissions, type AnyRoute } from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { object, string } from 'zod';

import { notifyCollections } from '../src/collections.ts';
import { createInbox, DEFAULT_INBOX_DAYS } from '../src/inbox/inbox.ts';
import type { InboxTemplate } from '../src/inbox/templates.ts';
import { createPersonDevices } from '../src/push/person-devices.ts';
import { notifyRegistrations, type NotifyRoutesOptions } from '../src/routes.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { memoryLogger, subscriptionOf } from './utils/fakes.ts';

// Whose things each route of notify reaches (RT-35, SR-032, SR-033): one person asks it while
// another has the same things. Which roles may call a route at all is identity's
// route-matrix.test.ts. A new route for less than the whole country fails here until it has its entry.

const runs = await integrationRuns('scope-matrix.int.test.ts', [MONGO_PORT]);
const clock = createFakeClock(new Date('2026-12-30T06:00:00.000Z'));

const TEMPLATE: InboxTemplate = {
  id: 'order@1',
  params: object({ of: string() }),
  render: ({ params }) => ({ title: `Order of ${String(params['of'])}`, body: 'On its way.' }),
};

const personOf = (name: string, scope: Scope): Actor => ({
  accountId: `acc-${name}`,
  personId: `per-${name}`,
  app: 'customer',
  sessionId: `ses-${name}`,
  // One browser for everyone, as at home: the news there is still each account's own.
  deviceId: 'dev-of-the-home',
  authenticator: true,
  grants: [notifyPermissions.inboxRead, notifyPermissions.pushManage].map((permission) => ({
    role: 'test-role',
    permission: permission.name,
    scope,
  })),
});
const OTHER = personOf('meghna', { type: 'self' });

interface Entry {
  /** What the route is asked with, of a person whose oldest inbox item has this id. */
  input: (itemId: string, name: string) => { params?: Record<string, string>; body?: unknown };
  /** What the asker has afterwards: unread items, and whether this browser gets the news. */
  after: { unread: number; on: boolean };
}
const nothing = () => ({});

// Each person begins with two unread items, and with the news on in their browser.
const MATRIX: Readonly<Record<string, Entry>> = {
  'notify.inbox.list': { input: nothing, after: { unread: 2, on: true } },
  'notify.inbox.unread_count': { input: nothing, after: { unread: 2, on: true } },
  'notify.inbox.mark_read': {
    input: (id) => ({ params: { id } }),
    after: { unread: 1, on: true },
  },
  'notify.inbox.mark_all_read': { input: nothing, after: { unread: 0, on: true } },
  'notify.push.get': { input: nothing, after: { unread: 2, on: true } },
  'notify.push.subscribe': {
    input: (_id, name) => {
      const { endpoint, p256dh, auth } = subscriptionOf(`${name}-again`);
      return { body: { endpoint, keys: { p256dh, auth } } };
    },
    after: { unread: 2, on: true },
  },
  'notify.push.unsubscribe': { input: nothing, after: { unread: 2, on: false } },
};

const entryOf = (id: string): Entry => {
  const entry = MATRIX[id];
  if (entry === undefined) throw new Error(`The matrix has no entry for ${id}.`);
  return entry;
};

const SCOPED: readonly AnyRoute[] = NOTIFY_ROUTES.filter(
  ({ permission }) => permission !== 'public' && !['national', 'global'].includes(permission.scope),
);

it('RT-35: has an entry for every route of notify for less than the whole country', () => {
  expect(Object.keys(MATRIX).sort()).toEqual(SCOPED.map((route) => route.id).sort());
});

describe.skipIf(!runs)('RT-35, SR-033: whose things the routes of notify reach', () => {
  const dbName = `bq_test_notify_scope_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;
  let db: Db;
  let inbox: ReturnType<typeof createInbox>;
  let devices: ReturnType<typeof createPersonDevices>;
  let registrations: Registration[];
  let collections: string[] = [];

  beforeAll(async () => {
    client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-notify-scope', maxPoolSize: 3 });
    db = client.db(dbName);
    await releaseSchema(db, notifyCollections, { clock, owner: 'test-scope' });
    await holdTtls(db);
    collections = (await db.listCollections({ type: 'collection' }).toArray()).map(
      ({ name }) => name,
    );
    const logger = memoryLogger();
    inbox = createInbox({
      db,
      clock,
      templates: new Map([[TEMPLATE.id, TEMPLATE]]),
      days: () => DEFAULT_INBOX_DAYS,
      logger,
    });
    devices = createPersonDevices({ db, clock, liveSessions: (ids) => Promise.resolve(ids) });
    registrations = notifyRegistrations({
      kit: createServerKit({ clock, logger, actorOf: () => undefined }),
      inbox,
      personDevices: devices,
      publicKey: 'public-key',
      clock,
      // What only the routes of the owner's boxes and alerts ask: none is of this matrix.
      ...({} as Pick<NotifyRoutesOptions, 'devices' | 'otherDevices' | 'testDevice' | 'alertDays'>),
    });
  });
  beforeEach(async () => {
    for (const name of ['inbox', 'push_subscriptions']) await db.collection(name).deleteMany({});
  });
  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  const call = async (
    id: string,
    actor: Actor,
    input: { params?: Record<string, string>; body?: unknown } = {},
  ) => {
    const registration = registrations.find((one) => one.route.id === id);
    if (registration === undefined) throw new Error(`No route ${id}.`);
    return registration.run({
      params: input.params ?? {},
      query: {},
      body: input.body,
      headers: {},
      requestId: 'req-scope',
      actor,
    });
  };

  /** Gives a person their two items and their browser: the older item's id. */
  async function settle({ accountId, deviceId, sessionId }: Actor): Promise<string> {
    const item = { accountId, app: 'customer' as const, template: TEMPLATE.id };
    const id = await inbox.addForAccount({ ...item, params: { of: accountId } });
    await inbox.addForAccount({ ...item, params: { of: accountId } });
    await devices.subscribe({ accountId, deviceId, sessionId }, subscriptionOf(accountId));
    return id;
  }

  /** Every record that names the other person. */
  async function theirs(): Promise<string[]> {
    const found = await Promise.all(
      collections.map(async (name) =>
        (await db.collection(name).find().toArray()).map(
          (record) => `${name} ${JSON.stringify(record)}`,
        ),
      ),
    );
    return found
      .flat()
      .filter((text) => text.includes('meghna'))
      .sort();
  }

  // Master's grants are of all of India: an inbox is still its account's own.
  const ASKERS: [string, Actor][] = (['self', 'global'] as const).map((type) => [
    type,
    personOf('asha', { type }),
  ]);

  describe.each(SCOPED.map((route): [string, AnyRoute] => [route.id, route]))('%s', (id, route) => {
    it.each(ASKERS)(
      'reaches the asker’s own (%s), and leaves the other person’s as it is',
      async (_scope, asker) => {
        const { input, after } = entryOf(id);
        // The other's come first, as the first that a query with no owner would find.
        await settle(OTHER);
        const own = await settle(asker);
        const before = await theirs();
        expect(before).toHaveLength(3);

        const answer = await call(id, asker, input(own, 'asha'));
        expect(answer.status).toBe(route.status);
        expect(JSON.stringify(answer.body ?? null)).not.toContain('meghna');
        expect(await theirs()).toEqual(before);
        expect({
          unread: await inbox.unreadCount({ kind: 'account', accountId: asker.accountId }),
          on: await devices.isOn(asker),
        }).toEqual(after);
      },
    );

    it('answers of the asker alone when they have nothing', async () => {
      const theirItem = await settle(OTHER);
      const before = await theirs();
      const [, asker] = ASKERS[0] as [string, Actor];
      const answer = await call(id, asker, entryOf(id).input(theirItem, 'asha'));
      // An id of the other's is not there (SR-033).
      expect(answer.status).toBe(route.params === undefined ? route.status : 404);
      expect(answer.body ?? {}).not.toMatchObject({ unread: 2 });
      expect(answer.body ?? {}).not.toMatchObject({ on: true });
      expect(JSON.stringify(answer.body ?? null)).not.toContain('meghna');
      expect(await theirs()).toEqual(before);
    });

    it('is not for a grant of a place', async () => {
      const places: Scope[] = [
        { type: 'seller', id: 's1' },
        { type: 'state', id: '27' },
        { type: 'district', id: '490' },
        { type: 'subDistrict', id: '4185' },
        { type: 'hub', id: 'h1' },
        { type: 'warehouse', id: 'w1' },
        { type: 'national' },
      ];
      for (const scope of places) {
        expect((await call(id, personOf('asha', scope))).status, scope.type).toBe(403);
      }
    });
  });
});
