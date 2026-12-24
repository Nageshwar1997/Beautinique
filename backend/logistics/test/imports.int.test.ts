import { randomUUID } from 'node:crypto';

import { OUTBOX_COLLECTION, type JobKind, type OutboxRecord } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { AppError, type Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  locationDigest,
  logisticsPermissions,
  splitLocationFile,
  type LocationFile,
  type LocationPart,
} from '@beautinique/shared-contracts';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { logisticsCollections } from '../src/collections.ts';
import { LOCATION_IMPORT_PARTS, type Imports } from '../src/imports.ts';
import {
  PINCODES,
  STATES,
  SUB_DISTRICTS,
  type PincodeRecord,
  type StateRecord,
  type SubDistrictRecord,
} from '../src/places.ts';
import { holdTtls, integrationRuns, MONGO_URI } from './utils/mongo.ts';
import { partsOn } from './utils/parts.ts';

const runs = await integrationRuns('imports.int.test.ts');

const clock = createFakeClock(new Date('2026-12-20T06:00:00.000Z'));
const HOUR = 3_600_000;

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

/** A small file of LGD: one state, one district, two sub-districts and three pincodes. */
function file(): LocationFile {
  return {
    format: 1,
    source: 'lgd',
    downloadedOn: '2026-11-22',
    states: [{ code: 27, name: 'Maharashtra' }],
    districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
    subDistricts: [
      { code: 4185, name: 'Haveli', districtCode: 490 },
      { code: 4186, name: 'Mulshi', districtCode: 490 },
    ],
    pincodes: [
      {
        pincode: '411001',
        states: [27],
        subDistricts: [{ code: 4185, villages: 12 }],
        primary: 4185,
      },
      {
        pincode: '412108',
        states: [27],
        subDistricts: [
          { code: 4185, villages: 3 },
          { code: 4186, villages: 9 },
        ],
        primary: 4186,
      },
      { pincode: '411099', states: [27], subDistricts: [], primary: null },
    ],
  };
}

const countsOf = (of: LocationFile) => ({
  states: of.states.length,
  districts: of.districts.length,
  subDistricts: of.subDistricts.length,
  pincodes: of.pincodes.length,
});

const ask = {
  actor: MASTER,
  role: 'master',
  ip: '203.0.113.7',
  userAgent: 'Mozilla/5.0 (test)',
  requestId: 'req-apply-1',
};

