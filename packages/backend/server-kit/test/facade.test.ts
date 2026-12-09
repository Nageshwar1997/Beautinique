import { createFakeClock } from '@beautinique/shared-clock';
import { array, number, strictObject, string, undefined as nothing, ZodError } from 'zod';
import { describe, expect, it, vi } from 'vitest';

import { grant, actorOf, NOW, orderRead } from './utils/fixtures.ts';
import { MAX_ISSUES } from '../src/decode.ts';
import { AppError, notFound } from '../src/errors.ts';
import {
  answerFacadeCall,
  createFacadeClient,
  createFacadeEndpoint,
  defineFacade,
  FACADE_CALL_TIMEOUT_MS,
  facadePath,
  inProcessTransport,
  signedHttpTransport,
  type FacadeImplementation,
  type FacadeTransport,
} from '../src/facade.ts';
import { createVerifier, signCall, type SigningKey } from '../src/signing.ts';

const orderIn = strictObject(
  { orderId: string('orderId is required.') },
  'The input takes orderId only.',
);
const orderOut = strictObject(
  { orderId: string('orderId is required.'), status: string('status is required.') },
  'The answer has orderId and status only.',
);

// Built in each test that uses them, not while the file is collected: a change that makes the
// building throw then fails that test (docs/LESSONS.md §6).
const fixtures = () => {
  const commerce = defineFacade('commerce', {
    getOrder: { input: orderIn, output: orderOut },
    ping: {
      input: strictObject({}, 'The input is empty.'),
      output: strictObject({ ok: string('ok is required.') }, 'The answer has ok only.'),
    },
  });
  return { commerce };
};
type Commerce = ReturnType<typeof fixtures>['commerce'];

const key: SigningKey = { id: 'k1', secret: 'a-test-secret-of-the-test-only' };
const call = { actor: actorOf([grant(orderRead)]), requestId: 'req-1' };

function implementation() {
  const seen: unknown[] = [];
  const implemented: FacadeImplementation<Commerce['methods']> = {
    getOrder: (input, context) => {
      seen.push(input, context);
      if (input.orderId === 'gone') return Promise.reject(notFound());
      if (input.orderId === 'leaky')
        return Promise.resolve({ orderId: 'leaky', status: 'x', phone: '9876543210' } as never);
      if (input.orderId === 'boom') return Promise.reject(new Error('db password=hunter2'));
      return Promise.resolve({ orderId: input.orderId, status: 'open' });
    },
    ping: () => Promise.resolve({ ok: 'yes' }),
  };
  return { implemented, seen };
}

// The two modes, made the same way: a bundle (a function call) and a split (signed HTTP, sent to
// the endpoint of the service that owns the facade without a network).
function modes() {
  const clock = createFakeClock(NOW);
  const logger = { error: vi.fn() };
  const { commerce } = fixtures();
  const { implemented, seen } = implementation();
  const endpoint = createFacadeEndpoint(commerce, implemented, {
    verifier: createVerifier([key], clock),
    logger,
  });
  const send = ((url: string, init: RequestInit) => {
    const method = new URL(url).pathname.split('/').pop() as string;
    const headers = Object.fromEntries(
      Object.entries(init.headers as Record<string, string>).map(([name, value]) => [
        name.toLowerCase(),
        value,
      ]),
    );
    return endpoint(method, { headers, body: init.body as string }).then(
      (answer) => new Response(JSON.stringify(answer.body), { status: answer.status }),
    );
  }) as typeof fetch;
  let nonce = 0;
  const split = signedHttpTransport({
    baseUrl: 'http://commerce.internal:4000',
    key,
    clock,
    send,
    nonce: () => `nonce-${String((nonce += 1))}`,
  });
  return {
    clock,
    logger,
    seen,
    endpoint,
    bundle: createFacadeClient(commerce, inProcessTransport(commerce, implemented)),
    split: createFacadeClient(commerce, split),
  };
}

describe('defineFacade', () => {
  it('SR-071: a facade is of a service of the list, and its calls are in camelCase', () => {
    const { commerce } = fixtures();
    expect(commerce.service).toBe('commerce');
    expect(Object.isFrozen(commerce)).toBe(true);
    expect(() => defineFacade('shop' as never, {})).toThrow(
      'The facade of shop is not of a service of the list.',
    );
    expect(() =>
      defineFacade('commerce', { 'get-order': { input: orderIn, output: orderOut } }),
    ).toThrow('The call get-order of the facade of commerce is not in camelCase.');
    expect(facadePath('commerce', 'getOrder')).toBe('/internal/commerce/getOrder');
  });
});

