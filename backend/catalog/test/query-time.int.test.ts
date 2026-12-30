import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import { catalogRoutes } from '@beautinique/shared-contracts';
import type { CommandStartedEvent } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAHARASHTRA, openBench, sellerOf, staffOf, type Bench } from './utils/bench.ts';
import { integrationRuns, readTimesOf, watchedClient } from './utils/mongo.ts';

const runs = await integrationRuns('query-time.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);

describe.skipIf(!runs)(
  'docs/ARCHITECTURE.md §10.2 rule 3: the time of the reads of a request',
  () => {
    let bench: Bench;
    let started: CommandStartedEvent[];

    beforeAll(async () => {
      const watched = watchedClient('catalog-query-time');
      started = watched.started;
      bench = await openBench('query_time', clock, { client: watched.client });
    });
    afterAll(async () => {
      await bench.close();
    });

    it('every route: each read outside a transaction ends on the server after 2 seconds', async () => {
      const [one, two] = [sellerOf('a', NOW), sellerOf('b', NOW)];
      const called = new Set<string>();
      const call: Bench['call'] = async (routeId, actor, input) => {
        started.length = 0;
        const answer = await bench.call(routeId, actor, input);
        const reads = readTimesOf(started);
        expect({ routeId, code: answer.code }).toEqual({ routeId, code: undefined });
        expect({ routeId, reads }).toEqual({
          routeId,
          reads: reads.map((read) => read.replace(/\S+$/, String(QUERY_MAX_TIME_MS))),
        });
        called.add(routeId);
        return answer;
      };

      for (const [actor, gst] of [
        [one, MAHARASHTRA],
        [two, MAHARASHTRA],
      ] as const) {
        started.length = 0;
        await bench.fill(actor);
        // The start, the saves and the files of `fill`: every read of theirs has its time too.
        expect(
          readTimesOf(started).filter((read) => !read.endsWith(String(QUERY_MAX_TIME_MS))),
        ).toEqual([]);
        await call('catalog.application.start', actor);
        await call('catalog.application.options', actor);
        await call('catalog.application.mine', actor);
        const { business, brand, contacts, gst: tax } = await bench.read(actor);
        for (const [section, body] of Object.entries({ business, brand, contacts, gst: tax })) {
          await call(`catalog.application.${section}`, actor, { body });
        }
        const signed = await call('catalog.document.upload', actor, {
          body: { kind: 'gstCertificate', stateCode: gst, type: 'pdf', bytes: 10 },
        });
        const { documentId } = signed.body as { documentId: string };
        const file = bench.files.get(documentId);
        if (file !== undefined) file.state = 'ready';
        await call('catalog.document.add', actor, { params: { documentId } });
        await call('catalog.document.link', actor, { params: { documentId } });
        const proof = await bench.add(actor, 'brandProof');
        await call('catalog.document.remove', actor, { params: { documentId: proof } });
        const send = async () =>
          call('catalog.application.send', actor, {
            body: { version: (await bench.read(actor)).version },
          });
        await send();
        await call('catalog.application.take_back', actor);
        await send();
      }

      const staff = staffOf('f', NOW);
      const [first, second] = [await bench.read(one), await bench.read(two)];
      const params = (applicationId: string) => ({ params: { applicationId } });
      const problems = [{ section: 'brand', reason: 'other', note: 'See the proof.' }];
      // Each twice: the second finds the first.
      for (let time = 0; time < 2; time += 1) {
        await call('catalog.seller.approve', staff, {
          ...params(first.id),
          body: { version: first.version },
        });
        await call('catalog.seller.reject', staff, {
          ...params(second.id),
          body: { version: second.version, problems },
        });
      }
      expect([...called].sort()).toEqual(
        Object.values(catalogRoutes)
          .map(({ id }) => id)
          .sort(),
      );
    });
  },
);
