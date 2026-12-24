import { createECDH } from 'node:crypto';

import { createFakeClock } from '@beautinique/shared-clock';
import { describe, expect, test } from 'vitest';

import {
  FAKE_PUSHES_KEPT,
  fakePushTransport,
  PUSH_TIMEOUT_MS,
  PushNotSent,
  webPushTransport,
  type Fetch,
  type PushMessage,
} from '../src/push/transport.ts';
import { generateVapidKeys } from '../src/push/webpush.ts';
import { memoryLogger } from './utils/fakes.ts';

const browser = createECDH('prime256v1');
browser.generateKeys();
const target = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/device-token-1',
  p256dh: browser.getPublicKey().toString('base64url'),
  auth: Buffer.alloc(16, 7).toString('base64url'),
};
const message: PushMessage = {
  payload: { severity: 2, title: 'Beautinique Master', body: 'A severity 2 alert.' },
  ttlSeconds: 14_400,
  urgency: 'normal',
};

/** The push service's fake: it keeps each request and answers with the status the test sets. */
function fakeFetch(answer: number | 'throw' = 201) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: Fetch = (url, init) => {
    calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
    if (answer === 'throw') return Promise.reject(new TypeError('fetch failed'));
    return Promise.resolve(new Response(answer === 204 ? null : 'ok', { status: answer }));
  };
  return { calls, fetch };
}

const transportWith = (fetch: Fetch) =>
  webPushTransport({
    keys: generateVapidKeys(),
    subject: 'https://master.beautinique.test',
    clock: createFakeClock(new Date('2026-12-03T06:00:00.000Z')),
    fetch,
  });

describe('the web push transport (RFC 8030, SR-072; D-482 rule 7)', () => {
  test('one POST, encrypted and signed, with its TTL and urgency, never through a redirect, within 5 seconds', async () => {
    const service = fakeFetch(201);
    await expect(transportWith(service.fetch).send(target, message)).resolves.toBe('sent');
    expect(service.calls).toHaveLength(1);
    const [call] = service.calls;
    expect(call?.url).toBe(target.endpoint);
    expect(call?.init.method).toBe('POST');
    expect(call?.init.redirect).toBe('error');
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(PUSH_TIMEOUT_MS).toBe(5_000);
    const headers = call?.init.headers as Record<string, string>;
    expect(headers['authorization']).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=B[\w-]{86}$/);
    expect(headers).toMatchObject({
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: '14400',
      urgency: 'normal',
    });
    const body = call?.init.body as Buffer;
    // Encrypted: the title is not in the body.
    expect(body.toString('latin1')).not.toContain('Beautinique');
  });

  test('a browser whose key is not on the curve is refused like by its push service, and nothing is asked', async () => {
    const service = fakeFetch(201);
    // The contract takes it: 65 bytes that begin as an uncompressed key does.
    const bad = { ...target, p256dh: `B${'A'.repeat(86)}` };
    await expect(transportWith(service.fetch).send(bad, message)).rejects.toMatchObject({
      name: 'PushNotSent',
      reason: 'refused',
      retryable: false,
    });
    expect(service.calls).toHaveLength(0);
    // A message that is too long is our own mistake, not the browser's.
    const long = { ...message, payload: { body: 'a'.repeat(5_000) } };
    await expect(transportWith(service.fetch).send(target, long)).rejects.toBeInstanceOf(
      RangeError,
    );
  });

  test.each([
    [201, 'sent'],
    [204, 'sent'],
    [404, 'gone'],
    [410, 'gone'],
  ] as const)('a %i is %s', async (status, result) => {
    await expect(transportWith(fakeFetch(status).fetch).send(target, message)).resolves.toBe(
      result,
    );
  });

  test.each([
    [429, 'rateLimited', true],
    [400, 'refused', false],
    [413, 'refused', false],
    [500, 'unavailable', true],
    [503, 'unavailable', true],
  ] as const)('a %i is %s (tried again: %s)', async (status, reason, retryable) => {
    const thrown = await transportWith(fakeFetch(status).fetch)
      .send(target, message)
      .catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(PushNotSent);
    expect(thrown).toMatchObject({ reason, status, retryable });
  });

  test('no answer (a timeout, a redirect, a network error) is tried again', async () => {
    await expect(
      transportWith(fakeFetch('throw').fetch).send(target, message),
    ).rejects.toMatchObject({ reason: 'unavailable', retryable: true });
  });

  test('SR-072: an endpoint that is not a push service is refused before any request', async () => {
    const service = fakeFetch(201);
    const transport = transportWith(service.fetch);
    for (const endpoint of [
      'https://evil.example.com/push',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com:8443/fcm/send/x',
      'https://user:pw@fcm.googleapis.com/fcm/send/x',
      'https://127.0.0.1/push',
    ]) {
      await expect(transport.send({ ...target, endpoint }, message)).rejects.toMatchObject({
        reason: 'refused',
        retryable: false,
      });
    }
    expect(service.calls).toHaveLength(0);
  });
});

describe("the laptop's fake push (D-482, SR-102)", () => {
  test('nothing leaves; it keeps the host only, its last 100, and has a VAPID public key of its own', async () => {
    const logger = memoryLogger();
    const fake = fakePushTransport(logger);
    expect(fake.name).toBe('fake');
    expect(fake.publicKey).toMatch(/^B[\w-]{86}$/);
    for (let index = 0; index < FAKE_PUSHES_KEPT + 5; index += 1) {
      await expect(fake.send(target, message)).resolves.toBe('sent');
    }
    expect(fake.sent).toHaveLength(FAKE_PUSHES_KEPT);
    expect(fake.sent[0]).toEqual({ host: 'fcm.googleapis.com', message });
    expect(JSON.stringify(logger.infos)).not.toContain('device-token-1');
  });
});
