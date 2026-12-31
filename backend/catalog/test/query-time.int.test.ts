import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import {
  catalogRoutes,
  SELLER_QUEUES,
  type SellerStore,
  type StoreContacts,
  type StoreStateReview,
} from '@beautinique/shared-contracts';
import type { CommandStartedEvent } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  ANDHRA,
  gstOf,
  leadOf,
  MAHARASHTRA,
  openBench,
  ownerOf,
  sellerOf,
  staffOf,
  type Bench,
} from './utils/bench.ts';
import { integrationRuns, readTimesOf, watchedClient } from './utils/mongo.ts';

const runs = await integrationRuns('query-time.int.test.ts');
const NOW = new Date('2026-12-30T06:00:00.000Z');
const clock = createFakeClock(NOW);
const ofState = (gstin: string) => ({ registrations: [{ stateCode: MAHARASHTRA, gstin }] });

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

      // What Seller Ops reads, and the appeal of the second one, which the Lead answers.
      const { id: documentId = '' } = second.documents[0] ?? {};
      for (const queue of SELLER_QUEUES) {
        await call('catalog.seller.queue', staff, { query: { queue } });
      }
      await call('catalog.seller.queue', staff, {
        query: { queue: 'toCheck', cursor: `${String(NOW.getTime())}.${'0'.repeat(24)}` },
      });
      await call('catalog.seller.counts', staff);
      await call('catalog.seller.review', staff, params(second.id));
      await call('catalog.seller.document', staff, {
        params: { applicationId: second.id, documentId },
      });
      const appeal = async () =>
        call('catalog.appeal.send', two, {
          body: { version: (await bench.read(two)).version, text: 'The proof is of 2027.' },
        });
      const lead = leadOf('e', NOW);
      const answered = async () => ({
        ...params(second.id),
        body: { version: (await bench.read(two)).version },
      });
      await appeal();
      await call('catalog.seller.review', lead, params(second.id));
      const { body } = await answered();
      await call('catalog.appeal.keep', lead, {
        ...params(second.id),
        body: { ...body, note: 'It ended in May.' },
      });
      // The first has their brand and their GSTIN by now.
      await bench.save(two, 'brand', { name: 'Meghna', relation: 'owner' });
      await bench.save(two, 'gst', ofState('27DUMMY0002Z1ZB'));
      await bench.add(two, 'gstCertificate', MAHARASHTRA);
      await bench.add(two, 'brandProof');
      await call('catalog.application.send', two, {
        body: { version: (await bench.read(two)).version },
      });
      await call('catalog.seller.reject', staff, {
        ...(await answered()),
        body: { ...(await answered()).body, problems },
      });
      await appeal();
      await call('catalog.appeal.take_back', two);

      // A third one is rejected and appeals, and the Lead approves it.
      const three = sellerOf('c', NOW);
      const sent = await bench.sent(three, {
        gst: ofState('27DUMMY0003Z1ZC'),
        brand: { name: 'Nila', relation: 'owner' },
      });
      await call('catalog.seller.reject', staff, {
        ...params(sent.id),
        body: { version: sent.version, problems },
      });
      await call('catalog.appeal.send', three, {
        body: { version: sent.version + 1, text: 'The proof is of 2027.' },
      });
      const { body: made } = await call('catalog.appeal.approve', lead, {
        ...params(sent.id),
        body: { version: sent.version + 2 },
      });

      // Its store, and one more state of it: sent, taken back, sent back and approved.
      const owner = ownerOf('c', NOW, (made as { sellerId: string }).sellerId);
      await call('catalog.store.mine', owner);
      const contacts = await call('catalog.store_contacts.mine', owner);
      const { version: opened, value } = contacts.body as StoreContacts;
      await call('catalog.store_contacts.change', owner, {
        body: {
          version: opened,
          value: { ...value, customerCare: { ...value.customerCare, phone: '02024260009' } },
        },
      });
      const state = { stateCode: String(ANDHRA) };
      const signed = await call('catalog.store_state.upload', owner, {
        params: state,
        body: { type: 'pdf', bytes: 10 },
      });
      const certificate = (signed.body as { documentId: string }).documentId;
      const file = bench.files.get(certificate);
      if (file !== undefined) file.state = 'ready';
      await call('catalog.store_state.document', owner, {
        params: { ...state, documentId: certificate },
      });
      const sendState = async () => {
        const { states } = (await bench.call('catalog.store.mine', owner)).body as SellerStore;
        const version = states.find(({ stateCode }) => stateCode === ANDHRA)?.version ?? 0;
        await call('catalog.store_state.send', owner, {
          params: state,
          body: { version, gstin: gstOf(ANDHRA).registrations[0]?.gstin },
        });
        const waiting = await call('catalog.store_state.queue', staff);
        const [item] = (waiting.body as { items: StoreStateReview[] }).items;
        if (item === undefined) throw new Error('The state is not on the list.');
        return { params: { requestId: item.requestId }, body: { version: item.version } };
      };
      await sendState();
      await call('catalog.store_state.take_back', owner, { params: state });
      const again = await sendState();
      await call('catalog.store_state.open_document', staff, { params: again.params });
      await call('catalog.store_state.reject', staff, {
        ...again,
        body: { ...again.body, reason: 'numberMismatch', note: null },
      });
      await call('catalog.store_state.approve', staff, await sendState());

      expect([...called].sort()).toEqual(
        Object.values(catalogRoutes)
          .map(({ id }) => id)
          .sort(),
      );
    });
  },
);
