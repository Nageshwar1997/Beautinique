import { randomUUID } from 'node:crypto';

import { createOutbox } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { createServerKit, type Actor, type Registration } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  locationDigest,
  logisticsPermissions,
  splitLocationFile,
  type LocationFile,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAreas } from '../src/areas.ts';
import { logisticsCollections } from '../src/collections.ts';
import { createDelivery } from '../src/delivery.ts';
import { createImports, type Imports } from '../src/imports.ts';
import type { LogisticsLogger } from '../src/logger.ts';
import { createPincodes } from '../src/pincodes.ts';
import { logisticsRegistrations } from '../src/routes.ts';
import { LOGISTICS_SUBSCRIPTIONS } from '../src/service.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';

const runs = await integrationRuns('routes.int.test.ts');
const clock = createFakeClock(new Date('2026-12-20T06:00:00.000Z'));

const silent: LogisticsLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

const MASTER: Actor = {
  accountId: 'a'.repeat(24),
  personId: 'b'.repeat(24),
  app: 'master',
  sessionId: 'ses-master',
  deviceId: 'dev-master',
  authenticator: true,
  stepUpUntil: clock.now().getTime() + 10 * 60_000,
  grants: Object.values(logisticsPermissions).map((permission) => ({
    role: 'master',
    permission: permission.name,
    scope: { type: 'global' as const },
  })),
};

const file: LocationFile = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [{ code: 27, name: 'Maharashtra' }],
  districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
  subDistricts: [{ code: 4185, name: 'Haveli', districtCode: 490 }],
  pincodes: [
    {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4185,
    },
  ],
};

describe.skipIf(!runs)("logistics' routes on the real MongoDB (D-528)", () => {
  const dbName = `bq_test_logistics_routes_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;
  let db: Db;
  let imports: Imports;
  let registrations: Registration[];
  let requests = 0;

  const call = async (
    routeId: string,
    input: { params?: Record<string, string>; body?: unknown; actor?: Actor | 'none' } = {},
  ) => {
    requests += 1;
    const registration = registrations.find((one) => one.route.id === routeId);
    if (registration === undefined) throw new Error(`No route ${routeId}.`);
    return registration.run({
      params: input.params ?? {},
      query: {},
      body: input.body,
      headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (master)' },
      requestId: `req-logistics-${String(requests)}`,
      actor: input.actor === 'none' ? undefined : (input.actor ?? MASTER),
    });
  };

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-logistics-routes',
      maxPoolSize: 3,
    });
    db = client.db(dbName);
    await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
    await holdTtls(db);
    const areasOutbox = createOutbox({
      service: 'logistics',
      subscriptions: LOGISTICS_SUBSCRIPTIONS,
      clock,
    });
    imports = createImports({
      client,
      db,
      clock,
      outbox: areasOutbox,
      logger: silent,
      jobs: () => ({
        enqueue: () => Promise.resolve(),
        requeuePending: () => Promise.resolve(0),
      }),
      wait: () => Promise.resolve(),
    });
    const kit = createServerKit({ clock, logger: silent, actorOf: () => undefined });
    registrations = logisticsRegistrations({
      kit,
      imports,
      areas: createAreas({ client, db, clock, outbox: areasOutbox }),
      pincodes: createPincodes({ client, db, clock, outbox: areasOutbox }),
      delivery: createDelivery({ client, db, clock, outbox: areasOutbox }),
    });
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  it('takes an import from Master, from the file’s parts to its apply', async () => {
    expect(await call('logistics.location.get')).toMatchObject({
      status: 200,
      body: {
        lastImport: null,
        counts: { states: 0, districts: 0, subDistricts: 0, pincodes: 0, unmapped: 0, review: 0 },
      },
    });
    const parts = splitLocationFile(file);
    const digest = await locationDigest(parts);
    const created = await call('logistics.location_import.create', {
      body: {
        format: 1,
        downloadedOn: file.downloadedOn,
        digest,
        parts: parts.length,
        counts: { states: 1, districts: 1, subDistricts: 1, pincodes: 1 },
      },
    });
    expect(created.status).toBe(201);
    const importId = (created.body as { id: string }).id;
    for (const [index, part] of parts.entries()) {
      const sent = await call('logistics.location_import.part', {
        params: { importId, part: String(index + 1) },
        body: { part },
      });
      expect(sent.status).toBe(204);
    }
    expect((await call('logistics.location_import.check', { params: { importId } })).status).toBe(
      202,
    );
    await imports.runCheck(importId);
    expect(await call('logistics.location_import.get', { params: { importId } })).toMatchObject({
      status: 200,
      body: { status: 'ready', dryRun: { invalid: 0 } },
    });

    // The apply asks for a fresh code (D-185): without one it is refused, and nothing starts.
    const stale = { ...MASTER, stepUpUntil: clock.now().getTime() };
    const refused = await call('logistics.location_import.apply', {
      params: { importId },
      body: { digest },
      actor: stale,
    });
    expect(refused.status).toBe(403);
    expect((await imports.get(importId)).status).toBe('ready');

    const applying = await call('logistics.location_import.apply', {
      params: { importId },
      body: { digest },
    });
    expect(applying).toMatchObject({ status: 202, body: { status: 'applying' } });
    await imports.runApply(importId);
    expect(await call('logistics.location.get')).toMatchObject({
      status: 200,
      body: { lastImport: { id: importId, appliedBy: MASTER.accountId }, counts: { pincodes: 1 } },
    });
    expect(await call('logistics.location_import.list')).toMatchObject({
      status: 200,
      body: { items: [{ id: importId, status: 'applied' }] },
    });
  });

  it('refuses a call with no actor, a part out of its import, and an import of no one', async () => {
    expect((await call('logistics.location.get', { actor: 'none' })).status).toBe(401);
    expect(
      (await call('logistics.location_import.get', { params: { importId: 'f'.repeat(24) } }))
        .status,
    ).toBe(404);
    expect(
      (
        await call('logistics.location_import.part', {
          params: { importId: 'f'.repeat(24), part: '0' },
          body: { part: { kind: 'states', rows: [] } },
        })
      ).status,
    ).toBe(400);
  });
});
