import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createVerifier, type SigningKey } from '@beautinique/backend-server-kit';
import { EVENT_MAX_BYTES } from '@beautinique/shared-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createInboxEndpoint,
  inboxPath,
  inProcessDelivery,
  signedHttpDelivery,
} from '../src/delivery.ts';
import type { DeliveryRequest, DeliveryStatus, Inbox } from '../src/inbox.ts';
import { clockAt, recordingLogger } from './utils/fixtures.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { fetchWithin } = createWaits();

const KEY: SigningKey = { id: 'k1', secret: 'test-signing-secret-of-the-events' };

function fakeInbox(
  subscriber: string,
  answer: (request: DeliveryRequest) => Promise<DeliveryStatus>,
): Inbox & {
  received: DeliveryRequest[];
} {
  const received: DeliveryRequest[] = [];
  return {
    subscriber,
    takes: new Set(['commerce.order.placed@1']),
    received,
    receive(request) {
      received.push(request);
      return answer(request);
    },
  };
}

const request = (subscriber = 'finance'): DeliveryRequest => ({
  subscriber,
  payload: '{"eventId":"e1","type":"commerce.order.placed","version":1,"producer":"commerce"}',
  attempt: 2,
  maxAttempts: 8,
});

describe('in-process delivery: a bundle (docs/ARCHITECTURE.md §3 rule 2)', () => {
  it("SR-071: gives the try to the subscriber's inbox and brings back its answer", async () => {
    const finance = fakeInbox('finance', () => Promise.resolve('delivered'));
    const transport = inProcessDelivery([finance]);

    expect(await transport.deliver(request())).toBe('delivered');
    expect(finance.received).toEqual([request()]);
    expect([...transport.subscribers]).toEqual(['finance']);
  });

  it('SR-071: a subscriber with no inbox here is a failure, and two inboxes of one subscriber are refused', async () => {
    const transport = inProcessDelivery([fakeInbox('finance', () => Promise.resolve('delivered'))]);
    expect(await transport.deliver(request('notify'))).toBe('failed');
    expect(() =>
      inProcessDelivery([
        fakeInbox('finance', () => Promise.resolve('delivered')),
        fakeInbox('finance', () => Promise.resolve('delivered')),
      ]),
    ).toThrow('The inbox of finance is given twice.');
  });
});

