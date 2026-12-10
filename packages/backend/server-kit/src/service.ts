import type { Service } from '@beautinique/shared-contracts';
import type { Router } from 'express';

import type { Facade, FacadeClient, FacadeImplementation, FacadeMethods } from './facade.ts';

/** One part of `/ready`: its name, and whether it answers now (docs/ARCHITECTURE.md §8 rule 7). */
export interface ReadinessCheck {
  /** As `/ready` shows it, like `mongo:logs` or `redis`: never a host, a version or a key. */
  readonly name: string;
  /** Resolves `true` when the part answers; `false` or a rejection is `down`. */
  readonly check: () => Promise<boolean>;
}

/** A facade that a service owns, with the functions that answer its calls. */
export interface FacadeBinding {
  readonly facade: Facade<FacadeMethods>;
  readonly implementation: FacadeImplementation<FacadeMethods>;
}

/** A facade with its implementation, typed together, for a service module's `facades`. */
export function bindFacade<M extends FacadeMethods>(
  facade: Facade<M>,
  implementation: FacadeImplementation<M>,
): FacadeBinding {
  return Object.freeze({ facade, implementation });
}

/**
 * A subscriber's inbox of events (`backend-events`' `Inbox`, which is one): in a bundle the
 * producers' dispatchers call it in the process, in a split it has a signed endpoint (D-486).
 */
export interface ServiceInbox {
  readonly subscriber: string;
  /** The event types and versions it takes, as `<type>@<version>`. */
  readonly takes: ReadonlySet<string>;
  receive(request: {
    subscriber: string;
    payload: string;
    attempt: number;
    maxAttempts: number;
  }): Promise<'delivered' | 'failed' | 'dead' | 'unavailable'>;
}

/** How a service reaches the facade of another one: in the process (bundle) or signed HTTP (split). */
export type FacadeResolver = <M extends FacadeMethods>(facade: Facade<M>) => FacadeClient<M>;

/** The measures a module gives the ops snapshot (docs/ARCHITECTURE.md §8 rule 6, D-494). */
export type ServiceMeasures = Readonly<
  Partial<Record<'outboxAgeSeconds' | 'deadLetters' | 'dbPoolWaitMs', number>>
>;

/**
 * What a backend service gives the composition root (docs/ARCHITECTURE.md §2.4 rule 10, D-479).
 * The gateway joins the modules in one process (bundle) or runs each in its own (split); a service
 * never imports the gateway, and another service only its facade.
 */
export interface ServiceModule {
  readonly service: Service;
  /** Its routes (`kit.router`), after the gateway's middleware; none while it has no route. */
  readonly router?: Router;
  /** The facades it owns. */
  readonly facades: readonly FacadeBinding[];
  /** The services whose facades it calls: the graph of these calls has no cycle (§2.4 rule 9). */
  readonly calls: readonly Service[];
  /** What `/ready` asks of it: its database, and its dispatcher and ticker when it has them. */
  readonly readiness: readonly ReadinessCheck[];
  /**
   * The fake adapters and test hooks it runs now, by name (an email inbox, a payment fake): none
   * live. The gateway stops a production boot when any module names one (SR-102, D-480).
   */
  readonly fakes: readonly string[];
  /** Its inboxes of other services' events; none while it takes no event. */
  readonly inboxes?: readonly ServiceInbox[];
  /**
   * Its part of the ops snapshot, read every 60 s (D-494): the age of its oldest pending event, its
   * dead letters not dealt with, and its pool's longest wait; none while it measures nothing.
   */
  readonly probe?: () => Promise<ServiceMeasures>;
  /** Its own work (a dispatcher, a ticker, a timer), before the process listens. */
  start(): Promise<void>;
  /** Stops that work, writes what it holds and closes its clients. Called once, on the way out. */
  stop(): Promise<void>;
}
