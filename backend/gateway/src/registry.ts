import type { RawValues } from '@beautinique/backend-config';
import type { createLogger } from '@beautinique/backend-logger';
import type { FacadeResolver, ServiceModule } from '@beautinique/backend-server-kit';
import { loadLogsConfig, openLogsService } from '@beautinique/service-logs';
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
}

/** A service the gateway joins: how to open it, and its port when it runs alone (split mode). */
export interface ServiceEntry {
  readonly service: Service;
  /** On the laptop only: `127.0.0.1:<splitPort>`. */
  readonly splitPort: number;
  open(deps: OpenDeps): ServiceModule;
}

/**
 * The services in this gateway, in the order they start. They stop the other way round, so logs,
 * first here, stops last and writes the last lines (D-479).
 */
export const SERVICES_JOINED: readonly ServiceEntry[] = Object.freeze([
  {
    service: 'logs',
    splitPort: 4101,
    open: ({ env, logger }) => openLogsService(loadLogsConfig(env), { logger: logger('logs') }),
  },
]);

/** The port of a service in split mode, or `undefined` when the gateway does not join it. */
export function splitPortOf(
  service: string,
  entries: readonly ServiceEntry[] = SERVICES_JOINED,
): number | undefined {
  return entries.find((entry) => entry.service === service)?.splitPort;
}