describe('signed HTTP delivery: a split (SR-071)', () => {
  let server: Server;
  let baseUrl: string;
  let answer: (request: DeliveryRequest) => Promise<DeliveryStatus> = () =>
    Promise.resolve('delivered');
  const finance = fakeInbox('finance', (given) => answer(given));
  const clock = clockAt();
  const logger = recordingLogger();
  let endpoint: ReturnType<typeof createInboxEndpoint>;
  let raw: ((body: string) => { status: number; body: string }) | undefined;

  // Made for each test, not while the file is collected: a change that makes it throw then fails
  // the test (docs/LESSONS.md §6).
  beforeEach(() => {
    endpoint = createInboxEndpoint(finance, { verifier: createVerifier([KEY], clock), logger });
  });

  beforeAll(async () => {
    server = createServer((incoming, outgoing) => {
      let body = '';
      incoming.setEncoding('utf8');
      incoming.on('data', (chunk: string) => {
        body += chunk;
      });
      incoming.on('end', () => {
        if (raw !== undefined) {
          const forced = raw(body);
          outgoing
            .writeHead(forced.status, { 'content-type': 'application/json' })
            .end(forced.body);
          return;
        }
        if (incoming.url !== inboxPath('finance')) {
          outgoing.writeHead(404).end();
          return;
        }
        const headers = Object.fromEntries(
          Object.entries(incoming.headers).map(([name, value]) => [
            name,
            Array.isArray(value) ? value[0] : value,
          ]),
        );
        // An endpoint that throws, or gives no answer to write, is a 500, as a server answers it.
        Promise.resolve()
          .then(() => endpoint({ headers, body }))
          .then((result) => {
            outgoing
              .writeHead(result.status, { 'content-type': 'application/json' })
              .end(JSON.stringify(result.body));
          })
          .catch(() => {
            outgoing.writeHead(500).end();
          });
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  const transport = (key: SigningKey = KEY) =>
    signedHttpDelivery({ baseUrls: { finance: baseUrl }, key, clock, logger, send: fetchWithin });

  it('SR-071: a signed try reaches the inbox with its payload and count, and its answer comes back', async () => {
    raw = undefined;
    for (const status of ['delivered', 'failed', 'dead', 'unavailable'] as const) {
      answer = () => Promise.resolve(status);
      expect(await transport().deliver(request())).toBe(status);
    }
    expect(finance.received.at(-1)).toEqual(request());
  });

  it('SR-071: a try signed with a key the inbox does not know is turned away (401) and counts as failed', async () => {
    raw = undefined;
    const before = finance.received.length;
    expect(
      await transport({ id: 'k2', secret: 'another-secret-of-the-events' }).deliver(request()),
    ).toBe('failed');
    expect(finance.received).toHaveLength(before);
  });

  it('AC-PLATFORM-5: a 5xx or no answer is "down" (unavailable), not counted; a bad answer is failed', async () => {
    raw = () => ({ status: 503, body: '{}' });
    expect(await transport().deliver(request())).toBe('unavailable');
    raw = () => ({ status: 200, body: '{"status":"maybe"}' });
    expect(await transport().deliver(request())).toBe('failed');
    raw = () => ({ status: 200, body: 'not json' });
    expect(await transport().deliver(request())).toBe('failed');
    raw = undefined;

    const unreachable = signedHttpDelivery({
      baseUrls: { finance: 'http://127.0.0.1:1' },
      key: KEY,
      clock,
      logger,
    });
    expect(await unreachable.deliver(request())).toBe('unavailable');
    expect(await transport().deliver(request('notify'))).toBe('failed');
  });

  it('AC-PLATFORM-5: the body of a 5xx is let go, so its connection is free again; one with no body is down too', async () => {
    const answers = [
      new Response('{"error":"down"}', { status: 503 }),
      new Response(null, { status: 502 }),
    ];
    const down = signedHttpDelivery({
      baseUrls: { finance: baseUrl },
      key: KEY,
      clock,
      logger,
      send: () => Promise.resolve(answers.shift() as Response),
    });
    const [withBody] = answers;
    expect(await down.deliver(request())).toBe('unavailable');
    expect(withBody?.bodyUsed).toBe(true);
    expect(await down.deliver(request())).toBe('unavailable');
    expect(answers).toEqual([]);
  });

  it('SR-071: a send that throws is "down"; the subscribers are checked at boot', async () => {
    const send = vi.fn(() => Promise.reject(new TypeError('fetch failed')));
    const failing = signedHttpDelivery({
      baseUrls: { finance: baseUrl },
      key: KEY,
      clock,
      logger,
      send,
    });
    expect(await failing.deliver(request())).toBe('unavailable');
    expect(() =>
      signedHttpDelivery({ baseUrls: { shop: baseUrl }, key: KEY, clock, logger }),
    ).toThrow(RangeError);
  });

  it('SR-071: a send with its JSON body; what is not 200, a 500, or no way through is told in the log', async () => {
    const sent: RequestInit[] = [];
    const answering = (status: number, body: unknown) =>
      signedHttpDelivery({
        baseUrls: { finance: baseUrl },
        key: KEY,
        clock,
        logger,
        send: (_url, init) => {
          sent.push(init ?? {});
          return Promise.resolve(new Response(JSON.stringify(body), { status }));
        },
      });
    const before = logger.lines.length;

    expect(await answering(200, { status: 'failed' }).deliver(request())).toBe('failed');
    expect(logger.lines).toHaveLength(before);
    expect((sent[0]?.headers as Record<string, string>)['content-type']).toBe('application/json');
    expect(await answering(500, { status: 'delivered' }).deliver(request())).toBe('unavailable');
    expect(await answering(401, { status: 'delivered' }).deliver(request())).toBe('failed');
    // A 200 whose answer is refused is a failed try too, and the log says what was wrong with it.
    expect(await answering(200, { status: 'done' }).deliver(request())).toBe('failed');
    expect(await answering(200, 'done').deliver(request())).toBe('failed');
    expect(logger.lines.slice(before)).toStrictEqual([
      {
        level: 'error',
        fields: { subscriber: 'finance', status: 401, issues: undefined },
        message: 'A subscriber would not take an event.',
      },
      {
        level: 'error',
        fields: {
          subscriber: 'finance',
          status: 200,
          issues: ['status must be delivered, failed, dead or unavailable.'],
        },
        message: 'A subscriber would not take an event.',
      },
      {
        level: 'error',
        fields: {
          subscriber: 'finance',
          status: 200,
          issues: ['An answer is { status } and nothing else.'],
        },
        message: 'A subscriber would not take an event.',
      },
    ]);

    const thrown = new TypeError('fetch failed');
    const failing = signedHttpDelivery({
      baseUrls: { finance: baseUrl },
      key: KEY,
      clock,
      logger,
      send: () => Promise.reject(thrown),
    });
    expect(await failing.deliver(request())).toBe('unavailable');
    expect(logger.lines.at(-1)).toEqual({
      level: 'warn',
      fields: { subscriber: 'finance', err: thrown },
      message: 'A subscriber could not be reached.',
    });
  });

  it('SR-036: a body the endpoint turns away is told field by field, with the request id', async () => {
    const { signCall } = await import('@beautinique/backend-server-kit');
    const call = (body: string) =>
      endpoint({
        headers: {
          ...signCall(KEY, 'events.finance', body, clock.now(), crypto.randomUUID()),
          'x-request-id': 'req-events-1',
        },
        body,
      });
    const issuesOf = async (body: string) => {
      const result = await call(body);
      expect(result.status, body).toBe(400);
      const { error } = result.body as {
        error: { requestId: string; details: { issues: { path: string; message: string }[] } };
      };
      expect(error.requestId).toBe('req-events-1');
      return error.details.issues;
    };
    const good = { payload: 'x', attempt: 1, maxAttempts: 8 };
    const cases: [unknown, string, string][] = [
      [{ ...good, payload: 7 }, 'body.payload', 'payload is required.'],
      [
        { ...good, payload: 'x'.repeat(EVENT_MAX_BYTES + 1) },
        'body.payload',
        `payload must be at most ${String(EVENT_MAX_BYTES)} characters.`,
      ],
      [{ ...good, attempt: 'one' }, 'body.attempt', 'attempt must be a number.'],
      [{ ...good, attempt: 1.5 }, 'body.attempt', 'attempt must be a whole number.'],
      [{ ...good, attempt: 0 }, 'body.attempt', 'attempt must be at least 1.'],
      [{ ...good, maxAttempts: 'eight' }, 'body.maxAttempts', 'maxAttempts must be a number.'],
      [{ ...good, maxAttempts: 8.5 }, 'body.maxAttempts', 'maxAttempts must be a whole number.'],
      [{ ...good, maxAttempts: 0 }, 'body.maxAttempts', 'maxAttempts must be at least 1.'],
      [[good], 'body', 'A delivery is { payload, attempt, maxAttempts } and nothing else.'],
    ];
    for (const [body, path, message] of cases) {
      expect(await issuesOf(JSON.stringify(body))).toEqual([{ path, message }]);
    }
    expect(await issuesOf('not json')).toEqual([
      { path: 'body', message: 'The body must be JSON.' },
    ]);
  });

  it('SR-036: the endpoint takes only a signed body of { payload, attempt, maxAttempts }', async () => {
    const { signCall } = await import('@beautinique/backend-server-kit');
    const call = (body: string) =>
      endpoint({
        headers: signCall(KEY, 'events.finance', body, clock.now(), crypto.randomUUID()),
        body,
      });

    expect((await call('not json')).status).toBe(400);
    const extra = await call(
      JSON.stringify({ payload: 'x', attempt: 1, maxAttempts: 8, more: true }),
    );
    expect(extra.status).toBe(400);
    const zero = await call(JSON.stringify({ payload: 'x', attempt: 0, maxAttempts: 8 }));
    expect(zero).toMatchObject({ status: 400 });
    expect(JSON.stringify(zero.body)).toContain('body.attempt');
    // Signed for another inbox: turned away.
    const body = JSON.stringify({ payload: 'x', attempt: 1, maxAttempts: 8 });
    const other = await endpoint({
      headers: signCall(KEY, 'events.notify', body, clock.now(), 'n-1'),
      body,
    });
    expect(other.status).toBe(401);
  });

  it('SR-077: an inbox that throws is a 500 that says nothing of it, and it is logged', async () => {
    raw = undefined;
    answer = () => Promise.reject(new TypeError('a bug with secret-value-42'));
    const { signCall } = await import('@beautinique/backend-server-kit');
    const body = JSON.stringify({ payload: 'x', attempt: 1, maxAttempts: 8 });
    const result = await endpoint({
      headers: signCall(KEY, 'events.finance', body, clock.now(), 'n-2'),
      body,
    });

    expect(result.status).toBe(500);
    expect(JSON.stringify(result.body)).not.toContain('secret-value-42');
    expect(logger.lines.at(-1)).toMatchObject({
      level: 'error',
      fields: { subscriber: 'finance' },
      message: 'An inbox call failed.',
    });
    expect(logger.lines.at(-1)?.fields['err']).toBeInstanceOf(TypeError);
    expect(logger.lines.at(-1)?.fields['requestId']).toEqual(expect.any(String));

    // A call it turns away by its own rule (a 401) is no fault of the inbox: nothing is logged.
    const before = logger.lines.length;
    const unsigned = await endpoint({ headers: {}, body });
    expect(unsigned.status).toBe(401);
    expect(logger.lines).toHaveLength(before);
  });
});
