import { isAllowedPushEndpoint } from '@beautinique/shared-contracts';
import type { Clock } from '@beautinique/shared-clock';

import type { NotifyLogger } from '../logger.ts';
import {
  encryptPayload,
  generateVapidKeys,
  MAX_PLAINTEXT_BYTES,
  vapidAuthorization,
  vapidSigningKey,
  type VapidKeys,
} from './webpush.ts';

/** How pushes leave: the browsers' push services live, a fake on the laptop and in tests (D-482). */
export const PUSH_TRANSPORTS = ['webpush', 'fake'] as const;
export type PushTransportName = (typeof PUSH_TRANSPORTS)[number];

/** The fake's name, as the module tells the gateway (SR-102). */
export const PUSH_FAKE = 'push:fake';

/** How long a push service has to answer (docs/ARCHITECTURE.md §5 rule 12). */
export const PUSH_TIMEOUT_MS = 5_000;

/** Where a push goes: a browser's subscription. Its keys are never logged (SR-077). */
export interface PushTarget {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** One push: a small JSON (no personal data, D-195, SR-101), how long it may wait, how urgent. */
export interface PushMessage {
  readonly payload: Readonly<Record<string, string | number | boolean>>;
  readonly ttlSeconds: number;
  readonly urgency: 'very-low' | 'low' | 'normal' | 'high';
}

/** `sent`: the push service took it. `gone`: the subscription is no more (404 or 410): delete it. */
export type PushResult = 'sent' | 'gone';

export type PushNotSentReason = 'rateLimited' | 'refused' | 'unavailable';

/** A push that did not go. The message names no endpoint and no key. */
export class PushNotSent extends Error {
  readonly reason: PushNotSentReason;
  readonly status: number | undefined;
  constructor(reason: PushNotSentReason, status: number | undefined, message: string) {
    super(message);
    this.name = 'PushNotSent';
    this.reason = reason;
    this.status = status;
  }
  /** A rate limit or an outage may pass; a refused request will not. */
  get retryable(): boolean {
    return this.reason !== 'refused';
  }
}

export interface PushTransport {
  readonly name: PushTransportName;
  /** The VAPID public key the browsers subscribe with (`applicationServerKey`). */
  readonly publicKey: string;
  send(target: PushTarget, message: PushMessage): Promise<PushResult>;
}

export type Fetch = typeof globalThis.fetch;

export interface WebPushOptions {
  keys: VapidKeys;
  /** The VAPID contact: the Master app's address (D-482). */
  subject: string;
  clock: Clock;
  fetch?: Fetch;
}

/**
 * The browsers' push services (RFC 8030): one POST to the subscription's endpoint, only at an
 * allowed host and never through a redirect (SR-072), within 5 seconds.
 */
export function webPushTransport(options: WebPushOptions): PushTransport {
  const { keys, subject, clock } = options;
  const fetchPush = options.fetch ?? globalThis.fetch;
  const signingKey = vapidSigningKey(keys);
  return Object.freeze({
    name: 'webpush',
    publicKey: keys.publicKey,
    async send(target: PushTarget, message: PushMessage): Promise<PushResult> {
      if (!isAllowedPushEndpoint(target.endpoint)) {
        throw new PushNotSent('refused', undefined, 'The endpoint is not a push service.');
      }
      const plaintext = Buffer.from(JSON.stringify(message.payload));
      let body: Buffer;
      try {
        body = encryptPayload({
          plaintext,
          uaPublic: Buffer.from(target.p256dh, 'base64url'),
          authSecret: Buffer.from(target.auth, 'base64url'),
        });
      } catch (thrown) {
        // A message that is too long is our own mistake; else it is this one browser's keys.
        if (plaintext.length > MAX_PLAINTEXT_BYTES) throw thrown;
        throw new PushNotSent('refused', undefined, "The subscription's keys are not valid.");
      }
      let response: Response;
      try {
        response = await fetchPush(target.endpoint, {
          method: 'POST',
          headers: {
            authorization: vapidAuthorization({
              endpoint: target.endpoint,
              keys,
              signingKey,
              subject,
              now: clock.now(),
            }),
            'content-encoding': 'aes128gcm',
            'content-type': 'application/octet-stream',
            ttl: String(message.ttlSeconds),
            urgency: message.urgency,
          },
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
        });
      } catch {
        throw new PushNotSent('unavailable', undefined, 'The push service did not answer.');
      }
      await response.body?.cancel().catch(() => undefined);
      const { status } = response;
      if (status >= 200 && status < 300) return 'sent';
      if (status === 404 || status === 410) return 'gone';
      const answered = `The push service answered ${String(status)}.`;
      if (status === 429) throw new PushNotSent('rateLimited', status, answered);
      if (status >= 400 && status < 500) throw new PushNotSent('refused', status, answered);
      throw new PushNotSent('unavailable', status, answered);
    },
  });
}

/** A push as the fake kept it: where (the host only) and what. */
export interface FakePush {
  readonly host: string;
  readonly message: PushMessage;
}

/** The fake keeps its last pushes, for the laptop's eyes and the tests. */
export const FAKE_PUSHES_KEPT = 100;

/**
 * The laptop's and the tests' push (D-482): nothing leaves the process. It has a VAPID pair of its
 * own, made at boot, so a browser on the laptop can still subscribe. Live it stops the boot (SR-102).
 */
export function fakePushTransport(
  logger: NotifyLogger,
): PushTransport & { readonly sent: readonly FakePush[] } {
  const sent: FakePush[] = [];
  return {
    name: 'fake',
    publicKey: generateVapidKeys().publicKey,
    sent,
    send(target: PushTarget, message: PushMessage): Promise<PushResult> {
      const host = new URL(target.endpoint).hostname;
      sent.push({ host, message });
      if (sent.length > FAKE_PUSHES_KEPT) sent.shift();
      logger.info({ host, urgency: message.urgency }, 'A push went to the fake push service.');
      return Promise.resolve('sent');
    },
  };
}
