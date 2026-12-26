import {
  createJobQueues,
  createQueueConnection,
  QUEUE_ANSWER_MS,
  type Alert,
  type EventsLogger,
  type JobQueues,
  type OpsAlert,
} from '@beautinique/backend-events';
import type { Service } from '@beautinique/shared-contracts';

import type { RaiseOps } from './alerts.ts';

/** The job queues' keys in Valkey: `bq` for the bundle, the one process of live. */
export const JOB_QUEUE_PREFIX = 'bq';

/**
 * A split-mode process's own prefix (the laptop): the `heavy` queue is one for each process, so a
 * process never takes a heavy job of a service it does not run.
 */
export function splitJobPrefixOf(service: Service): string {
  return `${JOB_QUEUE_PREFIX}-${service}`;
}

/**
 * An ops alert as a line at error level, which the logs service keeps: before notify has started,
 * and when an alert does not reach it. One that is over is no error, so it has no line.
 */
export function loggedAlert(logger: Pick<EventsLogger, 'error'>): (alert: OpsAlert) => void {
  return (alert) => {
    if (alert.over === true) return;
    logger.error(
      {
        alert: alert.kind,
        service: alert.service,
        severity: alert.severity,
        details: alert.details,
      },
      alert.message,
    );
  };
}

export interface ProcessJobs {
  readonly jobs: JobQueues;
  readonly alert: Alert;
  /** Stops the workers (their running jobs end first) and the queues: before the modules stop. */
  readonly stopWorkers: () => Promise<void>;
  /** Closes the queues' Valkey connection: after the modules have stopped. */
  readonly closeConnection: () => Promise<void>;
  /** From now on the ops alerts go to notify's `raiseAlert` (D-483): once notify has started. */
  readonly raiseWith: (raise: RaiseOps) => void;
}

export interface ProcessJobsOptions {
  redisUrl: string;
  prefix: string;
  /** The connection's name in Valkey (`CLIENT LIST`). */
  name: string;
  logger: EventsLogger;
}

/**
 * The process's job queues on a Valkey connection of their own (docs/ARCHITECTURE.md §4 rules 2
 * and 3): the services' kinds join them when the modules start, and the workers start after that.
 */
export function openProcessJobs({
  redisUrl,
  prefix,
  name,
  logger,
}: ProcessJobsOptions): ProcessJobs {
  const connection = createQueueConnection(redisUrl, name);
  let down = false;
  connection.on('error', (error: Error) => {
    if (!down) logger.warn({ err: error }, 'Valkey does not answer the job queues.');
    down = true;
  });
  connection.on('ready', () => {
    down = false;
  });
  const logged = loggedAlert(logger);
  let raise: RaiseOps | undefined;
  const alert: Alert = async (opsAlert) => {
    if (raise === undefined) {
      logged(opsAlert);
      return;
    }
    try {
      await raise(opsAlert);
    } catch (error) {
      logger.error({ err: error, alert: opsAlert.kind }, 'An ops alert did not reach notify.');
      logged(opsAlert);
    }
  };
  const jobs = createJobQueues({ connection, prefix, logger, alert });
  return {
    jobs,
    alert,
    stopWorkers: () => jobs.close(),
    closeConnection: async () => {
      // A Valkey that is silent never answers `quit`: after a moment the connection just ends.
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, QUEUE_ANSWER_MS);
        timer.unref();
      });
      await Promise.race([connection.quit().catch(() => undefined), late]);
      clearTimeout(timer);
      connection.disconnect();
    },
    raiseWith: (raiseOps) => {
      raise = raiseOps;
    },
  };
}
