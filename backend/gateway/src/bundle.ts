import type { Server } from 'node:http';

import type {
  FacadeResolver,
  Logger,
  ReadinessCheck,
  ServiceModule,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';

import { identityFacade } from '@beautinique/service-identity/facade';
import { logsFacade } from '@beautinique/service-logs/facade';

import { bundleActors } from './actor.ts';
import { createGatewayApp, listen } from './app.ts';
import { assertInboxes, bundleDelivery, deniedToAudit } from './events.ts';
import type { AppSecrets } from './config.ts';
import { assertNoFakes } from './fakes.ts';
import { assertCallGraph } from './graph.ts';
import type { ApiGateOptions } from './gate.ts';
import { killSwitchRegistrations } from './kill-switches.ts';
import { opsRegistrations, opsServicesOf, type OpsLogger } from './ops-page.ts';
import { moduleParts } from './parts.ts';
import type { OpenDeps, ServiceEntry } from './registry.ts';
import { bundleResolver } from './resolver.ts';
import { settingsRegistrations } from './settings.ts';
import type { Traffic } from './traffic.ts';

export interface BundleOptions {
  entries: readonly ServiceEntry[];
  deps: Omit<OpenDeps, 'facades' | 'delivery' | 'onDenied' | 'actorOf'>;
  port: number;
  host?: string;
  secrets: AppSecrets;
  proxyHops: number;
  origins: readonly string[];
  /** The checks of `/api` (D-492); the session is identity's, and the actor stays with the request. */
  gate: Pick<ApiGateOptions, 'routes' | 'appOrigins' | 'versionOk' | 'limits'>;
  /** Live: a module that runs a fake stops the boot (SR-102). */
  production: boolean;
  /** The process's own parts of `/ready`, as Redis. */
  checks: readonly ReadinessCheck[];
  /** Told once notify has started: the process's ops alerts go to it from then on (D-483). */
  raiseAlerts?: (facades: FacadeResolver) => void;
  /** Told once logs has started: the process's errors go to it from then on (D-493). */
  reportErrors?: (facades: FacadeResolver) => void;
  /** The requests running and the bytes sent, for the ops snapshot (D-493). */
  traffic?: Traffic;
  clock: Clock;
  logger: Logger & OpsLogger;
}

export interface Bundle {
  server: Server;
  /** In the order they started. */
  modules: readonly ServiceModule[];
  /** The modules' facades, in this process. */
  facades: FacadeResolver;
}

/**
 * Bundle mode (live, D-049): every service in this process, each call to a facade a function call
 * (docs/ARCHITECTURE.md §2.4 rule 10), and an event a call to its subscriber's inbox (D-486). The
 * graph of calls and the inboxes are checked, live no module may run a fake
 * (SR-102), the modules start in order, the ops alerts go to notify, then the job workers start,
 * and only then the process listens.
 * A module that was opened before a failure is stopped again, after the workers.
 */
export async function startBundle(options: BundleOptions): Promise<Bundle> {
  const modules: ServiceModule[] = [];
  const facades = bundleResolver(() => modules);
  const delivery = bundleDelivery(() => modules, options.entries);
  const actors = bundleActors();
  // The ops snapshot's parts: the root's own (its queues) and each module that measures itself (D-494).
  const ofModules = moduleParts(() => modules);
  const parts = () => [...(options.deps.parts?.() ?? []), ...ofModules()];
  try {
    const onDenied = deniedToAudit(facades);
    for (const entry of options.entries) {
      modules.push(
        entry.open({
          ...options.deps,
          parts,
          facades,
          delivery,
          onDenied,
          actorOf: actors.actorOf,
        }),
      );
    }
    assertCallGraph(modules);
    assertInboxes(options.entries, modules);
    if (options.production) assertNoFakes(modules);
    for (const module of modules) await module.start();
    if (modules.some((module) => module.service === 'notify')) options.raiseAlerts?.(facades);
    if (modules.some((module) => module.service === 'logs')) options.reportErrors?.(facades);
    options.deps.jobs.startWorkers();
    const app = createGatewayApp({
      checks: () => [...options.checks, ...modules.flatMap((module) => module.readiness)],
      secrets: options.secrets,
      proxyHops: options.proxyHops,
      origins: options.origins,
      gate: {
        ...options.gate,
        authenticate: (input, requestId) =>
          facades(identityFacade).authenticate(input, { actor: undefined, requestId }),
        carry: actors.carry,
      },
      // Each request's line, when logs is one of the modules (ST-5).
      ...(modules.some((module) => module.service === 'logs')
        ? {
            log: (line, requestId) =>
              facades(logsFacade).append(line, { actor: undefined, requestId }),
          }
        : {}),
      ...(options.traffic === undefined ? {} : { traffic: options.traffic }),
      // The owner's ops page (D-508): the gateway asks each joined service for its part; and
      // Master's kill switches (D-521) and settings (D-522), from the services that own them.
      own: (kit) => [
        ...opsRegistrations(kit, {
          facades,
          services: opsServicesOf(options.entries),
          clock: options.clock,
          logger: options.logger,
        }),
        ...killSwitchRegistrations(kit, {
          facades,
          services: options.entries.map((entry) => entry.service),
          clock: options.clock,
          logger: options.logger,
        }),
        ...settingsRegistrations(kit, {
          facades,
          services: options.entries.map((entry) => entry.service),
          clock: options.clock,
          logger: options.logger,
        }),
      ],
      onDenied,
      routers: modules.flatMap((module) => (module.router === undefined ? [] : [module.router])),
      clock: options.clock,
      logger: options.logger,
    });
    const server = await listen(app, options.port, options.host);
    return { server, modules, facades };
  } catch (error) {
    await options.deps.jobs.close().catch(() => undefined);
    for (const module of modules.reverse()) await module.stop().catch(() => undefined);
    throw error;
  }
}
