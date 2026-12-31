import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';

import {
  createFacadeClient,
  createVerifier,
  inProcessTransport,
  type DeniedCall,
  type FacadeResolver,
  type ServiceInbox,
  type ServiceModule,
} from '@beautinique/backend-server-kit';
import { auditFacade, type DeniedCallInput } from '@beautinique/service-audit/facade';
import { createFakeClock } from '@beautinique/shared-clock';
import express from 'express';
import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  assertInboxes,
  BROWSER_MAX,
  bundleDelivery,
  deniedToAudit,
  inboxRouter,
  splitDelivery,
} from '../src/events.ts';
import { SERVICES_JOINED, type ServiceEntry } from '../src/registry.ts';
import { close, serve } from './utils/http.ts';

const clock = createFakeClock(new Date('2026-12-03T09:00:00.000Z'));
const request = { subscriber: 'audit', payload: '{"eventId":"evt-1"}', attempt: 1, maxAttempts: 5 };
const logger = () => ({ error: vi.fn(), warn: vi.fn() });

// An inbox that takes every event, and the function that saw them.
function fakeInbox(subscriber: string) {
  const receive = vi.fn<ServiceInbox['receive']>(() => Promise.resolve('delivered'));
  const inbox: ServiceInbox = {
    subscriber,
    takes: new Set(['catalog.audit.recorded@1']),
    receive,
  };
  return { inbox, receive };
}
const inboxOf = (subscriber: string): ServiceInbox => fakeInbox(subscriber).inbox;

function moduleOf(service: ServiceModule['service'], inboxes?: ServiceInbox[]): ServiceModule {
  return {
    service,
    facades: [],
    calls: [],
    readiness: [],
    fakes: [],
    ...(inboxes === undefined ? {} : { inboxes }),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };
}

const entryOf = (
  service: ServiceEntry['service'],
  splitPort: number,
  subscribers?: string[],
): ServiceEntry => ({
  service,
  splitPort,
  ...(subscribers === undefined ? {} : { subscribers }),
  open: () => {
    throw new Error('not opened here');
  },
});

describe('the registry joins audit (D-486 rule 10) and identity (D-488)', () => {
  test('audit after notify on 8003, identity after audit on 8004, each with its one inbox', () => {
    expect(SERVICES_JOINED.map((entry) => [entry.service, entry.splitPort])).toEqual([
      ['logs', 8001],
      ['notify', 8002],
      ['audit', 8003],
      ['identity', 8004],
      ['media', 8005],
      ['logistics', 8006],
      ['catalog', 8007],
    ]);
    expect(SERVICES_JOINED.find((entry) => entry.service === 'audit')?.subscribers).toEqual([
      'audit',
    ]);
    // People's news comes to notify as the other services' events (D-541).
    expect(SERVICES_JOINED.find((entry) => entry.service === 'notify')?.subscribers).toEqual([
      'notify',
    ]);
    // An approved seller comes to identity, for the role in the store (D-553 rule 7).
    expect(SERVICES_JOINED.find((entry) => entry.service === 'identity')?.subscribers).toEqual([
      'identity',
    ]);
    // Identity's news of a closed account comes to every service that has something of it (D-554).
    for (const service of ['media', 'catalog']) {
      const entry = SERVICES_JOINED.find((one) => one.service === service);
      expect(entry?.subscribers).toEqual([service]);
    }
  });
});

describe('the registry joins media, logistics and catalog in the bundle too (D-495, D-528, D-552)', () => {
  test('the process that runs live joins every service, catalog last', () => {
    expect(SERVICES_JOINED.map((entry) => entry.service)).toEqual([
      'logs',
      'notify',
      'audit',
      'identity',
      'media',
      'logistics',
      'catalog',
    ]);
  });
});

/** The inboxes of the registry, in its order. */
const EVERY_INBOX = ['notify', 'audit', 'identity', 'media', 'catalog'];

