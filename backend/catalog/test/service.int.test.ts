import { opsFacadeOf, settingsFacadeOf } from '@beautinique/backend-events';
import { createFakeClock } from '@beautinique/shared-clock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { openBench, type Bench } from './utils/bench.ts';
import { integrationRuns } from './utils/mongo.ts';

const runs = await integrationRuns('service.int.test.ts');
const clock = createFakeClock(new Date('2026-12-30T06:00:00.000Z'));

describe.skipIf(!runs)('the catalog service in the bundle (docs/ARCHITECTURE.md §2)', () => {
  let bench: Bench;

  beforeAll(async () => {
    bench = await openBench('service', clock);
  });
  afterAll(async () => {
    await bench.close();
  });

  it('calls identity, logistics and media, and has its page of ops and of settings', () => {
    const { service, calls, facades, fakes } = bench.service;
    expect([service, calls, fakes]).toEqual(['catalog', ['identity', 'logistics', 'media'], []]);
    expect(facades.map(({ facade }) => facade.service)).toEqual([
      opsFacadeOf('catalog').service,
      settingsFacadeOf('catalog').service,
    ]);
  });

  it('is ready once its database, its dispatcher and its ticker are, and has its schema', async () => {
    const { readiness, probe } = bench.service;
    const ready = await Promise.all(
      readiness.map(async ({ name, check }) => [name, await check()] as const),
    );
    expect(ready).toEqual([
      ['mongo:catalog', true],
      ['dispatcher:catalog', true],
      ['ticker:catalog', true],
    ]);
    expect(await probe?.()).toEqual({
      outboxAgeSeconds: 0,
      deadLetters: 0,
      dbPoolWaitMs: expect.any(Number) as number,
    });
    const names = (await bench.db.listCollections({}, { nameOnly: true }).toArray()).map(
      ({ name }) => name,
    );
    expect(names).toEqual(
      expect.arrayContaining(['applications', 'seller_documents', 'sellers', 'brands']),
    );
  });

  it('takes identity’s news of a closed account, and nothing else (D-554 rule 12)', () => {
    const [inbox, ...more] = bench.service.inboxes ?? [];
    expect(more).toEqual([]);
    expect(inbox?.subscriber).toBe('catalog');
    expect([...(inbox?.takes ?? [])]).toEqual(['identity.account.erased@1']);
  });

  it('a stop ends it, and it is not ready any more', async () => {
    const other = await openBench('service_stop', clock);
    await other.close();
    const { readiness } = other.service;
    for (const { name, check } of readiness) {
      if (!name.startsWith('mongo:')) expect(await check()).toBe(false);
    }
  });
});
