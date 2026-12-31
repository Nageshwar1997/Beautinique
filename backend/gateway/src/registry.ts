import type { RawValues } from '@beautinique/backend-config';
import type { Alert, DeliveryTransport, JobQueues } from '@beautinique/backend-events';
import type { createLogger } from '@beautinique/backend-logger';
import type {
  DeniedCall,
  FacadeResolver,
  ServerKitOptions,
  ServiceModule,
} from '@beautinique/backend-server-kit';
import { randomUUID } from 'node:crypto';

import { loadAuditConfig, openAuditService } from '@beautinique/service-audit';
import { loadCatalogConfig, openCatalogService } from '@beautinique/service-catalog';
import {
  loadIdentityConfig,
  openIdentityService,
  type CacheClient,
} from '@beautinique/service-identity';
import { identityFacade } from '@beautinique/service-identity/facade';
import { loadLogisticsConfig, openLogisticsService } from '@beautinique/service-logistics';
import { loadMediaConfig, openMediaService } from '@beautinique/service-media';
import {
  loadLogsConfig,
  openLogsService,
  type PartsProbe,
  type Probe,
} from '@beautinique/service-logs';
import {
  loadNotifyConfig,
  openNotifyService,
  type RecipientResolver,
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
  /**
   * Who asks: the actor that the gateway's checks found for the request (D-492), from the request
   * itself (bundle) or from the gateway's signed header (split).
   */
  actorOf: ServerKitOptions['actorOf'];
  /** Whether the process is short of memory now: media takes no upload then (§9 rule 4). */
  memoryTight?: () => boolean;
  /** The process's Valkey connection: identity's session cache (D-492). */
  keyValue?: CacheClient;
  /** The parts of the ops snapshot that the process measures: the gateway's traffic (D-493). */
  probes?: readonly Probe[];
  /** The process's parts for the ops snapshot, read at each one: its modules and its queues (D-494). */
  parts?: () => readonly PartsProbe[];
}

/**
 * Notify's resolver, from identity's facade (D-482, D-488): an account's address for an email, and
 * which sessions are live for a person's push (SR-074), and who answers for a place (D-549). The
 * implementation of notify's interface is joined here, so notify never calls identity itself and the
 * calls have no cycle (docs/ARCHITECTURE.md §2.4 rule 9).
 */
export function identityRecipients(facades: FacadeResolver): RecipientResolver {
  const call = () => ({ actor: undefined, requestId: `notify-${randomUUID()}` });
  return {
    async emailOf({ accountId }) {
      return (await facades(identityFacade).emailOf({ accountId }, call())) ?? undefined;
    },
    liveSessions: (sessionIds) =>
      facades(identityFacade).liveSessions({ sessionIds: [...sessionIds] }, call()),
    areaStaff: (places) => facades(identityFacade).areaStaff({ places: [...places] }, call()),
  };
}

/** A service the gateway joins: how to open it, and its port when it runs alone (split mode). */
export interface ServiceEntry {
  readonly service: Service;
  /** On the laptop only: `127.0.0.1:<splitPort>`. */
  readonly splitPort: number;
  /** The subscribers of its inboxes, so a split sends each event to its process (D-486 rule 2). */
  readonly subscribers?: readonly string[];
  /** It gives its part of the owner's ops page: its sweeps, daily jobs and stuck work (D-508). */
  readonly ops?: boolean;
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
    // Its alerts go to notify, which opens after it: they are raised at the call (D-493).
    open: ({ env, logger, clock, facades, actorOf, onDenied, probes, parts }) =>
      openLogsService(loadLogsConfig(env), {
        logger: logger('logs'),
        clock,
        facades,
        actorOf,
        onDenied,
        ...(probes === undefined ? {} : { probes }),
        ...(parts === undefined ? {} : { parts }),
      }),
  },
  {
    service: 'notify',
    ops: true,
    splitPort: 8002,
    subscribers: ['notify'],
    // An account's address and its live sessions come from identity at the send; they are looked up
    // at the call, so identity may open after notify (D-488). Its settings' audit events go to
    // audit's inbox (D-522), and people's news comes to its own as events (D-541).
    open: ({ env, logger, clock, jobs, alert, onDenied, facades, actorOf, delivery }) =>
      openNotifyService(loadNotifyConfig(env), {
        logger: logger('notify'),
        clock,
        actorOf,
        onDenied,
        jobs,
        alert,
        recipients: identityRecipients(facades),
        delivery,
      }),
  },
  {
    service: 'audit',
    ops: true,
    splitPort: 8003,
    subscribers: ['audit'],
    // Every service's audited actions come to it as events; its alerts go to notify (D-486).
    open: ({ env, logger, clock, facades, alert, onDenied, actorOf }) =>
      openAuditService(loadAuditConfig(env), {
        logger: logger('audit'),
        clock,
        facades,
        alert,
        actorOf,
        onDenied,
      }),
  },
  {
    service: 'identity',
    ops: true,
    splitPort: 8004,
    subscribers: ['identity'],
    // After notify and audit, which it calls: the codes' emails, the security events and its
    // audited actions as events to audit's inbox (D-488). An approved seller comes to its own, for
    // the role in the store (D-553).
    open: ({ env, logger, clock, facades, delivery, alert, onDenied, actorOf, keyValue }) =>
      openIdentityService(loadIdentityConfig(env), {
        logger: logger('identity'),
        ...(keyValue === undefined ? {} : { cacheClient: keyValue }),
        clock,
        actorOf,
        onDenied,
        facades,
        delivery,
        alert,
      }),
  },
  {
    service: 'media',
    ops: true,
    splitPort: 8005,
    subscribers: ['media'],
    // The owner services call it; it calls notify for its weekly match's alerts (D-497). Its
    // private images' encode is a heavy job (D-495 rule 2). Its kill switches' audit events go to
    // audit's inbox (D-521), and identity's news of a closed account comes to its own (D-554).
    open: ({ env, logger, clock, jobs, alert, facades, delivery, memoryTight }) =>
      openMediaService(loadMediaConfig(env), {
        logger: logger('media'),
        clock,
        jobs,
        alert,
        facades,
        delivery,
        ...(memoryTight === undefined ? {} : { memoryTight }),
      }),
  },
  {
    service: 'logistics',
    ops: true,
    splitPort: 8006,
    // Master's location master and its import (D-528): its dry run is a light job and its apply a
    // heavy one, and the apply's audit event goes to audit's inbox.
    open: ({ env, logger, clock, jobs, alert, onDenied, actorOf, delivery }) =>
      openLogisticsService(loadLogisticsConfig(env), {
        logger: logger('logistics'),
        clock,
        actorOf,
        onDenied,
        jobs,
        alert,
        delivery,
      }),
  },
  {
    service: 'catalog',
    ops: true,
    splitPort: 8007,
    subscribers: ['catalog'],
    // After identity, logistics and media, which it calls: a seller's consents, the states with a
    // warehouse and the documents of an application (D-552). Its audited actions go to audit's
    // inbox as events, and identity's news of a closed account comes to its own (D-554).
    open: ({ env, logger, clock, facades, delivery, alert, onDenied, actorOf }) =>
      openCatalogService(loadCatalogConfig(env), {
        logger: logger('catalog'),
        clock,
        actorOf,
        onDenied,
        facades,
        delivery,
        alert,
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