describe('bundle mode: an event is a call to the inbox in the process (D-486 rule 2)', () => {
  test('the inboxes are looked up at the delivery; a subscriber with none is a failed try', async () => {
    const modules: ServiceModule[] = [];
    const delivery = bundleDelivery(() => modules);
    expect([...delivery.subscribers]).toEqual([]);
    expect(await delivery.deliver(request)).toBe('failed');

    const { inbox, receive } = fakeInbox('audit');
    modules.push(moduleOf('logs'), moduleOf('audit', [inbox]));
    expect([...delivery.subscribers]).toEqual(['audit']);
    expect(await delivery.deliver(request)).toBe('delivered');
    expect(receive).toHaveBeenCalledWith(request);
    expect(await delivery.deliver({ ...request, subscriber: 'finance' })).toBe('failed');
  });

  test('a producer opened before its subscriber has its way in from the registry (D-522)', async () => {
    const modules: ServiceModule[] = [];
    const delivery = bundleDelivery(() => modules, SERVICES_JOINED);
    // Notify opens before audit, and its dispatcher checks its subscriber at its start.
    expect(SERVICES_JOINED.map((entry) => entry.service).indexOf('notify')).toBeLessThan(
      SERVICES_JOINED.map((entry) => entry.service).indexOf('audit'),
    );
    expect([...delivery.subscribers]).toEqual(EVERY_INBOX);
    // Until audit is open, a try fails and the dispatcher tries again later.
    expect(await delivery.deliver(request)).toBe('failed');
    const { inbox } = fakeInbox('audit');
    modules.push(moduleOf('audit', [inbox]));
    expect([...delivery.subscribers]).toEqual(EVERY_INBOX);
    expect(await delivery.deliver(request)).toBe('delivered');
  });

  test('the opened inboxes must be the ones the registry names, each once', () => {
    const audit = entryOf('audit', 8003, ['audit']);
    const logs = entryOf('logs', 8001);
    expect(() => {
      assertInboxes([logs, audit], [moduleOf('logs'), moduleOf('audit', [inboxOf('audit')])]);
    }).not.toThrow();
    expect(() => {
      assertInboxes([logs, audit], [moduleOf('audit')]);
    }).toThrow('audit has the inboxes none, and the registry names audit.');
    expect(() => {
      assertInboxes([logs], [moduleOf('logs', [inboxOf('logs')])]);
    }).toThrow('logs has the inboxes logs, and the registry names none.');
    expect(() => {
      assertInboxes(
        [entryOf('audit', 8003, ['audit', 'audit'])],
        [moduleOf('audit', [inboxOf('audit'), inboxOf('audit')])],
      );
    }).toThrow('The inbox of audit is given twice.');
  });
});

describe('split mode: an event is signed HTTP to the inbox of its process (D-486 rule 2, SR-071)', () => {
  let server: Server | undefined;
  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  const start = async (inbox: ServiceInbox, secret: Buffer) => {
    const app = express();
    const log = logger();
    app.use(
      inboxRouter([inbox], {
        verifier: createVerifier([{ id: 'split', secret }], clock),
        logger: log,
      }),
    );
    const served = await serve(app);
    server = served.server;
    return { port: Number(new URL(served.base).port), log };
  };

  test('a signed delivery reaches the inbox; one signed with another key does not', async () => {
    const secret = randomBytes(32);
    const { inbox, receive } = fakeInbox('audit');
    const { port } = await start(inbox, secret);
    const entries = [entryOf('logs', 1), entryOf('audit', port, ['audit'])];

    const delivery = splitDelivery({
      entries,
      key: { id: 'split', secret },
      clock,
      logger: logger(),
    });
    expect([...delivery.subscribers]).toEqual(['audit']);
    expect(await delivery.deliver(request)).toBe('delivered');
    expect(receive).toHaveBeenCalledWith(request);

    const stranger = splitDelivery({
      entries,
      key: { id: 'split', secret: randomBytes(32) },
      clock,
      logger: logger(),
    });
    expect(await stranger.deliver(request)).not.toBe('delivered');
    expect(receive).toHaveBeenCalledTimes(1);
  });
});

describe('a denied call goes to audit (AC-AUDIT-2, D-486 rule 5)', () => {
  const denied = (change: Partial<DeniedCall> = {}): DeniedCall => ({
    routeId: 'notify.inbox.list',
    permission: 'notify.inbox.read',
    actor: {
      accountId: 'acc-1',
      personId: 'per-1',
      app: 'customer',
      sessionId: 'ses-1',
      deviceId: 'dev-1',
      authenticator: false,
      grants: [],
    },
    requestId: 'req-1',
    ip: '203.0.113.7',
    userAgent: 'Mozilla/5.0 (test)',
    at: new Date('2026-12-03T09:00:00.000Z'),
    ...change,
  });

  test("as audit's recordDenied takes it: the person, never the grants or the device", async () => {
    const taken: DeniedCallInput[] = [];
    const client = createFacadeClient(
      auditFacade,
      inProcessTransport(auditFacade, {
        recordDenied: (input) => {
          taken.push(input);
          return Promise.resolve(null);
        },
        recordSecurity: () => Promise.resolve(null),
        countSecurity: () => Promise.resolve(null),
        recordAction: () => Promise.resolve(null),
      }),
    );
    const report = deniedToAudit((() => client) as unknown as FacadeResolver);

    await report(denied());
    await report(denied({ ip: '', userAgent: '' }));
    await report(denied({ ip: null, userAgent: 'x'.repeat(BROWSER_MAX + 10) }));

    expect(taken[0]).toEqual({
      routeId: 'notify.inbox.list',
      permission: 'notify.inbox.read',
      actor: { accountId: 'acc-1', personId: 'per-1', app: 'customer', sessionId: 'ses-1' },
      requestId: 'req-1',
      ip: '203.0.113.7',
      browser: 'Mozilla/5.0 (test)',
      at: '2026-12-03T09:00:00.000Z',
    });
    expect([taken[1]?.ip, taken[1]?.browser]).toEqual([null, null]);
    expect([taken[2]?.ip, taken[2]?.browser]).toEqual([null, 'x'.repeat(BROWSER_MAX)]);
  });
});
