import type { Actor } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { DEFAULT_STAFF_PLAN, type StaffPlanPage } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { HUBS, STAFF_PLANS, WAREHOUSES } from '../src/areas.ts';
import { actorOf, openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';
import { putPlaces } from './utils/parts.ts';

const runs = await integrationRuns('seen.int.test.ts');
const NOW = new Date('2026-12-24T06:00:00.000Z');
const clock = createFakeClock(NOW);

const ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'a', NOW);
const OTHER_ADMIN = actorOf('admin', 'admin', { type: 'subDistrict', id: '4185' }, 'b', NOW);
const SUPER_ADMIN = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'c', NOW);
const OTHER_SUPER = actorOf('super-admin', 'superAdmin', { type: 'district', id: '490' }, 'd', NOW);
const MASTER = actorOf('master', 'master', { type: 'global' }, 'e', NOW);
const OTHER_MASTER = actorOf('master', 'master', { type: 'global' }, 'f', NOW);

interface Saved {
  id: string;
  phone: string;
  roster: { role: string; email: string }[];
  updatedAt: string;
  updatedBy: string;
}

const HUB = {
  what: 'hub',
  collection: HUBS,
  save: 'logistics.hub.save',
  archive: 'logistics.hub.archive',
  params: { subDistrictCode: '4185' },
  one: ADMIN,
  other: OTHER_ADMIN,
  roster: [{ role: 'deliveryPartner', email: 'owner+dp1@example.com' }],
  more: { role: 'deliveryPartner', email: 'owner+dp2@example.com' },
};
const WAREHOUSE = {
  what: 'warehouse',
  collection: WAREHOUSES,
  save: 'logistics.warehouse.save',
  archive: 'logistics.warehouse.archive',
  params: { districtCode: '490' },
  one: SUPER_ADMIN,
  other: OTHER_SUPER,
  roster: [{ role: 'receiving', email: 'owner+r1@example.com' }],
  more: { role: 'receiving', email: 'owner+r2@example.com' },
};

