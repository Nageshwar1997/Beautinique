import { randomUUID } from 'node:crypto';

import { createMongoClient, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import {
  createServerKit,
  serviceUnavailable,
  type Actor,
  type Registration,
} from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { auditPermissions, auditRoutes } from '@beautinique/shared-contracts';
import { MongoClient, type CommandStartedEvent, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { createChain, type Chain, type DayAnchor } from '../src/chain.ts';
import { AUDIT_ENTRIES, SECURITY_EVENTS } from '../src/collections.ts';
import { entryOfDenied, withHash, type AuditEntry } from '../src/entries.ts';
import { createReader } from '../src/read.ts';
import { releaseAuditSchema } from '../src/release.ts';
import { auditRegistrations } from '../src/routes.ts';
import { deniedCall, memoryLogger } from './utils/fixtures.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('routes.int.test.ts');
const clock = createFakeClock(new Date('2026-12-03T06:00:00.000Z'));

const OWNER: Actor = {
  accountId: 'owner-1',
  personId: 'per-owner',
  app: 'master',
  sessionId: 'ses-owner',
  deviceId: 'dev-owner',
  authenticator: true,
  stepUpUntil: clock.now().getTime() + 10 * 60_000,
  grants: Object.values(auditPermissions).map((permission) => ({
    role: 'owner',
    permission: permission.name,
    scope: { type: 'global' as const },
  })),
};

// The IST day 2 Dec 2026, and 20 Oct 2026, as windows of UTC time.
const DEC_2 = { from: '2026-12-01T18:30:00.000Z', to: '2026-12-02T18:30:00.000Z' };
const OCT_20 = { from: '2026-10-19T18:30:00.000Z', to: '2026-10-20T18:30:00.000Z' };
// The IST days 15 Oct to 5 Nov: before the chain's first day, its chunk days, and 3 to 5 Nov.
const OCT_15_TO_NOV_5 = { from: '2026-10-14T18:30:00.000Z', to: '2026-11-05T18:30:00.000Z' };

interface Answer {
  status: number;
  body: {
    items: Readonly<Record<string, unknown>>[];
    next: string | null;
    lostDays?: string[];
    error?: unknown;
  };
}

describe.skipIf(!runs)("audit's routes on the real MongoDB (D-486 rule 9, D-487)", () => {
  const dbName = `bq_test_audit_routes_${randomUUID().slice(0, 8)}`;
  let admin: MongoClient;
  let db: Db;
  let chain: Chain;
  let registrations: Registration[];
  let failWrites = false;
  let requests = 0;

  const entries = () => db.collection(AUDIT_ENTRIES);
  const put = (recordedAt: string, change: Parameters<typeof deniedCall>[0] = {}) =>
    entries().insertOne(withHash(entryOfDenied(deniedCall(change), new Date(recordedAt))));

  const call = async (
    routeId: string,
    query: Readonly<Record<string, string>>,
    actor: Actor | 'none' = OWNER,
  ): Promise<Answer & { requestId: string }> => {
    requests += 1;
    const requestId = `req-read-${String(requests)}`;
    const registration = registrations.find((one) => one.route.id === routeId);
    const answer = await registration?.run({
      params: {},
      query,
      body: undefined,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (owner)' },
      requestId,
      actor: actor === 'none' ? undefined : actor,
    });
    return { ...(answer as unknown as Answer), requestId };
  };
  const reason = 'checking the refunds of 2 Dec';

  beforeAll(async () => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-audit-routes', maxPoolSize: 3 });
    await releaseAuditSchema(
      { where: 'development', uri: MONGO_URI, dbName },
      { clock, owner: 'test' },
    );
    db = admin.db(dbName);
    // 20 Oct is past its TTL by the wall clock: only this file takes its entries.
    await holdTtls(db);
    const anchors = new Map<string, DayAnchor>();
    chain = createChain({
      db,
      clock,
      anchors: {
        put: (anchor) => {
          anchors.set(anchor.day, anchor);
          return Promise.resolve();
        },
        range: () => Promise.resolve([...anchors.values()]),
      },
      alert: () => Promise.resolve(),
      logger: memoryLogger(),
    });
    const kit = createServerKit({ clock, logger: memoryLogger(), actorOf: () => undefined });
    registrations = auditRegistrations({
      kit,
      reader: createReader({ db, clock }),
      clock,
      writeEntry: async (entry: AuditEntry) => {
        if (failWrites) throw serviceUnavailable(30);
        await entries().insertOne(withHash(entry));
      },
      requestLines: () => Promise.resolve({ items: [], next: null }),
    });

    // 20 Oct: three entries that will be only in their chunk; 2 Dec: 60 entries, a second apart.
    for (const [n, accountId] of ['acc-a', 'acc-b', 'acc-a'].entries()) {
      await put(`2026-10-20T0${String(n + 1)}:00:00.000Z`, {
        requestId: `req-old-${String(n)}`,
        actor: { accountId, personId: 'per-x', app: 'customer', sessionId: 'ses-x' },
      });
    }
    const start = new Date('2026-12-02T03:00:00.000Z').getTime();
    await entries().insertMany(
      Array.from({ length: 60 }, (_, n) =>
        withHash(
          entryOfDenied(
            deniedCall({ requestId: `req-dec-${String(n)}`, routeId: 'commerce.order.list' }),
            new Date(start + n * 1_000),
          ),
        ),
      ),
    );
    await chain.close('2026-12-02');
    expect(await chain.chunk('2026-12-02')).toContain('2026-10-20');
    // The TTL has taken 20 Oct's entries: they are only in its chunk now.
    expect((await entries().deleteMany({ requestId: /^req-old-/ })).deletedCount).toBe(3);
  });

  afterAll(async () => {
    await admin.db(dbName).dropDatabase();
    await admin.close();
  });

  test('no actor is a 401, and no fresh step-up a 403; nothing is read or written', async () => {
    const before = await entries().countDocuments();
    expect((await call('audit.entries.list', { reason, ...DEC_2 }, 'none')).status).toBe(401);
    const stale = { ...OWNER, stepUpUntil: clock.now().getTime() };
    expect((await call('audit.entries.list', { reason, ...DEC_2 }, stale)).status).toBe(403);
    expect(await entries().countDocuments()).toBe(before);
  });

  test.each([
    [{}, 'query.from', 'from and to are required.'],
    [{ from: DEC_2.from }, 'query.to', 'from and to go together.'],
    [{ to: DEC_2.to }, 'query.from', 'from and to go together.'],
    [{ from: DEC_2.to, to: DEC_2.from }, 'query.to', 'to is after from.'],
    [
      { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.001Z' },
      'query.to',
      'The window is 31 days or less.',
    ],
  ])(
    'D-487: a read needs a window of 31 days at most, or a request id: %j',
    async (window, path, message) => {
      const before = await entries().countDocuments();
      const answer = await call('audit.entries.list', { reason, ...window });
      expect(answer.status).toBe(400);
      expect(answer.body.error).toMatchObject({
        code: 'VALIDATION_FAILED',
        details: { issues: [{ path, message }] },
      });
      expect(await entries().countDocuments()).toBe(before);
    },
  );

  test('a page is the newest 50, and the next page goes on from its cursor', async () => {
    const first = await call('audit.entries.list', { reason, ...DEC_2 });
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(50);
    expect(first.body.items[0]).toMatchObject({
      requestId: 'req-dec-59',
      result: 'denied',
      recordedAt: '2026-12-02T03:00:59.000Z',
    });
    expect(first.body.items[0]?.['contentHash']).toMatch(/^[0-9a-f]{64}$/);

    const second = await call('audit.entries.list', {
      reason,
      ...DEC_2,
      cursor: first.body.next as string,
    });
    expect(second.body.items.map((item) => item['requestId'])).toEqual(
      Array.from({ length: 10 }, (_, n) => `req-dec-${String(9 - n)}`),
    );
    expect(second.body.next).toBeNull();
  });

  test('ST-4: a day whose entries are gone is read from its chunk, with the filters', async () => {
    const all = await call('audit.entries.list', { reason, ...OCT_20 });
    expect(all.body.items.map((item) => item['requestId'])).toEqual([
      'req-old-2',
      'req-old-1',
      'req-old-0',
    ]);
    const one = await call('audit.entries.list', { reason, ...OCT_20, accountId: 'acc-a' });
    expect(one.body.items.map((item) => item['requestId'])).toEqual(['req-old-2', 'req-old-0']);

    // A window across the chunk days and the days still in the entries.
    const wide = { from: '2026-10-20T00:00:00.000Z', to: '2026-11-20T00:00:00.000Z' };
    const page = await call('audit.entries.list', { reason, ...wide });
    expect(page.body.items).toHaveLength(3);
    // Its days with no chunk still have their entries: none is lost.
    expect(page.body.lostDays).toEqual([]);
  });

  test('a day whose chunk is broken or gone is in lostDays, or read from its entries while they are kept; the rest is read', async () => {
    const chunks = db.collection('audit_chunks');
    const part = await chunks.findOne({ day: '2026-10-20', part: 0 });
    if (part === null) throw new Error('20 October has no chunk.');
    const wide = { from: new Date(OCT_15_TO_NOV_5.from), to: new Date(OCT_15_TO_NOV_5.to) };
    const at = (now: string) =>
      createReader({ db, clock: createFakeClock(new Date(now)) }).entries({}, wide, undefined);
    await put('2026-10-19T03:00:00.000Z', { requestId: 'req-day-before' });
    await put('2026-10-20T03:00:00.000Z', { requestId: 'req-still-kept' });
    try {
      for (const breakIt of [
        () => chunks.updateOne({ _id: part._id }, { $set: { sha256: '0'.repeat(64) } }),
        () => chunks.deleteOne({ _id: part._id }),
      ]) {
        await breakIt();
        // Its entries are past the TTL's edge: the day is named with the other lost ones.
        const gone = await at('2027-01-10T06:00:00.000Z');
        expect(gone.items.map((item) => item.requestId)).toEqual(['req-day-before']);
        expect(gone.lostDays).toEqual(['2026-11-05', '2026-11-04', '2026-11-03', '2026-10-20']);
        // They are still kept: nothing is lost.
        const kept = await at('2026-11-25T06:00:00.000Z');
        expect(kept.items.map((item) => item.requestId)).toEqual([
          'req-still-kept',
          'req-day-before',
        ]);
        expect(kept.lostDays).toEqual([]);
      }
      expect((await call('audit.entries.list', { reason, ...OCT_20 })).status).toBe(200);
    } finally {
      await chunks.replaceOne({ _id: part._id }, part, { upsert: true });
      await entries().deleteMany({ requestId: { $in: ['req-day-before', 'req-still-kept'] } });
    }
  });

  test('a day the TTL took before its chunk is in lostDays; a day before the chain is not', async () => {
    // 10 Jan 2027, the chunk job not run since 2 Dec: 3 to 5 Nov are past the TTL with no chunk.
    const later = createReader({
      db,
      clock: createFakeClock(new Date('2027-01-10T06:00:00.000Z')),
    });
    const window = { from: new Date(OCT_15_TO_NOV_5.from), to: new Date(OCT_15_TO_NOV_5.to) };
    const page = await later.entries({}, window, undefined);
    expect(page.items.map((item) => item.requestId)).toEqual([
      'req-old-2',
      'req-old-1',
      'req-old-0',
    ]);
    expect(page.lostDays).toEqual(['2026-11-05', '2026-11-04', '2026-11-03']);
    // Every page of the window says it.
    const filtered = await later.entries({ accountId: 'acc-b' }, window, undefined);
    expect(filtered.lostDays).toEqual(page.lostDays);
    // One request has no window: the entries still kept, and no day.
    expect(
      (await later.entries({ requestId: 'req-dec-7' }, undefined, undefined)).lostDays,
    ).toEqual([]);
  });

  test("every read of a page has a request's time on the server, a chunk's too (docs/ARCHITECTURE.md §10.2 rule 3)", async () => {
    const watched = new MongoClient(MONGO_URI, {
      appName: 'bq-test-audit-watched',
      ignoreUndefined: true,
      monitorCommands: true,
    });
    const reads = new Set<string>();
    watched.on('commandStarted', ({ commandName, command }: CommandStartedEvent) => {
      if (commandName !== 'find') return;
      reads.add(`${String(command['find'])} ${String(command['maxTimeMS'])}`);
    });
    try {
      const reader = createReader({ db: watched.db(dbName), clock });
      const wide = { from: new Date(OCT_20.from), to: new Date(DEC_2.to) };
      // A filter that leaves out December's many: the page goes on to the chunk of October.
      const page = await reader.entries({ accountId: 'acc-b' }, wide, undefined);
      expect(page.items.map((item) => item.requestId)).toContain('req-old-1');
      const ms = String(QUERY_MAX_TIME_MS);
      expect([...reads].sort()).toEqual([
        `audit_chunks ${ms}`,
        `audit_days ${ms}`,
        `audit_entries ${ms}`,
      ]);
    } finally {
      await watched.close();
    }
  });

  test('a request id alone finds its entries that are still kept', async () => {
    const found = await call('audit.entries.list', { reason, requestId: 'req-dec-7' });
    expect(found.body.items.map((item) => item['requestId'])).toEqual(['req-dec-7']);
    const old = await call('audit.entries.list', { reason, requestId: 'req-old-1' });
    expect(old.body.items).toEqual([]);
  });

  test('D-487: every read is its own entry: who, why, and the filters by name only', async () => {
    const { requestId } = await call('audit.entries.list', {
      reason: '  checking one order  ',
      ...DEC_2,
      action: 'commerce.order.list',
    });
    const [entry] = await entries().find({ requestId }).toArray();
    expect(entry).toMatchObject({
      eventId: null,
      service: 'audit',
      action: 'audit.entries.read',
      permission: null,
      actor: {
        accountId: 'owner-1',
        personId: 'per-owner',
        role: 'owner',
        app: 'master',
        sessionId: 'ses-owner',
      },
      scope: { type: 'global' },
      changes: [
        { field: 'action', shown: false },
        { field: 'from', shown: false },
        { field: 'to', shown: false },
      ],
      reason: 'checking one order',
      result: 'succeeded',
      ip: '198.51.100.4',
      browser: 'Mozilla/5.0 (owner)',
      recordedAt: clock.now(),
    });
    expect(JSON.stringify(entry)).not.toContain('commerce.order.list');
  });

  test('SR-100 rule 4: when the read cannot be written, nothing is read (503)', async () => {
    failWrites = true;
    try {
      const answer = await call('audit.entries.list', { reason, ...DEC_2 });
      expect(answer.status).toBe(503);
      expect(answer.body.items).toBeUndefined();
    } finally {
      failWrites = false;
    }
  });

  test('security events: a window always, by kind, and one minute in pages by id', async () => {
    const recordedAt = new Date('2026-12-02T05:00:00.000Z');
    await db.collection(SECURITY_EVENTS).insertMany(
      Array.from({ length: 52 }, (_, n) => ({
        kind: n === 0 ? 'identity.mfa.failed' : 'identity.signIn.failed',
        counted: true,
        count: n + 1,
        accountId: null,
        personId: null,
        app: null,
        sessionId: null,
        ip: '2001:db8::/64',
        browser: null,
        requestId: null,
        firstAt: recordedAt,
        lastAt: recordedAt,
        recordedAt,
      })),
    );
    const none = await call('audit.security_events.list', { reason, requestId: 'req-x' });
    expect(none.status).toBe(400);

    const first = await call('audit.security_events.list', { reason, ...DEC_2 });
    expect(first.body.items).toHaveLength(50);
    expect(first.body.items[0]).toMatchObject({ count: 52, recordedAt: recordedAt.toISOString() });
    const rest = await call('audit.security_events.list', {
      reason,
      ...DEC_2,
      cursor: first.body.next as string,
    });
    expect(rest.body.items.map((item) => item['count'])).toEqual([2, 1]);
    const mfa = await call('audit.security_events.list', {
      reason,
      ...DEC_2,
      kind: 'identity.mfa.failed',
    });
    expect(mfa.body.items.map((item) => item['count'])).toEqual([1]);

    const [read] = await entries().find({ requestId: mfa.requestId }).toArray();
    expect(read).toMatchObject({
      action: 'audit.securityEvents.read',
      changes: [
        { field: 'from', shown: false },
        { field: 'kind', shown: false },
        { field: 'to', shown: false },
      ],
    });
    expect(auditRoutes.securityEvents.id).toBe('audit.security_events.list');
  });
});
