import { randomUUID } from 'node:crypto';

import {
  actorSchema,
  signCall,
  type Actor,
  type SigningKey,
  type Verifier,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import type { Request } from 'express';

/** Where split mode carries the actor that the gateway found, to the service's own process (D-492). */
export const ACTOR_HEADER = 'x-beautinique-actor';

/** The headers of a signed call (`signCall`): a request from outside never brings them in. */
export const SIGNED_CALL_HEADERS = Object.freeze([
  'x-bq-key-id',
  'x-bq-timestamp',
  'x-bq-nonce',
  'x-bq-signature',
] as const);

/** Puts the actor of a request where the services read it. */
export type CarryActor = (request: Request, actor: Actor) => void;

/** Reads it there: the `actorOf` of every service (`ServerKitOptions`). */
export type ActorOf = (request: Request) => Actor | undefined;

/**
 * Bundle mode (live): the actor stays with the request object, which the gateway's middleware and
 * the services' routers share, so nothing from outside can set it.
 */
export function bundleActors(): { carry: CarryActor; actorOf: ActorOf } {
  const actors = new WeakMap<Request, Actor>();
  return {
    carry: (request, actor) => {
      actors.set(request, actor);
    },
    actorOf: (request) => actors.get(request),
  };
}

// The call that is signed: the actor of this request, and no other.
const callOf = (requestId: string): string => `gateway.actor.${requestId}`;

/**
 * Split mode (the laptop), the gateway's side: the actor as JSON in `ACTOR_HEADER`, signed with
 * the key of the calls between services (SR-071), for the request id that the edge gave. The edge
 * has already taken any such header off a request from outside.
 */
export function signActors(key: SigningKey, clock: Clock): CarryActor {
  return (request, actor) => {
    const body = JSON.stringify(actor);
    const requestId = String(request.headers['x-request-id']);
    Object.assign(
      request.headers,
      signCall(key, callOf(requestId), body, clock.now(), randomUUID()),
      { [ACTOR_HEADER]: Buffer.from(body).toString('base64url') },
    );
  };
}

/**
 * Split mode, the service's side: the actor that the gateway signed, or `undefined` when it sent
 * none (a public route). A header that is not signed right throws, so the kit answers 503 and logs
 * it, and the request never runs as anyone.
 */
export function signedActorOf(verifier: Verifier): ActorOf {
  return (request) => {
    const encoded = request.get(ACTOR_HEADER);
    if (encoded === undefined) return undefined;
    const body = Buffer.from(encoded, 'base64url').toString('utf8');
    const verdict = verifier.verify(
      callOf(String(request.get('x-request-id'))),
      body,
      request.headers as Readonly<Record<string, string | undefined>>,
    );
    if (!verdict.ok)
      throw new Error(`The actor of the request is not signed right (${verdict.reason}).`);
    return actorSchema.parse(JSON.parse(body));
  };
}