describe('a facade in the two modes (docs/ARCHITECTURE.md §2.4 rule 10, SR-071)', () => {
  it.each(['bundle', 'split'] as const)(
    'SR-071: %s: the call gives what the owner answers, and the owner sees the actor and the request id',
    async (mode) => {
      const { seen, ...all } = modes();

      const answer = await all[mode].getOrder({ orderId: 'o1' }, call);

      expect(answer).toEqual({ orderId: 'o1', status: 'open' });
      expect(seen).toEqual([{ orderId: 'o1' }, call]);
      expect(await all[mode].ping({}, { actor: undefined, requestId: 'req-2' })).toEqual({
        ok: 'yes',
      });
    },
  );

  it.each(['bundle', 'split'] as const)(
    'SR-071: %s: an error of the owner is the same AppError',
    async (mode) => {
      const all = modes();

      const error = await all[mode]
        .getOrder({ orderId: 'gone' }, call)
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
        message: 'This was not found.',
      });
    },
  );

  it.each(['bundle', 'split'] as const)(
    'SR-036: %s: a field that the facade does not name never leaves the owner',
    async (mode) => {
      const all = modes();

      const error = await all[mode]
        .getOrder({ orderId: 'leaky' }, call)
        .catch((thrown: unknown) => thrown);

      expect(error).toMatchObject({ status: 500, code: 'INTERNAL' });
      expect(JSON.stringify(error)).not.toContain('9876543210');
    },
  );

  it.each(['bundle', 'split'] as const)(
    'SR-036: %s: an input that does not fit stops at the caller',
    async (mode) => {
      const all = modes();

      await expect(all[mode].getOrder({ orderId: 1 } as never, call)).rejects.toThrow();
      await expect(
        all[mode].getOrder({ orderId: 'o1', role: 'x' } as never, call),
      ).rejects.toThrow();
    },
  );

  it('SR-077: an unexpected failure of the owner is a 500 that says nothing, and is logged', async () => {
    const all = modes();

    const error = await all.split
      .getOrder({ orderId: 'boom' }, call)
      .catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ status: 500, code: 'INTERNAL' });
    expect(JSON.stringify(error)).not.toContain('hunter2');
    expect(all.logger.error).toHaveBeenCalledTimes(1);
  });
});

describe('the owner of a facade: answerFacadeCall and the endpoint', () => {
  it('SR-036: the owner checks the input itself, so a caller that did not is still refused', async () => {
    const { commerce } = fixtures();
    const { implemented } = implementation();

    await expect(
      answerFacadeCall(commerce, implemented, 'getOrder', { orderId: 5 }, call),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
    });
    await expect(answerFacadeCall(commerce, implemented, 'nope', {}, call)).rejects.toMatchObject({
      status: 404,
    });
    // The name of a call is looked for as its own, never up the chain of objects.
    for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      await expect(
        answerFacadeCall(commerce, implemented, name, {}, call),
        name,
      ).rejects.toMatchObject({ status: 404 });
    }
  });

  const body = JSON.stringify({ input: { orderId: 'o1' }, actor: call.actor, requestId: 'req-1' });
  const headersFor = (text: string, nonce: string, name = 'commerce.getOrder', signer = key) =>
    Object.fromEntries(Object.entries(signCall(signer, name, text, NOW, nonce)));

  it('SR-071: a call that is not signed, signed by a key that is not known, or changed, is 401 and says no reason', async () => {
    const { endpoint } = modes();
    const wrong = [
      {},
      headersFor(body, 'n1', 'commerce.getOrder', { id: 'k9', secret: 'x' }),
      headersFor(`${body} `, 'n2'),
      headersFor(body, 'n3', 'commerce.ping'),
    ];

    for (const headers of wrong) {
      const answer = await endpoint('getOrder', { headers, body });
      expect(answer.status).toBe(401);
      expect(answer.body).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
      expect(JSON.stringify(answer.body)).not.toMatch(/key|signature|stale|nonce/i);
    }
  });

  it('SR-071: a call that is sent twice is turned away the second time', async () => {
    const { endpoint } = modes();
    const headers = headersFor(body, 'n1');

    expect((await endpoint('getOrder', { headers, body })).status).toBe(200);
    expect((await endpoint('getOrder', { headers, body })).status).toBe(401);
  });

  it('SR-036: a body that is not JSON, or is not { input, actor, requestId }, is 400', async () => {
    const { endpoint } = modes();
    const send = (text: string, nonce: string) =>
      endpoint('getOrder', { headers: headersFor(text, nonce), body: text });

    expect((await send('{not json', 'a')).status).toBe(400);
    expect((await send('{"input":{}}', 'b')).status).toBe(400);
    expect((await send('{"input":{},"requestId":"r","extra":1}', 'c')).status).toBe(400);
    expect(
      (await send(JSON.stringify({ input: {}, requestId: 'r', actor: { accountId: 'a' } }), 'd'))
        .status,
    ).toBe(400);
    const bad = await send('{"input":{}}', 'e');
    expect(bad.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
  });

  it('SR-071: a call that is signed for a call that the facade does not have is 404', async () => {
    const { endpoint } = modes();
    const text = JSON.stringify({ input: {}, requestId: 'r' });

    const answer = await endpoint('nope', {
      headers: headersFor(text, 'n1', 'commerce.nope'),
      body: text,
    });

    expect(answer.status).toBe(404);
  });

  it('SR-077: the request id of the answer is the one in the header if it is safe, else a new one', async () => {
    const { endpoint } = modes();
    const good = await endpoint('getOrder', {
      headers: { 'x-request-id': 'req-from-gateway' },
      body,
    });
    const bad = await endpoint('getOrder', {
      headers: { 'x-request-id': 'a\nfake log line' },
      body,
    });

    expect(good.body).toMatchObject({ error: { requestId: 'req-from-gateway' } });
    expect((bad.body as { error: { requestId: string } }).error.requestId).toMatch(
      /^[0-9a-f-]{36}$/,
    );
  });
});

