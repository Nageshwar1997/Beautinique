import type { Server } from 'node:http';

import { createVerifier, type Actor, type SigningKey } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import express, { type Request } from 'express';
import { afterEach, describe, expect, test } from 'vitest';

import {
  ACTOR_HEADER,
  bundleActors,
  SIGNED_CALL_HEADERS,
  signActors,
  signedActorOf,
} from '../src/actor.ts';
import { createGatewayApp } from '../src/app.ts';
import { EDGE_SECRET_HEADER } from '../src/edge.ts';
import { AS_MASTER, testGate, testRoutes } from './utils/gate.ts';
import { close, memoryLogger, serve } from './utils/http.ts';

const NOW = new Date('2026-12-09T10:00:00.000Z');
const KEY: SigningKey = { id: 'split', secret: Buffer.alloc(32, 7) };
const OTHER_KEY: SigningKey = { id: 'split', secret: Buffer.alloc(32, 8) };

const ACTOR: Actor = {
  accountId: '64b000000000000000000001',
  personId: 'per-1',
  app: 'master',
  sessionId: '64b000000000000000000002',
  deviceId: 'dev-1',
  authenticator: true,
  stepUpUntil: NOW.getTime() + 60_000,
  grants: [{ role: 'master', permission: 'identity.allowlist.read', scope: { type: 'global' } }],
};

// The headers but one.
const without = (headers: Readonly<Record<string, string | undefined>>, name: string) =>
  Object.fromEntries(Object.entries(headers).filter(([key]) => key !== name));

// A request as Express gives it to a middleware: its headers, and `get` of one by name.
function requestWith(headers: Record<string, string | undefined>): Request {
  const request = {
    headers,
    get: (name: string) => request.headers[name.toLowerCase()],
  };
  return request as unknown as Request;
}

describe('the actor in bundle mode (D-492)', () => {
  test('it stays with its own request object, which nothing from outside can set', () => {
    const { carry, actorOf } = bundleActors();
    const first = requestWith({});
    const second = requestWith({
      [ACTOR_HEADER]: Buffer.from(JSON.stringify(ACTOR)).toString('base64url'),
    });
    carry(first, ACTOR);
    expect(actorOf(first)).toBe(ACTOR);
    expect(actorOf(second)).toBeUndefined();
  });
});

describe('the actor in split mode: signed, for its own request (D-492, SR-071)', () => {
  const clock = createFakeClock(NOW);

  // The headers that the gateway gives a request, as the service's process gets them.
  function signed(requestId: string, actor: Actor = ACTOR, key: SigningKey = KEY) {
    const request = requestWith({ 'x-request-id': requestId });
    signActors(key, clock)(request, actor);
    return { ...request.headers } as Record<string, string | undefined>;
  }

  test('the service reads the very actor that the gateway signed', () => {
    const actorOf = signedActorOf(createVerifier([KEY], clock));
    const headers = signed('req-1');
    for (const name of [ACTOR_HEADER, ...SIGNED_CALL_HEADERS])
      expect(headers[name], name).toBeDefined();
    expect(actorOf(requestWith(headers))).toEqual(ACTOR);
  });

  test('a public route has no actor: no header, no actor', () => {
    const actorOf = signedActorOf(createVerifier([KEY], clock));
    expect(actorOf(requestWith({ 'x-request-id': 'req-1' }))).toBeUndefined();
  });

  test('an actor that is changed, signed by another key, or moved to another request is refused', () => {
    const verifier = createVerifier([KEY], clock);
    const actorOf = signedActorOf(verifier);

    const changed = signed('req-2');
    changed[ACTOR_HEADER] = Buffer.from(
      JSON.stringify({ ...ACTOR, accountId: '64b000000000000000000009' }),
    ).toString('base64url');
    expect(() => actorOf(requestWith(changed))).toThrow(/not signed right \(bad-signature\)/);

    expect(() => actorOf(requestWith(signed('req-3', ACTOR, OTHER_KEY)))).toThrow(
      /not signed right \(bad-signature\)/,
    );

    const moved = { ...signed('req-4'), 'x-request-id': 'req-5' };
    expect(() => actorOf(requestWith(moved))).toThrow(/not signed right/);

    const unsigned = without(signed('req-6'), 'x-bq-signature');
    expect(() => actorOf(requestWith(unsigned))).toThrow(/not signed right \(unsigned\)/);
  });

  test('the same signed actor twice is a replay', () => {
    const actorOf = signedActorOf(createVerifier([KEY], clock));
    const headers = signed('req-7');
    expect(actorOf(requestWith(headers))).toEqual(ACTOR);
    expect(() => actorOf(requestWith(headers))).toThrow(/not signed right \(replayed\)/);
  });

  test('a signed body that is not an actor is refused too', () => {
    const actorOf = signedActorOf(createVerifier([KEY], clock));
    const headers = signed('req-8', { ...ACTOR, extra: true } as unknown as Actor);
    expect(() => actorOf(requestWith(headers))).toThrow(/An actor is/);
  });
});

describe('the edge takes the actor headers off a request from outside (D-492)', () => {
  let server: Server | undefined;

  afterEach(async () => {
    await close(server);
    server = undefined;
  });

  test('a forged actor or signature never reaches a service', async () => {
    const SECRET = 's'.repeat(40);
    const seen: Record<string, string | undefined>[] = [];
    const router = express.Router();
    router.get('/api/v1/logs/peek', (request, response) => {
      seen.push(
        Object.fromEntries(
          [ACTOR_HEADER, ...SIGNED_CALL_HEADERS].map((name) => [name, request.get(name)]),
        ),
      );
      response.json({ ok: true });
    });
    const served = await serve(
      createGatewayApp({
        checks: () => [],
        secrets: [['master', SECRET]],
        proxyHops: 0,
        origins: [],
        gate: testGate(testRoutes(['/api/v1/logs/peek'], ['GET'])),
        routers: [router],
        clock: createFakeClock(NOW),
        logger: memoryLogger(),
      }),
    );
    server = served.server;
    const forged = signed();
    const answer = await fetch(`${served.base}/api/v1/logs/peek`, {
      headers: { [EDGE_SECRET_HEADER]: SECRET, ...AS_MASTER, ...forged },
    });
    expect(answer.status).toBe(200);
    expect(seen).toEqual([
      Object.fromEntries([ACTOR_HEADER, ...SIGNED_CALL_HEADERS].map((name) => [name, undefined])),
    ]);

    function signed() {
      const request = requestWith({ 'x-request-id': 'req-forged' });
      signActors(KEY, createFakeClock(NOW))(request, ACTOR);
      return without(request.headers as Record<string, string>, 'x-request-id');
    }
  });
});