describe.skipIf(!runs)(
  'a hub, a warehouse or the staff list changed while its form was open (§10.2 rule 5)',
  () => {
    let bench: Bench;

    beforeAll(async () => {
      bench = await openBench('seen', clock);
      await putPlaces(bench.db, NOW, {
        states: [[27, 'Maharashtra']],
        districts: [[490, 'Pune', 27]],
        subDistricts: [[4185, 'Haveli', 490, 27]],
      });
    });

    afterAll(async () => {
      await bench.close();
    });

    beforeEach(async () => {
      clock.set(NOW);
      for (const name of [HUBS, WAREHOUSES, STAFF_PLANS, 'outbox']) {
        await bench.db.collection(name).deleteMany({});
      }
    });

    describe.each([HUB, WAREHOUSE])('$what', (site) => {
      const body = (change: Record<string, unknown> = {}) => ({
        name: 'Haveli',
        addressLines: ['Plot 4, Market Yard'],
        pincode: '411037',
        phone: '02024260000',
        roster: site.roster,
        ...change,
      });
      /** Saves a minute after the last call, so each write has a time of its own. */
      const save = async (change: Record<string, unknown> = {}, actor: Actor = site.one) => {
        clock.advance(60_000);
        return bench.call(site.save, actor, { params: site.params, body: body(change) });
      };
      const saved = async (change: Record<string, unknown> = {}, actor: Actor = site.one) => {
        const answer = await save(change, actor);
        expect(answer).toMatchObject({ status: 200 });
        return answer.body as Saved;
      };
      const records = () =>
        bench.db.collection(site.collection).find({}).sort({ _id: 1 }).toArray();
      const refused = {
        status: 409,
        body: {
          error: {
            code: 'CONFLICT',
            message: `Someone changed this ${site.what} after you opened it, so nothing was saved.`,
          },
        },
      };

      it('does not write over what someone else saved after the form was opened', async () => {
        const opened = await saved({ seen: null });
        const theirs = await saved(
          { seen: opened.updatedAt, roster: [...site.roster, site.more] },
          site.other,
        );
        const audits = (await bench.audits()).length;
        expect(await save({ seen: opened.updatedAt, phone: '9876543210' })).toMatchObject(refused);
        expect(await records()).toMatchObject([
          { phone: '02024260000', roster: [...site.roster, site.more] },
        ]);
        expect((await bench.audits()).length).toBe(audits);
        // The form opened again has their change, and is saved.
        const mine = await saved({
          seen: theirs.updatedAt,
          phone: '9876543210',
          roster: theirs.roster,
        });
        expect(mine).toMatchObject({ phone: '9876543210', roster: [...site.roster, site.more] });
      });

      it('does not make a new one of a form opened before it was archived, nor a second one at once', async () => {
        const opened = await saved({ seen: null });
        expect(await save({ seen: null, phone: '9876543210' }, site.other)).toMatchObject(refused);
        clock.advance(60_000);
        const archive = () =>
          bench.call(site.archive, site.other, { params: site.params, body: { id: opened.id } });
        expect((await archive()).status).toBe(204);
        // The same values too: what they were is archived, so they would set up another.
        expect(await save({ seen: opened.updatedAt })).toMatchObject(refused);
        expect(await records()).toMatchObject([{ archived: true }]);
        const next = await saved({ seen: null });
        expect(next.id).not.toBe(opened.id);
        // Asked again of the one that is archived (D-548), it leaves the new one as it is.
        expect(await archive()).toMatchObject({
          status: 404,
          body: { error: { code: 'NOT_FOUND' } },
        });
        expect((await records()).filter((record) => !record['archived'])).toHaveLength(1);
      });

      it('takes the same values again as done, though its form is behind: an answer may be lost', async () => {
        const opened = await saved({ seen: null });
        const first = await saved({ seen: opened.updatedAt, phone: '9876543210' });
        const audits = (await bench.audits()).length;
        const before = await records();
        const again = await saved({ seen: opened.updatedAt, phone: '9876543210' }, site.other);
        expect(again).toEqual(first);
        expect(await records()).toEqual(before);
        expect((await bench.audits()).length).toBe(audits);
        // Each of its parts is looked at.
        for (const change of [
          { name: 'Haveli two' },
          { addressLines: ['Plot 4, Market Yard', 'Gultekdi'] },
          { pincode: '411001' },
          { phone: '9876543211' },
          { roster: [] },
          { roster: [{ ...site.roster[0], email: 'owner+other@example.com' }] },
        ]) {
          expect(
            await save({ seen: opened.updatedAt, phone: '9876543210', ...change }),
            JSON.stringify(change),
          ).toMatchObject(refused);
        }
      });

      it('saves a form of an app of before the check, which does not say what it saw', async () => {
        await saved();
        await saved({ roster: [...site.roster, site.more] }, site.other);
        expect(await saved({ phone: '9876543210' })).toMatchObject({
          phone: '9876543210',
          roster: site.roster,
        });
      });
    });

    describe('the staff list', () => {
      /** The starting list with these counts of the hub's and of the warehouse's roles. */
      const list = (deliveryPartner: number, pickPack: number) => ({
        hub: { ...DEFAULT_STAFF_PLAN.hub, deliveryPartner },
        warehouse: { ...DEFAULT_STAFF_PLAN.warehouse, pickPack },
      });
      /** Changes it a minute after the last call, so each write has a time of its own. */
      const change = async (
        plan: ReturnType<typeof list>,
        seen?: string | null,
        actor: Actor = MASTER,
      ) => {
        clock.advance(60_000);
        const body = { plan, reason: 'More people for the season.', seen };
        return bench.call('logistics.staff_plan.change', actor, { body });
      };
      const changed = async (...given: Parameters<typeof change>) => {
        const answer = await change(...given);
        expect(answer).toMatchObject({ status: 200, body: { plan: given[0] } });
        return answer.body as StaffPlanPage;
      };
      const page = async () =>
        (await bench.call('logistics.staff_plan.get', MASTER)).body as StaffPlanPage;
      const audits = async () =>
        (await bench.audits('logistics.staffPlan.changed')).map(({ actor }) => actor?.accountId);
      const refused = {
        status: 409,
        body: {
          error: {
            code: 'CONFLICT',
            message: 'Someone changed this staff list after you opened it, so nothing was saved.',
          },
        },
      };

      it('does not write over what someone else changed after the form was opened', async () => {
        const opened = await page();
        expect(opened.changedAt).toBeNull();
        const theirs = await changed(list(2, 5), opened.changedAt, OTHER_MASTER);
        expect(await change(list(4, 1), opened.changedAt)).toMatchObject(refused);
        expect(await page()).toEqual(theirs);
        expect(await audits()).toEqual([OTHER_MASTER.accountId]);
        // The form opened again has their change, and so has the list after it.
        const mine = await changed(list(4, 5), theirs.changedAt);
        expect(await change(list(4, 6), theirs.changedAt, OTHER_MASTER)).toMatchObject(refused);
        expect(await page()).toEqual(mine);
        expect(await audits()).toEqual([OTHER_MASTER.accountId, MASTER.accountId]);
      });

      it('takes the same list again as done, though its form is behind: an answer may be lost', async () => {
        const first = await changed(list(4, 1), null);
        expect(await changed(list(4, 1), null)).toEqual(first);
        expect(await audits()).toEqual([MASTER.accountId]);
        // A count of a hub's role and one of a warehouse's are both looked at.
        for (const other of [list(5, 1), list(4, 2)]) {
          expect(await change(other, null), JSON.stringify(other)).toMatchObject(refused);
        }
      });

      it('refuses a save that does not say what its form saw (D-544 rule 11)', async () => {
        expect(await change(list(2, 5))).toMatchObject({
          status: 400,
          body: {
            error: { code: 'VALIDATION_FAILED', details: { issues: [{ path: 'body.seen' }] } },
          },
        });
        expect((await page()).changedAt).toBeNull();
        expect(await audits()).toEqual([]);
      });
    });
  },
);
