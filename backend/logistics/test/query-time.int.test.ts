import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  DEFAULT_STAFF_PLAN,
  locationDigest,
  logisticsRoutes,
  splitLocationFile,
  type LocationFile,
} from '@beautinique/shared-contracts';
import type { CommandStartedEvent } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { actorOf, openBench, type Bench, type CallInput } from './utils/bench.ts';
import { integrationRuns, readTimesOf, watchedClient } from './utils/mongo.ts';

const runs = await integrationRuns('query-time.int.test.ts');
const NOW = new Date('2026-12-23T06:00:00.000Z');
const clock = createFakeClock(NOW);

const ROUTES = new Map<string, (typeof logisticsRoutes)[keyof typeof logisticsRoutes]>(
  Object.values(logisticsRoutes).map((route) => [route.id, route]),
);
/** Who may call a route: a customer, or Master in its first app. */
const callerOf = (routeId: string): Actor => {
  const app = ROUTES.get(routeId)?.apps[0] ?? 'master';
  return app === 'customer'
    ? actorOf(app, 'customer', { type: 'self' }, 'b', NOW)
    : actorOf(app, 'master', { type: 'global' }, 'a', NOW);
};
const ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'c', NOW);

const two = (primary: number) => [
  { code: 4185, villages: primary === 4185 ? 9 : 1 },
  { code: 4186, villages: primary === 4186 ? 9 : 1 },
];
const file: LocationFile = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [
    { code: 27, name: 'Maharashtra' },
    { code: 29, name: 'Karnataka' },
  ],
  districts: [
    { code: 490, name: 'Pune', stateCode: 27 },
    { code: 491, name: 'Satara', stateCode: 27 },
    { code: 550, name: 'Belagavi', stateCode: 29 },
  ],
  subDistricts: [
    { code: 4185, name: 'Haveli', districtCode: 490 },
    { code: 4186, name: 'Mulshi', districtCode: 490 },
    { code: 4190, name: 'Karad', districtCode: 491 },
    { code: 5501, name: 'Khanapur', districtCode: 550 },
  ],
  pincodes: [
    { pincode: '411001', states: [27], subDistricts: two(4185), primary: 4185 },
    { pincode: '412108', states: [27], subDistricts: two(4186), primary: 4186 },
    { pincode: '590001', states: [29], subDistricts: [{ code: 5501, villages: 3 }], primary: 5501 },
  ],
};

const site = (pincode: string) => ({
  name: 'Pune',
  addressLines: ['Plot 4, Market Yard'],
  pincode,
  phone: '02024260000',
  roster: [],
});
const reason = 'It is for the test of the time of each read.';