describe('signedHttpTransport', () => {
  const transport = (response: Response, captured: unknown[] = []): FacadeTransport =>
    signedHttpTransport({
      baseUrl: 'http://commerce.internal:4000',
      key,
      clock: createFakeClock(NOW),
      send: ((url: string, init: RequestInit) => {
        captured.push(url, init);
        return Promise.resolve(response);
      }) as typeof fetch,
    });
  const request = {
    service: 'commerce',
    method: 'getOrder',
    input: { orderId: 'o1' },
    call,
  } as const;

  it('SR-071: posts the envelope to /internal/<service>/<call>, signed, with the request id and no actor header', async () => {
    const captured: unknown[] = [];
    await transport(
      new Response(JSON.stringify({ output: { ok: 1 } }), { status: 200 }),
      captured,
    )(request);

    const [url, init] = captured as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('http://commerce.internal:4000/internal/commerce/getOrder');
    expect(init.method).toBe('POST');
    expect(init.headers['content-type']).toBe('application/json');
    expect(init.headers['x-request-id']).toBe('req-1');
    expect(Object.keys(init.headers).sort()).toEqual([
      'content-type',
      'x-bq-key-id',
      'x-bq-nonce',
      'x-bq-signature',
      'x-bq-timestamp',
      'x-request-id',
    ]);
    expect(JSON.parse(init.body as string)).toEqual({
      input: { orderId: 'o1' },
      actor: call.actor,
      requestId: 'req-1',
    });
  });

  it('SR-071: a call with no actor sends none', async () => {
    const captured: unknown[] = [];
    await transport(
      new Response(JSON.stringify({ output: null }), { status: 200 }),
      captured,
    )({
      ...request,
      call: { actor: undefined, requestId: 'req-9' },
    });

    expect(JSON.parse((captured[1] as RequestInit).body as string)).toEqual({
      input: { orderId: 'o1' },
      requestId: 'req-9',
    });
  });

  it('CR-18: an answer that is not an error in the one shape is a 500 that says nothing of it', async () => {
    for (const response of [
      new Response('<html>bad gateway</html>', { status: 502 }),
      new Response(JSON.stringify({ message: 'nope' }), { status: 400 }),
    ]) {
      await expect(transport(response)(request)).rejects.toMatchObject({
        status: 500,
        code: 'INTERNAL',
      });
    }
  });

  it('CR-18: an error in the one shape is the same AppError; a status that is not known is 500', async () => {
    const shape = (status: number) =>
      new Response(
        JSON.stringify({
          error: {
            code: 'COMMERCE_ORDER_CLOSED',
            message: 'Closed.',
            details: { a: 1 },
            requestId: 'r',
          },
        }),
        { status },
      );

    await expect(transport(shape(422))(request)).rejects.toMatchObject({
      status: 422,
      code: 'COMMERCE_ORDER_CLOSED',
      message: 'Closed.',
      details: { a: 1 },
    });
    await expect(transport(shape(418))(request)).rejects.toMatchObject({
      status: 500,
      code: 'COMMERCE_ORDER_CLOSED',
    });
  });

  it('SR-007: a call waits 10 seconds for its answer, or the time it is given, on a signal of its own', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      const captured: unknown[] = [];
      const answered = () => new Response(JSON.stringify({ output: null }), { status: 200 });
      await transport(answered(), captured)(request);
      await signedHttpTransport({
        baseUrl: 'http://commerce.internal:4000',
        key,
        clock: createFakeClock(NOW),
        send: ((url: string, init: RequestInit) => {
          captured.push(url, init);
          return Promise.resolve(answered());
        }) as typeof fetch,
        timeoutMs: 1_500,
      })(request);

      expect(FACADE_CALL_TIMEOUT_MS).toBe(10_000);
      expect(timeout.mock.calls).toEqual([[FACADE_CALL_TIMEOUT_MS], [1_500]]);
      const [first, second] = timeout.mock.results.map(({ value }) => value as AbortSignal);
      expect((captured[1] as RequestInit).signal).toBe(first);
      expect((captured[3] as RequestInit).signal).toBe(second);
    } finally {
      timeout.mockRestore();
    }
  });

  it('SR-071: with no send of its own, a call goes through fetch', async () => {
    const fetched = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(JSON.stringify({ output: 1 }), { status: 200 })),
    );
    vi.stubGlobal('fetch', fetched);
    try {
      const split = signedHttpTransport({
        baseUrl: 'http://commerce.internal:4000',
        key,
        clock: createFakeClock(NOW),
      });
      await expect(split(request)).resolves.toBe(1);
      expect(fetched).toHaveBeenCalledWith(
        'http://commerce.internal:4000/internal/commerce/getOrder',
        expect.objectContaining({ method: 'POST' }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('SR-007: a call that has no answer in time fails, and does not wait on', async () => {
    const neverAnswers = ((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const { signal } = init as { signal: AbortSignal };
        signal.addEventListener('abort', () => {
          reject(signal.reason as Error);
        });
      })) as typeof fetch;
    const split = signedHttpTransport({
      baseUrl: 'http://commerce.internal:4000',
      key,
      clock: createFakeClock(NOW),
      send: neverAnswers,
      timeoutMs: 20,
    });

    await expect(split(request)).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});

describe('facades: the edges (RULES RT-22)', () => {
  const signedBy = (text: string, nonce: string) => ({
    headers: Object.fromEntries(
      Object.entries(signCall(key, 'commerce.getOrder', text, NOW, nonce)),
    ),
    body: text,
  });
  const issuesOf = (answer: { body: unknown }) =>
    (answer.body as { error: { details: { issues: unknown[] } } }).error.details.issues;

  it('SR-036: an input that the owner refuses is named under input, with its message', async () => {
    const { commerce } = fixtures();
    const { implemented } = implementation();
    await expect(
      answerFacadeCall(commerce, implemented, 'getOrder', { orderId: 5 }, call),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { issues: [{ path: 'input.orderId', message: 'orderId is required.' }] },
    });
  });

  it('SR-036: a body that is not JSON says so, and a wrong envelope names its field under body', async () => {
    const { endpoint } = modes();
    const send = (text: string, nonce: string) => endpoint('getOrder', signedBy(text, nonce));

    expect(issuesOf(await send('{not json', 'a'))).toEqual([
      { path: 'body', message: 'The body must be JSON.' },
    ]);
    expect(issuesOf(await send('{"input":{},"requestId":5}', 'b'))).toEqual([
      { path: 'body.requestId', message: 'requestId is required.' },
    ]);
    // A request id goes into the logs: only one of the safe shape, as the gateway makes it.
    for (const [id, nonce] of [
      ['', 'c'],
      ['a\nfake log line', 'c2'],
      ['x'.repeat(129), 'c3'],
    ] as const) {
      expect(issuesOf(await send(JSON.stringify({ input: {}, requestId: id }), nonce))).toEqual([
        { path: 'body.requestId', message: 'requestId must be 1 to 128 letters, digits, - or _.' },
      ]);
    }
    expect(issuesOf(await send('"a call"', 'd'))).toEqual([
      { path: 'body', message: 'A call is { input, actor, requestId } and nothing else.' },
    ]);
  });

  it('SR-077: an AppError of the owner is answered and not logged; anything else is logged with the call', async () => {
    const { endpoint, logger } = modes();
    const text = (orderId: string) => JSON.stringify({ input: { orderId }, requestId: 'req-9' });

    expect((await endpoint('getOrder', signedBy(text('gone'), 'a'))).status).toBe(404);
    expect(logger.error).not.toHaveBeenCalled();
    expect((await endpoint('getOrder', signedBy(text('boom'), 'b'))).status).toBe(500);
    expect(logger.error).toHaveBeenCalledWith(
      { err: expect.any(Error) as unknown, requestId: 'req-9', call: 'commerce.getOrder' },
      'A facade call failed.',
    );
  });

  it("SR-077: once the envelope is read, an answer and a log carry the call's own request id, not the header's", async () => {
    const { endpoint, logger } = modes();
    const signed = (orderId: string, nonce: string) => {
      const sent = signedBy(
        JSON.stringify({ input: { orderId }, requestId: 'req-of-call' }),
        nonce,
      );
      return { ...sent, headers: { ...sent.headers, 'x-request-id': 'req-of-header' } };
    };

    const gone = await endpoint('getOrder', signed('gone', 'a'));
    const boom = await endpoint('getOrder', signed('boom', 'b'));
    const wrong = await endpoint('getOrder', signed('gone', 'a'));

    expect(gone.body).toMatchObject({ error: { code: 'NOT_FOUND', requestId: 'req-of-call' } });
    expect(boom.body).toMatchObject({ error: { code: 'INTERNAL', requestId: 'req-of-call' } });
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: 'req-of-call' }),
      'A facade call failed.',
    );
    // Sent again, it is turned away before its envelope is read: the header's.
    expect(wrong.body).toMatchObject({
      error: { code: 'UNAUTHENTICATED', requestId: 'req-of-header' },
    });
  });

  it('SR-007: what the owner refuses is as long as its first 20 issues, in the input and in the envelope', async () => {
    const lists = defineFacade('commerce', {
      sum: {
        input: strictObject({ values: array(number('a value is a number.')) }, 'values only.'),
        output: number('The answer is a number.'),
      },
    });
    const sum: FacadeImplementation<(typeof lists)['methods']> = {
      sum: ({ values }) => Promise.resolve(values.reduce((total, value) => total + value, 0)),
    };
    const many = Array.from({ length: MAX_ISSUES + 5 }, (_, index) => `v${String(index)}`);

    const input = (await answerFacadeCall(lists, sum, 'sum', { values: many }, call).catch(
      (thrown: unknown) => thrown,
    )) as AppError;
    expect((input.details as { issues: unknown[] }).issues).toHaveLength(MAX_ISSUES);
    expect((input.details as { issues: unknown[] }).issues[0]).toEqual({
      path: 'input.values.0',
      message: 'a value is a number.',
    });

    const { endpoint } = modes();
    const badGrants = Array.from({ length: MAX_ISSUES + 5 }, () => ({ role: 5 }));
    const text = JSON.stringify({
      input: {},
      actor: { ...call.actor, grants: badGrants },
      requestId: 'r',
    });
    const answer = await endpoint('getOrder', signedBy(text, 'n1'));
    expect(issuesOf(answer)).toHaveLength(MAX_ISSUES);
    expect(issuesOf(answer)[0]).toMatchObject({
      path: expect.stringMatching(/^body\.actor\.grants\.0\./) as unknown,
    });
  });

  it('SR-077: with no logger, an unexpected failure is still a 500', async () => {
    const { commerce } = fixtures();
    const { implemented } = implementation();
    const endpoint = createFacadeEndpoint(commerce, implemented, {
      verifier: createVerifier([key], createFakeClock(NOW)),
    });
    const text = JSON.stringify({ input: { orderId: 'boom' }, requestId: 'req-9' });
    expect((await endpoint('getOrder', signedBy(text, 'a'))).status).toBe(500);
  });

  it('SR-071: a call whose answer is nothing gives nothing, in a bundle too', async () => {
    const notices = defineFacade('commerce', {
      notify: {
        input: strictObject(
          { orderId: string('orderId is required.') },
          'The input takes orderId only.',
        ),
        output: nothing('The answer has no body.'),
      },
    });
    const client = createFacadeClient(
      notices,
      inProcessTransport(notices, { notify: () => Promise.resolve(undefined) }),
    );
    await expect(client.notify({ orderId: 'o1' }, call)).resolves.toBeUndefined();
  });

  it('CR-12: a 200 whose body is not JSON is not the answer of the contract', async () => {
    const { commerce } = fixtures();
    const split = createFacadeClient(
      commerce,
      signedHttpTransport({
        baseUrl: 'http://commerce.internal:4000',
        key,
        clock: createFakeClock(NOW),
        send: () => Promise.resolve(new Response('not json', { status: 200 })),
        nonce: () => 'n1',
      }),
    );
    await expect(split.getOrder({ orderId: 'o1' }, call)).rejects.toBeInstanceOf(ZodError);
  });
});
