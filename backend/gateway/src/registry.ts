import type { RawValues } from '@beautinique/backend-config';
import type { Alert, DeliveryTransport, JobQueues } from '@beautinique/backend-events';
import type { createLogger } from '@beautinique/backend-logger';
import type {
  DeniedCall,
  FacadeResolver,
  ServerKitOptions,
  ServiceModule,
} from '@beautinique/backend-server-kit';
import { loadAuditConfig, openAuditService } from '@beautinique/service-audit';
import { loadLogsConfig, openLogsService } from '@beautinique/service-logs';
import {
  IDENTITY_NOT_JOINED,
  loadNotifyConfig,
  openNotifyService,
} from '@beautinique/service-notify';
import type { Clock } from '@beautinique/shared-clock';
import type { Service } from '@beautinique/shared-contracts';

export type ServiceLogger = ReturnType<typeof createLogger>;

/** What the composition root gives a service to open it. */
export interface OpenDeps {
  /** The process's env: each service loads its own namespace from it (SR-071). */
  env: RawValues;
  logger: (service: Service) => ServiceLogger;
  clock: Clock;
  /** The clients of the other services' facades, in the process or over signed HTTP. */
  facades: FacadeResolver;
  /** The process's job queues: a service gives its kinds at its start; the workers start after. */
  jobs: JobQueues;
  /** The ops alerts of the queues and the tickers: a log line until notify has started (D-483). */
  alert: Alert;
  /** How a producer's dispatcher reaches the subscribers' inboxes (D-486 rule 2). */
  delivery: DeliveryTransport;
  /** The kit's hook of a denied call: audit's `recordDenied` (D-486 rule 5). */
  onDenied: (call: DeniedCall) => Promise<void>;
}

/**
 * Until the gateway checks sessions (its ST-3, with identity: D-478 step 5) no request has an
 * actor, so a route that is not public answers 401.
 */
export const NO_SESSION: ServerKitOptions['actorOf'] = () => undefined;

/** A service the gateway joins: how to open it, and its port when it runs alone (split mode). */
export interface ServiceEntry {
  readonly service: Service;
  /** On the laptop only: `127.0.0.1:<splitPort>`. */
  readonly splitPort: number;
  /** The subscribers of its inboxes, so a split sends each event to its process (D-486 rule 2). */
  readonly subscribers?: readonly string[];
  open(deps: OpenDeps): ServiceModule;
}

/**
 * The services in this gateway, in the order they start. They stop the other way round, so logs,
 * first here, stops last and writes the last lines (D-479). Audit starts after notify, whose
 * alerts it raises (D-486).
 */
export const SERVICES_JOINED: readonly ServiceEntry[] = Object.freeze([
  {
    service: 'logs',
    splitPort: 8001,
    open: ({ env, logger, clock }) =>
      openLogsService(loadLogsConfig(env), { logger: logger('logs'), clock }),
  },
  {
    service: 'notify',
    splitPort: 8002,
    // Until identity joins (D-478 step 5) only the owner's grave alerts are emailed, to the
    // service's own address; nobody else's is needed yet.
    open: ({ env, logger, clock, jobs, alert, onDenied }) =>
      openNotifyService(loadNotifyConfig(env), {
        logger: logger('notify'),
        clock,
        actorOf: NO_SESSION,
        onDenied,
        jobs,
        alert,
        recipients: IDENTITY_NOT_JOINED,
      }),
  },
  {
    service: 'audit',
    splitPort: 8003,
    subscribers: ['audit'],
    // Every service's audited actions come to it as events; its alerts go to notify (D-486).
    open: ({ env, logger, clock, facades, alert, onDenied }) =>
      openAuditService(loadAuditConfig(env), {
        logger: logger('audit'),
        clock,
        facades,
        alert,
        actorOf: NO_SESSION,
        onDenied,
      }),
  },
]);

/** The port of a service in split mode, or `undefined` when the gateway does not join it. */
export function splitPortOf(
  service: string,
  entries: readonly ServiceEntry[] = SERVICES_JOINED,
): number | undefined {
  return entries.find((entry) => entry.service === service)?.splitPort;
}