describe.skipIf(!runs)(
  'docs/ARCHITECTURE.md §10.2 rule 3: the time of the reads of a request',
  () => {
    let bench: Bench;
    let started: CommandStartedEvent[];
    const called = new Set<string>();

    /** Calls a route and looks at every read it sent: each has its time, but in a transaction. */
    const call = async (
      routeId: string,
      input: CallInput = {},
      status = 200,
      actor = callerOf(routeId),
    ) => {
      started.length = 0;
      const answer = await bench.call(routeId, actor, input);
      const reads = readTimesOf(started);
      expect({ routeId, status: answer.status }).toEqual({ routeId, status });
      expect({ routeId, reads }).toEqual({
        routeId,
        reads: reads.map((read) => read.replace(/\S+$/, String(QUERY_MAX_TIME_MS))),
      });
      called.add(routeId);
      return answer.body as Record<string, unknown>;
    };

    beforeAll(async () => {
      const watched = watchedClient('logistics-query-time');
      started = watched.started;
      bench = await openBench('query_time', clock, [], watched.client);
    });

    afterAll(async () => {
      await bench.close();
    });

    it('every route: each read outside a transaction ends on the server after 2 seconds', async () => {
      // The import, and with it the places.
      const parts = splitLocationFile(file);
      const { states, districts, subDistricts, pincodes } = file;
      const imported = await call(
        'logistics.location_import.create',
        {
          body: {
            format: 1,
            downloadedOn: file.downloadedOn,
            digest: await locationDigest(parts),
            parts: parts.length,
            counts: {
              states: states.length,
              districts: districts.length,
              subDistricts: subDistricts.length,
              pincodes: pincodes.length,
            },
          },
        },
        201,
      );
      const importId = String(imported['id']);
      for (const [index, part] of [...parts.entries(), ...parts.entries()]) {
        // Each twice: the second finds the first.
        await call(
          'logistics.location_import.part',
          {
            params: { importId, part: String(index + 1) },
            body: { part },
          },
          204,
        );
      }
      await call('logistics.location_import.check', { params: { importId } }, 202);
      await bench.imports.runCheck(importId);
      await call(
        'logistics.location_import.apply',
        {
          params: { importId },
          body: { digest: await locationDigest(parts) },
        },
        202,
      );
      await bench.imports.runApply(importId);
      await call('logistics.location_import.get', { params: { importId } });
      await call('logistics.location_import.list');
      await call('logistics.location.get');
      // One of two states as from before D-531, whose states are read from its sub-districts.
      await bench.putPincode('416001', { 27: 4186, 29: 5501 });
      await bench.db
        .collection('pincodes')
        .updateOne({ _id: '416001' as never }, { $unset: { others: '' } });
      await bench.putPincode('411060', { 27: null });

      // The areas, from the bottom up.
      const haveli = { params: { subDistrictCode: '4185' } };
      const mulshi = { params: { subDistrictCode: '4186' } };
      const pune = { params: { districtCode: '490' } };
      const satara = { params: { districtCode: '491' } };
      const maharashtra = { params: { stateCode: '27' } };
      const of = (pincode: string, body?: object) => ({ params: { pincode }, body });
      const none = (of: object) => Object.fromEntries(Object.keys(of).map((key) => [key, 0]));
      const { hub, warehouse } = DEFAULT_STAFF_PLAN;
      await call('logistics.staff_plan.change', {
        body: {
          plan: { hub: none(hub), warehouse: none(warehouse) },
          reason,
          seen: null,
        },
      });
      await call('logistics.hub.save', { ...haveli, body: site('590001') }, 422);
      const saveAt = async (route: string, place: object) => {
        const { id } = await call(route, { ...place, body: site('411001') });
        return { id };
      };
      await saveAt('logistics.hub.save', haveli);
      const hub4186 = await saveAt('logistics.hub.save', mulshi);
      await call('logistics.hub.archive', { ...mulshi, body: hub4186 }, 204);
      await saveAt('logistics.warehouse.save', pune);
      const warehouse491 = await saveAt('logistics.warehouse.save', satara);
      await call('logistics.warehouse.archive', { ...satara, body: warehouse491 }, 204);
      // The import asks for a look at each pincode of two sub-districts, and a switch waits for it.
      for (const pincode of ['411001', '412108']) {
        await call('logistics.pincode.look', of(pincode, { stateCode: 27 }), 204);
      }
      const on = { on: true, reason };
      await call('logistics.sub_district.switch', { ...haveli, body: on });
      await call('logistics.district.switch', { ...pune, body: on });
      await call('logistics.state.switch', { ...maharashtra, body: on });
      await call('logistics.staff_plan.get');
      await call('logistics.state.list');
      await call('logistics.state.get', maharashtra);
      await call('logistics.district.get', pune);
      await call('logistics.sub_district.get', haveli);
      await call('logistics.area.mine', {}, 200, ADMIN);

      // The delivery settings.
      const free = {
        change: { setting: 'fee', value: { amount: 0, freeFrom: 0 } },
        version: 0,
        reason,
      };
      for (const [level, place] of [
        ['india', {}],
        ['state', maharashtra],
        ['district', pune],
        ['sub_district', haveli],
      ] as const) {
        await call(`logistics.${level}_delivery.change`, { ...place, body: free });
        await call(`logistics.${level}_delivery.get`, place);
      }

      // The pincodes, and who waits for one.
      await call('logistics.pincode.list', mulshi);
      await call('logistics.pincode.unmapped', mulshi);
      await call('logistics.pincode.places', of('416001'));
      await call('logistics.pincode.check', of('411001'));
      await call('logistics.pincode.check', of('416001'));
      await call('logistics.pincode.look_again', of('412108', { stateCode: 27 }), 204);
      await call('logistics.pincode.look', of('412108', { stateCode: 27 }), 204);
      const to = (subDistrictCode: number) => ({ stateCode: 27, subDistrictCode, reason });
      await call('logistics.pincode.primary', of('411060', to(4185)), 204);
      await call('logistics.pincode.override', of('411060', to(4190)), 204);
      await call('logistics.waitlist.join', of('412108', { stateCode: 27 }));
      await call('logistics.waitlist.join', of('416001', { stateCode: 27 }));
      await call('logistics.waitlist.mine');
      await call('logistics.waitlist.summary');
      await call('logistics.waitlist.district', pune);
      await call('logistics.waitlist.leave', of('412108'), 204);

      // The legal checklist.
      const added = await call(
        'logistics.legal.add',
        {
          ...maharashtra,
          body: { districtCode: 490, name: 'Lift licence' },
        },
        201,
      );
      const items = (added['areas'] as { items: { id: string; added: boolean }[] }[]).flatMap(
        (area) => area.items,
      );
      const item = {
        params: { stateCode: '27', itemId: items.find((one) => one.added)?.id ?? '' },
      };
      await call('logistics.legal.change', {
        ...item,
        body: { status: 'applied', number: null, validUntil: null, note: null },
      });
      await call('logistics.legal.get', maharashtra);
      await call('logistics.legal.remove', item);

      // A route that is added is called here too.
      expect([...called].sort()).toEqual(
        Object.values(logisticsRoutes)
          .map((route) => route.id)
          .sort(),
      );
    });
  },
);
