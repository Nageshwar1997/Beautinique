// How the services' events and denied calls reach their subscriber (D-486 rule 2 and 5): in the
// process in a bundle, signed HTTP between the processes in a split.
import {
  createInboxEndpoint,
  inboxPath,
  signedHttpDelivery,
  type DeliveryTransport,
  type EventsLogger,
} from '@beautinique/backend-events';
import type {
  DeniedCall,
  FacadeResolver,
  ServiceInbox,
  ServiceModule,
  SigningKey,
  Verifier,
} from '@beautinique/backend-server-kit';
import { auditFacade } from '@beautinique/service-audit/facade';
import type { Clock } from '@beautinique/shared-clock';
import express, { type Router } from 'express';

import type { ServiceEntry } from './registry.ts';

/** The body of one try of one event: an event of at most 16 KB, as JSON text in JSON. */
export const INBOX_BODY_LIMIT = '64kb';

/** A browser as audit keeps it: at most this many characters (its facade's limit). */
export const BROWSER_MAX = 512;

/**
 * Bundle mode: an event goes to its subscriber's inbox in this process (docs/ARCHITECTURE.md §3
 * rule 2). The inboxes are looked up at the delivery, so the modules can be opened in any order:
 * a producer opened before its subscriber (notify before audit, D-522) has its way in from the
 * registry's names, which `assertInboxes` holds to the opened inboxes once all are open.
 */
export function bundleDelivery(
  modules: () => readonly ServiceModule[],
  entries: readonly ServiceEntry[] = [],
): DeliveryTransport {
  const named = entries.flatMap((entry) => entry.subscribers ?? []);
  const inboxes = (): Map<string, ServiceInbox> =>
    new Map(
      modules()
        .flatMap((module) => module.inboxes ?? [])
        .map((inbox) => [inbox.subscriber, inbox]),
    );
  return {
    get subscribers() {
      return new Set([...named, ...inboxes().keys()]);
    },
    async deliver(request) {
      const inbox = inboxes().get(request.subscriber);
      return inbox === undefined ? 'failed' : inbox.receive(request);
    },
  };
}

/**
 * The inboxes of the opened modules are the ones the registry names, each once: so the split
 * mode, which knows only the registry, sends every event to the right process.
 */
export function assertInboxes(
  entries: readonly ServiceEntry[],
  modules: readonly ServiceModule[],
): void {
  const seen = new Set<string>();
  for (const module of modules) {
    const named = entries.find((entry) => entry.service === module.service)?.subscribers ?? [];
    const opened = (module.inboxes ?? []).map((inbox) => inbox.subscriber);
    for (const subscriber of opened) {
      if (seen.has(subscriber)) throw new RangeError(`The inbox of ${subscriber} is given twice.`);
      seen.add(subscriber);
    }
    if ([...opened].sort().join(',') !== [...named].sort().join(',')) {
      throw new RangeError(
        `${module.service} has the inboxes ${opened.join(', ') || 'none'}, and the registry names ${named.join(', ') || 'none'}.`,
      );
    }
  }
}

export interface SplitDeliveryOptions {
  entries: readonly ServiceEntry[];
  key: SigningKey;
  clock: Clock;
  logger: EventsLogger;
}

/** Split mode: an event is signed HTTP to its subscriber's own process on this laptop (SR-071). */
export function splitDelivery({
  entries,
  key,
  clock,
  logger,
}: SplitDeliveryOptions): DeliveryTransport {
  const baseUrls = Object.fromEntries(
    entries.flatMap((entry) =>
      (entry.subscribers ?? []).map((subscriber) => [
        subscriber,
        `http://127.0.0.1:${String(entry.splitPort)}`,
      ]),
    ),
  );
  return signedHttpDelivery({ baseUrls, key, clock, logger });
}

/** A request's headers as text, as the inbox endpoint checks its signature. */
function headersOf(request: express.Request): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(request.headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(', ') : value,
    ]),
  );
}

/** Split mode: `POST /internal/events/<subscriber>` for each inbox of the service's process. */
export function inboxRouter(
  inboxes: readonly ServiceInbox[],
  options: { verifier: Verifier; logger: EventsLogger },
): Router {
  const router = express.Router();
  for (const inbox of inboxes) {
    const endpoint = createInboxEndpoint(inbox, options);
    router.post(
      inboxPath(inbox.subscriber),
      express.text({ type: () => true, limit: INBOX_BODY_LIMIT }),
      (request, response, next) => {
        const body: unknown = request.body;
        endpoint({ headers: headersOf(request), body: typeof body === 'string' ? body : '' })
          .then((answer) => {
            response.status(answer.status).json(answer.body);
          })
          .catch(next);
      },
    );
  }
  return router;
}

/**
 * The kit's hook of a denied call, to audit's `recordDenied` (AC-AUDIT-2, D-486 rule 5): a function
 * call in the bundle, signed HTTP to audit's process in a split. The process calls, not a person.
 */
export function deniedToAudit(facades: FacadeResolver): (call: DeniedCall) => Promise<void> {
  const audit = facades(auditFacade);
  return async (call) => {
    await audit.recordDenied(
      {
        routeId: call.routeId,
        permission: call.permission,
        actor: {
          accountId: call.actor.accountId,
          personId: call.actor.personId,
          app: call.actor.app,
          sessionId: call.actor.sessionId,
        },
        requestId: call.requestId,
        ip: call.ip === '' ? null : call.ip,
        browser:
          call.userAgent === null || call.userAgent === ''
            ? null
            : call.userAgent.slice(0, BROWSER_MAX),
        at: call.at.toISOString(),
      },
      { actor: undefined, requestId: call.requestId },
    );
  };
}
