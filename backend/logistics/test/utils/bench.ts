import { randomUUID } from 'node:crypto';

import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import type { Actor } from '@beautinique/backend-server-kit';
import type { FakeClock } from '@beautinique/shared-clock';
import { logisticsPermissions } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { AREA_SWITCHES } from '../../src/areas.ts';
import { logisticsCollections } from '../../src/collections.ts';
import type { OpenWorkSource } from '../../src/open-work.ts';
import { PINCODES } from '../../src/places.ts';
import { holdTtls, MONGO_URI } from './mongo.ts';
import { partsOn, type Parts } from './parts.ts';

export type GrantScope = Actor['grants'][number]['scope'];

/** An actor of an app with every permission of logistics in one scope, its code fresh for a year. */
export function actorOf(
  app: Actor['app'],
  role: string,
  scope: GrantScope,
  id: string,
  now: Date,
): Actor {
  return {
    accountId: id.repeat(24),
    personId: id.repeat(24),
    app,
    sessionId: `ses-${role}-${id}`,
    deviceId: `dev-${role}-${id}`,
    authenticator: app !== 'customer',
    stepUpUntil: now.getTime() + 365 * 24 * 60 * 60_000,
    grants: Object.values(logisticsPermissions).map((permission) => ({
      role,
      permission: permission.name,
      scope,
    })),
  };
}

export interface CallInput {
  params?: Record<string, string>;
  body?: unknown;
}

/** What an audit entry of a change is read for. */
export interface AuditRead {
  action: string;
  actor: { accountId: string; role: string } | null;
  target: { type: string; id: string };
  scope: { type: string; id?: string };
  changes: { field: string; shown: boolean; before?: unknown; after?: unknown }[];
  reason: string | null;
  requestId: string | null;
}

export interface Bench extends Parts {
  client: MongoClient;
  db: Db;
  call(
    routeId: string,
    actor: Actor,
    input?: CallInput,
  ): Promise<{ status: number; body?: unknown }>;
  /** The events of a type in the outbox, in the order they were written. */
  events(type: string): Promise<Record<string, unknown>[]>;
  audits(action?: string): Promise<AuditRead[]>;
  /** Writes a pincode of one state, or of several with a primary in each. */
  putPincode(
    pincode: string,
    states: Readonly<Record<number, number | null>>,
    extra?: Readonly<Record<string, unknown>>,
  ): Promise<void>;
  /** Writes a switch as it stands, with no audit entry, no event and no timer. */
  putSwitch(
    place: { level: 'state' | 'district' | 'subDistrict'; code: number; state: number },
    on: boolean,
    extra?: Readonly<Record<string, unknown>>,
  ): Promise<void>;
  close(): Promise<void>;
}

/**
 * A test database of logistics of its own, with its parts, and what its tests call and read. The
 * bench closes the client it is given too.
 */
export async function openBench(
  name: string,
  clock: FakeClock,
  openWork: readonly OpenWorkSource[] = [],
  client: MongoClient = createMongoClient({
    uri: MONGO_URI,
    appName: `bq-test-logistics-${name}`,
    maxPoolSize: 5,
  }),
): Promise<Bench> {
  const db = client.db(`bq_test_logistics_${name}_${randomUUID().slice(0, 8)}`);
  await releaseSchema(db, logisticsCollections, { clock, owner: 'test' });
  await holdTtls(db);
  const parts = partsOn({
    client,
    db,
    clock,
    openWork,
    // A test runs the jobs of an import itself, with no time between two writes.
    imports: {
      jobs: () => ({
        enqueue: () => Promise.resolve(),
        requeuePending: () => Promise.resolve(0),
      }),
      wait: () => Promise.resolve(),
    },
  });
  let requests = 0;

  const events = async (type: string) =>
    (await db.collection('outbox').find({ type }).sort({ _id: 1 }).toArray()).map(
      (record) => JSON.parse(String(record['payload'])) as Record<string, unknown>,
    );

  return {
    ...parts,
    client,
    db,
    events,
    call(routeId, actor, input = {}) {
      requests += 1;
      const registration = parts.registrations.find((one) => one.route.id === routeId);
      if (registration === undefined) throw new Error(`No route ${routeId}.`);
      return registration.run({
        params: input.params ?? {},
        query: {},
        body: input.body,
        headers: { 'x-beautinique-client-ip': '198.51.100.4', 'user-agent': 'Mozilla/5.0 (test)' },
        requestId: `req-${name}-${String(requests)}`,
        actor,
      });
    },
    async audits(action) {
      const all = (await events('logistics.audit.recorded')).map(
        (event) => event['data'] as AuditRead,
      );
      return action === undefined ? all : all.filter((entry) => entry.action === action);
    },
    async putPincode(pincode, states, extra = {}) {
      const [first, ...rest] = Object.entries(states).map(([state, primary]) => ({
        state: Number(state),
        primary,
        primaryBy: 'data',
        review: false,
      }));
      if (first === undefined) throw new Error('A pincode is in a state.');
      await db.collection(PINCODES).insertOne({
        _id: pincode as never,
        states: [first.state, ...rest.map((one) => one.state)],
        subDistricts: [first, ...rest].flatMap(({ primary }) =>
          primary === null ? [] : [{ code: primary, villages: 1 }],
        ),
        dataPrimary: first.primary,
        primary: first.primary,
        primaryBy: 'data',
        review: false,
        ...(rest.length === 0
          ? {}
          : { others: rest.map((one) => ({ ...one, dataPrimary: one.primary })) }),
        retired: false,
        importId: new ObjectId(),
        updatedAt: new Date(0),
        ...extra,
      });
    },
    async putSwitch({ level, code, state }, on, extra = {}) {
      const place = await db
        .collection(level === 'subDistrict' ? 'sub_districts' : 'districts')
        .findOne({ _id: code as never });
      const districtCode =
        level === 'state' ? null : level === 'district' ? code : Number(place?.['districtCode']);
      await db.collection(AREA_SWITCHES).updateOne(
        { _id: `${level}:${String(code)}` as never },
        {
          $set: {
            level,
            code,
            stateCode: state,
            districtCode,
            on,
            changedAt: clock.now(),
            changedBy: 'a'.repeat(24),
            ...extra,
          },
        },
        { upsert: true },
      );
    },
    async close() {
      await db.dropDatabase();
      await client.close();
    },
  };
}
