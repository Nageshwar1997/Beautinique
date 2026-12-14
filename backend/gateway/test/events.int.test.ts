import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { Socket } from 'node:net';

import { opsFacadeOf } from '@beautinique/backend-events';
import { createMongoClient } from '@beautinique/backend-mongo';
import {
  createServerKit,
  createVerifier,
  type DeniedCall,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import {
  AUDIT_ENTRIES,
  createAuditService,
  releaseAuditSchema,
  type AuditService,
} from '@beautinique/service-audit';
import { systemClock } from '@beautinique/shared-clock';
import { defineAuditActions } from '@beautinique/shared-contracts';
import express from 'express';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

import { bundleDelivery, deniedToAudit, inboxRouter, splitDelivery } from '../src/events.ts';
import { bundleResolver, facadesByService, splitResolver } from '../src/resolver.ts';
import { close, serve } from './utils/http.ts';

// The tests' real MongoDB (`npm run infra:up -- backend`); always up in the CI.
const MONGO_PORT = Number(process.env['BQ_MONGO_PORT'] ?? 27017);
const MONGO_URI = `mongodb://127.0.0.1:${String(MONGO_PORT)}/?directConnection=true`;

function reachable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new Socket();
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(1_000);
    socket.once('connect', () => {
      done(true);
    });
    socket.once('timeout', () => {
      done(false);
    });
    socket.once('error', () => {
      done(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

const runs = process.env['CI'] !== undefined || (await reachable(MONGO_PORT));
if (!runs) console.warn('MongoDB does not answer: events.int.test.ts is skipped.');

// A producer that the gateway does not join: its events come the way a real one's will.
const fakeProducer = defineAuditActions('catalog', {
  'product.priceChanged': { description: 'A seller changed a price.', shown: ['pricePaise'] },
});

const recorded = (eventId: string) =>
  JSON.stringify({
    eventId,
    type: 'catalog.audit.recorded',
    version: 1,
    occurredAt: '2026-12-03T09:00:00.000Z',
    producer: 'catalog',
    aggregate: { type: 'product', id: 'prd-1', version: 2 },
    actor: { type: 'account', id: 'acc-1' },
    correlationId: eventId,
    causationId: eventId,
    data: {
      action: 'catalog.product.priceChanged',
      actor: {
        accountId: 'acc-1',
        personId: 'per-1',
        role: 'seller-owner',
        app: 'seller',
        sessionId: 'ses-1',
      },
      target: { type: 'product', id: 'prd-1' },
      scope: { type: 'seller', id: 'sel-1' },
      changes: [{ field: 'pricePaise', shown: true, before: 100, after: 90 }],
      reason: null,
      result: 'succeeded',
      ip: null,
      browser: null,
      requestId: eventId,
    },
  });

const denied = (requestId: string): DeniedCall => ({
  routeId: 'notify.inbox.list',
  permission: 'notify.inbox.read',
  actor: {
    accountId: 'acc-2',
    personId: 'per-2',
    app: 'customer',
    sessionId: 'ses-2',
    deviceId: 'dev-2',
    authenticator: false,
    grants: [],
  },
  requestId,
  ip: '203.0.113.7',
  userAgent: 'Mozilla/5.0 (test)',
  at: new Date('2026-12-03T09:00:00.000Z'),
});

const logger = () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() });

describe.skipIf(!runs)(
  'an audited action and a denied call reach audit in both modes (D-486 rules 2 and 5)',
  () => {
    const dbName = `bq_test_gateway_audit_${randomUUID().slice(0, 8)}`;
    const admin = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-gw-audit',
      maxPoolSize: 2,
    });
    let audit: AuditService | undefined;
    let server: Server | undefined;

    const openAudit = () => {
      const modules: ServiceModule[] = [];
      const facades = bundleResolver(() => modules);
      const opened = createAuditService({
        client: createMongoClient({ uri: MONGO_URI, appName: 'bq-test-gw-audit', maxPoolSize: 3 }),
        dbName,
        clock: systemClock,
        logger: logger(),
        facades,
        alert: () => undefined,
        actorOf: () => undefined,
        producers: [fakeProducer],
        every: () => () => undefined,
        tickMs: 3_600_000,
        bootDelayMs: 3_600_000,
      });
      modules.push(opened);
      audit = opened;
      return { audit: opened, modules, facades };
    };
    const entryOf = async (key: 'eventId' | 'requestId', value: string) =>
      admin
        .db(dbName)
        .collection(AUDIT_ENTRIES)
        .findOne({ [key]: value });

    beforeAll(async () => {
      await releaseAuditSchema(
        { where: 'development', uri: MONGO_URI, dbName },
        { clock: systemClock, owner: 'test' },
      );
    });

    afterEach(async () => {
      await audit?.stop();
      audit = undefined;
      await close(server);
      server = undefined;
    });

    afterAll(async () => {
      await admin.db(dbName).dropDatabase();
      await admin.close();
    });

    test('bundle: the event is a call to the inbox, the denied call a call to the facade', async () => {
      const { modules, facades } = openAudit();
      const delivery = bundleDelivery(() => modules);

      expect(
        await delivery.deliver({
          subscriber: 'audit',
          payload: recorded('evt-bundle'),
          attempt: 1,
          maxAttempts: 5,
        }),
      ).toBe('delivered');
      await deniedToAudit(facades)(denied('req-bundle'));

      expect(await entryOf('eventId', 'evt-bundle')).toMatchObject({
        service: 'catalog',
        result: 'succeeded',
        actor: { role: 'seller-owner' },
      });
      expect(await entryOf('requestId', 'req-bundle')).toMatchObject({
        service: 'notify',
        action: 'notify.inbox.list',
        result: 'denied',
      });
    });

    test("split: both are signed HTTP to audit's own process", async () => {
      const opened = openAudit().audit;
      const secret = randomBytes(32);
      const key = { id: 'split', secret };
      const verifier = createVerifier([key], systemClock);
      const kit = createServerKit({
        clock: systemClock,
        logger: logger(),
        actorOf: () => undefined,
      });
      const app = express();
      for (const { facade, implementation } of facadesByService(opened.facades)) {
        app.use(kit.facadeRouter(facade, implementation, { verifier, logger: logger() }));
      }
      app.use(inboxRouter(opened.inboxes ?? [], { verifier, logger: logger() }));
      const served = await serve(app);
      server = served.server;
      const port = Number(new URL(served.base).port);

      const delivery = splitDelivery({
        entries: [
          {
            service: 'audit',
            splitPort: port,
            subscribers: ['audit'],
            open: () => {
              throw new Error('not opened here');
            },
          },
        ],
        key,
        clock: systemClock,
        logger: logger(),
      });
      expect(
        await delivery.deliver({
          subscriber: 'audit',
          payload: recorded('evt-split'),
          attempt: 1,
          maxAttempts: 5,
        }),
      ).toBe('delivered');
      await deniedToAudit(splitResolver({ key, clock: systemClock, portOf: () => port }))(
        denied('req-split'),
      );

      expect(await entryOf('eventId', 'evt-split')).toMatchObject({ result: 'succeeded' });
      expect(await entryOf('requestId', 'req-split')).toMatchObject({ result: 'denied' });

      // Its part of the ops page is a second facade on the same signed path: both answer (D-508).
      const ops = splitResolver({ key, clock: systemClock, portOf: () => port })(
        opsFacadeOf('audit'),
      );
      expect(await ops.opsState({}, { actor: undefined, requestId: 'req-ops' })).toMatchObject({
        deadLetters: { open: 0, items: [] },
        failedTimers: [],
      });
    });
  },
);
