import { createOutbox, type Outbox, type TimerHandler } from '@beautinique/backend-events';
import { createServerKit, type Registration } from '@beautinique/backend-server-kit';
import type { FakeClock } from '@beautinique/shared-clock';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import { createAreas, type Areas } from '../../src/areas.ts';
import { createDelivery } from '../../src/delivery.ts';
import { createImports, type Imports, type ImportsOptions } from '../../src/imports.ts';
import { createLegal } from '../../src/legal.ts';
import type { LogisticsLogger } from '../../src/logger.ts';
import { createOpenWork, type OpenWorkSource } from '../../src/open-work.ts';
import { createPincodes, type Pincodes } from '../../src/pincodes.ts';
import { logisticsRegistrations } from '../../src/routes.ts';
import { LOGISTICS_SUBSCRIPTIONS } from '../../src/service.ts';
import { createWaitlist, type Waitlist } from '../../src/waitlist.ts';

export const silent: LogisticsLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

export interface Parts {
  registrations: Registration[];
  outbox: Outbox;
  imports: Imports;
  areas: Areas;
  pincodes: Pincodes;
  waitlist: Waitlist;
  /** Runs the timers that are due now, as the ticker does: each marked done in its transaction. */
  tick: () => Promise<string[]>;
}

/** Logistics' parts and routes on a test database, without the queue, the dispatcher or the ticker. */
export function partsOn({
  client,
  db,
  clock,
  openWork = [],
  imports: importsOptions = {},
}: {
  client: MongoClient;
  db: Db;
  clock: FakeClock;
  openWork?: readonly OpenWorkSource[];
  imports?: Partial<Pick<ImportsOptions, 'jobs' | 'wait' | 'rowsPerSecond'>>;
}): Parts {
  const outbox = createOutbox({
    service: 'logistics',
    subscriptions: LOGISTICS_SUBSCRIPTIONS,
    clock,
  });
  const on = { client, db, clock, outbox };
  const areas = createAreas({ ...on, openWork: createOpenWork(openWork) });
  const legal = createLegal(on);
  const imports = createImports({
    ...on,
    areas,
    legal,
    logger: silent,
    jobs: () => undefined,
    ...importsOptions,
  });
  const pincodes = createPincodes(on);
  const waitlist = createWaitlist({ db, clock, outbox, areas, pincodes });
  const kit = createServerKit({ clock, logger: silent, actorOf: () => undefined });
  const handlers = new Map<string, TimerHandler>(
    [areas.closeTimer, areas.staffShort.timer, waitlist.timer].map((handler) => [
      handler.kind,
      handler,
    ]),
  );
  return {
    outbox,
    imports,
    areas,
    pincodes,
    waitlist,
    registrations: logisticsRegistrations({
      kit,
      imports,
      areas,
      pincodes,
      delivery: createDelivery(on),
      waitlist,
      legal,
    }),
    async tick() {
      const due = await db
        .collection('timers')
        .find({ status: 'pending', runAt: { $lte: clock.now() } })
        .sort({ runAt: 1, _id: 1 })
        .toArray();
      for (const timer of due) {
        const session = client.startSession();
        try {
          await session.withTransaction(async () => {
            await db
              .collection('timers')
              .updateOne(
                { _id: timer._id },
                { $set: { status: 'done', doneAt: clock.now() } },
                { session },
              );
            await handlers.get(String(timer['kind']))?.run(timer as never, { db, session });
          });
        } finally {
          await session.endSession();
        }
      }
      return due.map((timer) => `${String(timer['kind'])} ${String(timer['ref'])}`);
    },
  };
}

/** The places of a test: states, districts and sub-districts of the location master. */
export async function putPlaces(
  db: Db,
  now: Date,
  places: {
    states: readonly (readonly [code: number, name: string])[];
    districts: readonly (readonly [code: number, name: string, state: number])[];
    subDistricts: readonly (readonly [
      code: number,
      name: string,
      district: number,
      state: number,
    ])[];
  },
): Promise<void> {
  const place = { formerNames: [], retired: false, importId: new ObjectId(), updatedAt: now };
  await db
    .collection('states')
    .insertMany(places.states.map(([code, name]) => ({ _id: code as never, name, ...place })));
  await db.collection('districts').insertMany(
    places.districts.map(([code, name, stateCode]) => ({
      _id: code as never,
      name,
      stateCode,
      ...place,
    })),
  );
  await db.collection('sub_districts').insertMany(
    places.subDistricts.map(([code, name, districtCode, stateCode]) => ({
      _id: code as never,
      name,
      districtCode,
      stateCode,
      ...place,
    })),
  );
}