describe.skipIf(!runs)('the import of the location master on the real MongoDB (D-528)', () => {
  const dbName = `bq_test_logistics_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;
  let db: Db;
  let imports: Imports;
  const enqueued: { kind: string; id: string }[] = [];
  const waits: number[] = [];
  /** What a test does between two writes of an apply, once. */
  let between: (() => Promise<unknown>) | undefined;

  beforeAll(async () => {
    client = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-logistics', maxPoolSize: 5 });
    db = client.db(dbName);
    await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
    await holdTtls(db);
    ({ imports } = partsOn({
      client,
      db,
      clock,
      imports: {
        jobs: () => ({
          enqueue: (kind: JobKind, id: string) => {
            enqueued.push({ kind: kind.name, id });
            return Promise.resolve();
          },
          requeuePending: () => Promise.resolve(0),
        }),
        rowsPerSecond: 2,
        wait: async (ms) => {
          waits.push(ms);
          const work = between;
          between = undefined;
          await work?.();
        },
      },
    }));
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  beforeEach(() => {
    enqueued.length = 0;
    waits.length = 0;
  });

  /** An import of the file, all its parts sent: ready for its check. */
  async function upload(
    of: LocationFile,
  ): Promise<{ id: string; parts: LocationPart[]; digest: string }> {
    const parts = splitLocationFile(of);
    const digest = await locationDigest(parts);
    const started = await imports.create(
      { downloadedOn: of.downloadedOn, digest, parts: parts.length, counts: countsOf(of) },
      MASTER,
    );
    for (const [index, part] of parts.entries()) await imports.putPart(started.id, index + 1, part);
    return { id: started.id, parts, digest };
  }

  const code = async (work: Promise<unknown>): Promise<string> => {
    try {
      await work;
    } catch (failed) {
      if (failed instanceof AppError) return failed.code;
      throw failed;
    }
    return 'none';
  };

  it('AC-MASTER-4: takes a file in parts, checks it, applies it and records who did', async () => {
    const of = file();
    const { id, digest } = await upload(of);
    expect((await imports.get(id)).received).toBe(4);

    const checking = await imports.check(id);
    expect(checking.status).toBe('checking');
    expect(enqueued).toEqual([{ kind: 'logistics.locationImport.check', id }]);
    await imports.runCheck(id);
    const ready = await imports.get(id);
    expect(ready.status).toBe('ready');
    expect(ready.dryRun).toMatchObject({
      states: { added: 1 },
      subDistricts: { added: 2 },
      pincodes: { added: 3 },
      invalid: 0,
      unmapped: 1,
      review: 1,
    });

    const applying = await imports.apply(id, digest, ask);
    expect(applying.status).toBe('applying');
    expect(enqueued.at(-1)).toEqual({ kind: 'logistics.locationImport.apply', id });
    await imports.runApply(id);

    const applied = await imports.get(id);
    expect(applied).toMatchObject({
      status: 'applied',
      appliedBy: MASTER.accountId,
      progress: null,
    });
    // Paced: each write waits for its rows at the rows a second it was given.
    expect(waits.length).toBeGreaterThan(0);
    expect(await db.collection<StateRecord>(STATES).findOne({ _id: 27 })).toMatchObject({
      name: 'Maharashtra',
      formerNames: [],
      retired: false,
    });
    expect(
      await db.collection<SubDistrictRecord>(SUB_DISTRICTS).findOne({ _id: 4186 }),
    ).toMatchObject({
      districtCode: 490,
      stateCode: 27,
    });
    expect(await db.collection<PincodeRecord>(PINCODES).findOne({ _id: '412108' })).toMatchObject({
      primary: 4186,
      primaryBy: 'data',
      review: true,
    });
    expect(await imports.summary()).toEqual({
      lastImport: {
        id,
        downloadedOn: '2026-11-22',
        appliedAt: clock.now().toISOString(),
        appliedBy: MASTER.accountId,
      },
      counts: { states: 1, districts: 1, subDistricts: 2, pincodes: 3, unmapped: 1, review: 1 },
    });

    // Its audit entry goes to audit through the outbox, with the counts before and after.
    const events = await db.collection<OutboxRecord>(OUTBOX_COLLECTION).find({}).toArray();
    expect(events).toHaveLength(1);
    const event = events[0];
    expect(event?.type).toBe('logistics.audit.recorded');
    expect(event?.deliveries.map(({ subscriber }) => subscriber)).toEqual(['audit']);
    const data = (JSON.parse(event?.payload ?? '{}') as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({
      action: 'logistics.location.imported',
      actor: {
        accountId: MASTER.accountId,
        role: 'master',
        app: 'master',
        sessionId: 'ses-master',
      },
      target: { type: 'location_import', id },
      result: 'succeeded',
      ip: '203.0.113.7',
      browser: 'Mozilla/5.0 (test)',
      requestId: 'req-apply-1',
    });
    expect(data['changes']).toEqual(
      expect.arrayContaining([
        { field: 'pincodes', shown: true, before: 0, after: 3 },
        { field: 'digest', shown: true, before: null, after: digest },
      ]),
    );
  });

  it('applies a second file: only what changed, an old name kept, an Admin’s primary kept', async () => {
    const first = (await imports.summary()).lastImport?.id;
    const pincodes = db.collection<PincodeRecord>(PINCODES);
    await pincodes.updateOne(
      { _id: '412108' },
      { $set: { primary: 4185, primaryBy: 'admin', review: false } },
    );
    const of = file();
    of.downloadedOn = '2026-12-15';
    of.subDistricts[1] = { code: 4186, name: 'Mulshi Taluka', districtCode: 490 };
    of.pincodes = of.pincodes.filter((row) => row.pincode !== '411099');
    of.pincodes[1] = {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 4 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    };
    const { id, digest } = await upload(of);
    await imports.check(id);
    await imports.runCheck(id);
    expect((await imports.get(id)).dryRun).toMatchObject({
      states: { same: 1 },
      subDistricts: { same: 1, changed: 1 },
      pincodes: { same: 1, changed: 1, missing: 1 },
      primaryDiffers: 1,
    });
    await imports.apply(id, digest, ask);
    await imports.runApply(id);

    expect(
      await db.collection<SubDistrictRecord>(SUB_DISTRICTS).findOne({ _id: 4186 }),
    ).toMatchObject({
      name: 'Mulshi Taluka',
      formerNames: [{ name: 'Mulshi', until: clock.now() }],
    });
    expect(await pincodes.findOne({ _id: '412108' })).toMatchObject({
      dataPrimary: 4186,
      primary: 4185,
      primaryBy: 'admin',
      review: false,
    });
    expect(await pincodes.findOne({ _id: '411099' })).toMatchObject({ retired: true });
    // The same state is not written again: it keeps the first import's id.
    const state = await db.collection<StateRecord>(STATES).findOne({ _id: 27 });
    expect(state?.importId.toHexString()).toBe(first);
    expect((await imports.get(id)).status).toBe('applied');
    // The Admin looked at its one pincode with sub-districts, and its sub-districts are the same.
    expect((await imports.summary()).counts).toMatchObject({ pincodes: 2, unmapped: 0, review: 0 });
  });

  it('never writes over an Admin’s change made while the apply writes', async () => {
    const of = file();
    of.downloadedOn = '2026-12-16';
    // A changed name comes before the pincodes, so the Admin's change falls after the plan.
    of.states[0] = { code: 27, name: 'Maharashtra State' };
    of.pincodes[1] = {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 5 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    };
    const pincodes = db.collection<PincodeRecord>(PINCODES);
    await pincodes.updateOne(
      { _id: '412108' },
      { $set: { primary: 4186, primaryBy: 'data', review: true } },
    );
    const { id, digest } = await upload(of);
    await imports.check(id);
    await imports.runCheck(id);
    await imports.apply(id, digest, ask);
    between = () =>
      pincodes.updateOne(
        { _id: '412108' },
        {
          $set: {
            primary: 4185,
            primaryBy: 'admin',
            review: false,
            updatedAt: new Date(clock.now().getTime() + 1),
          },
        },
      );
    await imports.runApply(id);
    expect(between).toBeUndefined();
    expect((await imports.get(id)).status).toBe('applied');
    // The file's villages are in, and the Admin's choice is still there.
    expect(await pincodes.findOne({ _id: '412108' })).toMatchObject({
      subDistricts: [
        { code: 4185, villages: 5 },
        { code: 4186, villages: 9 },
      ],
      dataPrimary: 4186,
      primary: 4185,
      primaryBy: 'admin',
      review: false,
    });
  });

  it('refuses a part out of range, a part that changed, and a part after the check', async () => {
    const of = file();
    const parts = splitLocationFile(of);
    const started = await imports.create(
      {
        downloadedOn: of.downloadedOn,
        digest: await locationDigest(parts),
        parts: parts.length,
        counts: countsOf(of),
      },
      MASTER,
    );
    const first = parts[0];
    const second = parts[1];
    if (first === undefined || second === undefined) throw new Error('fixture');
    expect(await code(imports.putPart(started.id, parts.length + 1, first))).toBe(
      'LOGISTICS_PART_OUT_OF_RANGE',
    );
    await imports.putPart(started.id, 1, first);
    // The same part again is fine; other rows under its number are not.
    await imports.putPart(started.id, 1, first);
    expect(await code(imports.putPart(started.id, 1, second))).toBe('LOGISTICS_PART_CHANGED');
    expect(await code(imports.check(started.id))).toBe('LOGISTICS_PARTS_MISSING');
    expect(await code(imports.get('f'.repeat(24)))).toBe('NOT_FOUND');
  });

  it('refuses parts that are not the file of the digest', async () => {
    const of = file();
    const parts = splitLocationFile(of);
    const other = file();
    other.states[0] = { code: 27, name: 'Not Maharashtra' };
    const started = await imports.create(
      {
        downloadedOn: of.downloadedOn,
        digest: await locationDigest(splitLocationFile(other)),
        parts: parts.length,
        counts: countsOf(of),
      },
      MASTER,
    );
    for (const [index, part] of parts.entries()) await imports.putPart(started.id, index + 1, part);
    expect(await code(imports.check(started.id))).toBe('LOGISTICS_DIGEST_MISMATCH');
  });

  it('AC-MASTER-4: rejects a file with errors, and never applies it', async () => {
    const of = file();
    of.pincodes[0] = {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4186,
    };
    const { id, digest } = await upload(of);
    await imports.check(id);
    await imports.runCheck(id);
    const rejected = await imports.get(id);
    expect(rejected.status).toBe('rejected');
    expect(rejected.dryRun?.errors).toEqual([
      { kind: 'pincodes', key: '411001', message: 'Its primary is not one of its sub-districts.' },
    ]);
    expect(await code(imports.apply(id, digest, ask))).toBe('LOGISTICS_NOT_READY');
  });

  it('refuses an apply of another file, or after its day', async () => {
    const { id, digest } = await upload(file());
    await imports.check(id);
    await imports.runCheck(id);
    expect(await code(imports.apply(id, 'e'.repeat(64), ask))).toBe('LOGISTICS_DIGEST_MISMATCH');
    clock.advance(24 * HOUR + 1);
    expect(await code(imports.apply(id, digest, ask))).toBe('LOGISTICS_DRY_RUN_EXPIRED');
    // Its parts stay a day and an hour from the dry run, for the apply.
    const kept = await db.collection(LOCATION_IMPORT_PARTS).findOne({});
    expect(kept?.['expireAt']).toBeInstanceOf(Date);
  });

  it('keeps one import open: a new one cancels the last, and none starts while one applies', async () => {
    const first = await upload(file());
    const second = await upload(file());
    expect((await imports.get(first.id)).status).toBe('cancelled');
    expect(await code(imports.putPart(first.id, 1, first.parts[0] as LocationPart))).toBe(
      'LOGISTICS_IMPORT_CLOSED',
    );
    await imports.check(second.id);
    await imports.runCheck(second.id);
    await imports.apply(second.id, second.digest, ask);
    const of = file();
    const parts = splitLocationFile(of);
    expect(
      await code(
        imports.create(
          {
            downloadedOn: of.downloadedOn,
            digest: await locationDigest(parts),
            parts: parts.length,
            counts: countsOf(of),
          },
          MASTER,
        ),
      ),
    ).toBe('LOGISTICS_IMPORT_RUNNING');
    await imports.runApply(second.id);
    expect((await imports.get(second.id)).status).toBe('applied');
  });

  it('marks a failed apply, which can be asked for again', async () => {
    const { id, digest } = await upload(file());
    await imports.check(id);
    await imports.runCheck(id);
    await imports.apply(id, digest, ask);
    // A part is gone (as if its day had passed): the job applies nothing, and the import fails.
    const before = await imports.summary();
    await db.collection<{ _id: string }>(LOCATION_IMPORT_PARTS).deleteOne({ _id: `${id}.4` });
    await imports.runApply(id);
    expect((await imports.get(id)).status).toBe('failed');
    expect(await imports.summary()).toEqual(before);
    // The job that comes twice does nothing.
    await imports.runApply(id);
    expect((await imports.get(id)).status).toBe('failed');
  });

  it('AC-MASTER-4: records the counts of before the first try when an apply stopped and was asked for again', async () => {
    const before = (await imports.summary()).counts;
    const of = file();
    of.states.push({ code: 30, name: 'Goa' });
    of.districts.push({ code: 585, name: 'North Goa', stateCode: 30 });
    const { id, digest } = await upload(of);
    await imports.check(id);
    await imports.runCheck(id);
    await imports.apply(id, digest, ask);
    between = () => Promise.reject(new Error('The database went away.'));
    await imports.runApply(id);
    expect((await imports.get(id)).status).toBe('failed');
    // It had written the new state by then.
    expect((await imports.summary()).counts).toMatchObject({
      states: before.states + 1,
      districts: before.districts,
    });

    await imports.apply(id, digest, { ...ask, requestId: 'req-apply-again' });
    await imports.runApply(id);
    expect((await imports.get(id)).status).toBe('applied');
    const events = await db.collection<OutboxRecord>(OUTBOX_COLLECTION).find({}).toArray();
    const data = events
      .map((event) => (JSON.parse(event.payload) as { data: Record<string, unknown> }).data)
      .find((one) => one['requestId'] === 'req-apply-again');
    expect(data?.['changes']).toEqual(
      expect.arrayContaining([
        { field: 'states', shown: true, before: before.states, after: before.states + 1 },
        { field: 'districts', shown: true, before: before.districts, after: before.districts + 1 },
      ]),
    );
  });

  it('lists the newest imports first', async () => {
    const listed = await imports.list();
    expect(listed.length).toBeGreaterThan(1);
    const times = listed.map(({ createdAt }) => createdAt);
    expect([...times].sort().reverse()).toEqual(times);
  });
});
