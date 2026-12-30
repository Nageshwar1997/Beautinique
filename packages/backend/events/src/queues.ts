import { serializeError } from '@beautinique/backend-logger';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import type { Service } from '@beautinique/shared-contracts';
import { DelayedError, Queue, WaitingError, Worker, type Job } from 'bullmq';
import { Redis } from 'ioredis';
import type { Db } from 'mongodb';

import type { Alert, EventsLogger } from './inbox.ts';
import { isUnavailable, jobAwayDelay } from './retry.ts';
import type { Requeue } from './ticker.ts';
import { subscriberService } from './subscriber.ts';
import { tellOver } from './utils/tell-over.ts';
import { createValkeyGate, ValkeyAway } from './utils/valkey-gate.ts';

/** The queue of the whole process for heavy work: PDF, export, import, media (§4 rule 3). */
export const HEAVY_QUEUE = 'heavy';

/** How many jobs of a service's light queue run at once. */
export const LIGHT_CONCURRENCY = 2;

/** How many heavy jobs run at once in the process (512 MB, R-007). */
export const HEAVY_CONCURRENCY = 1;

/** How many times a job is tried, with a longer wait each time, before it fails for good. */
export const JOB_ATTEMPTS = 5;

/** The wait before the second try of a job; it doubles for each try after. */
export const JOB_BACKOFF_MS = 30_000;

/** How many pending records of a kind one requeue puts back. */
export const REQUEUE_BATCH_SIZE = 500;

/** A failed job stays this long (so the same record is not put back at once), then goes. */
export const FAILED_JOB_AGE_SECONDS = 7 * 24 * 60 * 60;

/** A failed job whose record is still pending rests this long; then the record has a new job. */
export const FAILED_JOB_REST_MS = 60 * 60_000;

/** The longest a producer waits for Valkey: the record is in the database, and the ticker queues it. */
export const QUEUE_ANSWER_MS = 2_000;

/**
 * A connection that waits this long for an answer and gets no byte is closed and made again. A
 * worker's own connection waits up to 10 seconds for a job by design, so it is more than that.
 */
export const QUEUE_SOCKET_MS = 15_000;

export type QueueName = 'light' | 'heavy';

/** The states of a job that is not done: a queue's depth in the ops snapshot (D-494). */
export const DEPTH_STATES = ['waiting', 'prioritized', 'delayed', 'active'] as const;

export interface JobKind {
  /** `<service>.<thing>.<work>`, like `notify.email.send`. The service owns the record. */
  name: string;
  queue: QueueName;
  /**
   * The ids of records whose work is pending in the database (oldest first, up to `limit`):
   * what the ticker puts back on the queue when Valkey has lost it (R-010).
   */
  pending(db: Db, limit: number): Promise<string[]>;
  /**
   * Does the work of one record. It reads the record's state first and does nothing when it is
   * done, and marks it done as it ends: so a job that comes twice works once (§4 rule 4). When what
   * it needs is away (a provider, another service), it throws `serviceUnavailable()`: the job waits
   * and starts again (`JOB_AWAY_DELAYS_MS`) for as long as that lasts, and no try is counted.
   */
  run(recordId: string, context: { db: Db }): Promise<void>;
}

const KIND = /^([a-z]+)(\.[a-z][A-Za-z0-9]*){2}$/;
// A record's id, in the job's id: BullMQ takes no `:` in an id.
const RECORD_ID = /^[A-Za-z0-9_-]{1,128}$/;

/** A kind of job, checked once at boot. */
export function defineJob(kind: JobKind): JobKind {
  if (!KIND.test(kind.name)) {
    throw new RangeError(
      `The job ${kind.name} is not <service>.<thing>.<work>, like notify.email.send.`,
    );
  }
  subscriberService(kind.name.slice(0, kind.name.indexOf('.')));
  // Checked as what it is at run time: a caller in plain JavaScript may give anything.
  const queue: unknown = kind.queue;
  if (queue !== 'light' && queue !== 'heavy') {
    throw new RangeError(`The queue of ${kind.name} is light or heavy.`);
  }
  return kind;
}

/** The job's id: its kind and its record's id, so the same record's work is one job (§4 rule 2). */
export function jobIdOf(kind: string, recordId: string): string {
  if (!RECORD_ID.test(recordId)) {
    throw new RangeError(`The record id of a ${kind} job is 1 to 128 letters, digits, _ and -.`);
  }
  return `${kind}.${recordId}`;
}

/**
 * The one Valkey connection that the queues of a process share (each worker adds its own for
 * waiting). BullMQ needs `maxRetriesPerRequest: null`; the rate limit counter, which must fail at
 * once when Valkey is down, has a connection of its own. The workers' connections copy its options,
 * so it has no `commandTimeout`: that would end their wait for a job.
 */
export function createQueueConnection(url: string, name: string): Redis {
  return new Redis(url, {
    connectionName: name,
    maxRetriesPerRequest: null,
    socketTimeout: QUEUE_SOCKET_MS,
  });
}

export interface JobQueuesOptions {
  connection: Redis;
  /** The keys' prefix in Valkey, like `bq`. */
  prefix: string;
  logger: EventsLogger;
  alert: Alert;
  /** The process's own clock, by which BullMQ writes a job's times; a test may give another. */
  clock?: Clock;
}

export interface ServiceJobs extends Requeue {
  /**
   * Puts a record's work on its queue; once only while the job is there. Call it after the commit.
   * When Valkey does not answer (`QUEUE_ANSWER_MS`), it warns and returns: the ticker queues it later.
   */
  enqueue(kind: JobKind, recordId: string): Promise<void>;
}

export interface JobQueues {
  /** The jobs of one service: its light queue, and its heavy kinds on the process's heavy queue. */
  service(service: Service, options: { db: Db; kinds: readonly JobKind[] }): ServiceJobs;
  /** Starts the workers: one for each service's light queue, and one for the heavy queue. */
  startWorkers(): void;
  /**
   * Holds this process's heavy queue, or lets it go on: its running job ends, and no new one starts
   * while it is held (docs/ARCHITECTURE.md §9 rule 4). The jobs wait in Valkey, and the light queues
   * go on.
   */
  holdHeavy(held: boolean): void;
  /**
   * Each queue's depth, by its name (a service's light queue, and `heavy`): its jobs that are not
   * done, in the states of `DEPTH_STATES` (docs/ARCHITECTURE.md §8 rule 6, D-494). It rejects when
   * Valkey does not answer.
   */
  depths(): Promise<Readonly<Record<string, number>>>;
  /** Stops the workers (their jobs end first) and the queues. The connection stays the caller's. */
  close(): Promise<void>;
}

interface Registered {
  kind: JobKind;
  db: Db;
}

/**
 * The job queues of a process (docs/ARCHITECTURE.md §4 rules 2 and 3): BullMQ only runs the work;
 * the record of the work is in the database, and the job's id is the record's. A job holds only
 * the record's id, never personal data.
 */
export function createJobQueues({
  connection,
  prefix,
  logger,
  alert,
  clock = systemClock,
}: JobQueuesOptions): JobQueues {
  const kinds = new Map<string, Registered>();
  const queues = new Map<string, Queue>();
  // By the name of its queue.
  const workers = new Map<string, Worker>();
  let heavyHeld = false;
  const services = new Set<string>();
  const valkey = createValkeyGate(connection, QUEUE_ANSWER_MS);
  // The records whose job failed for good, by the job's name, while its alert may be open. Each name
  // starts with none of them, so its first job that is done also puts right an alert that an
  // earlier process left open.
  const failedRecords = new Map<string, Set<string>>();
  // The names with a job done since their last failure.
  const working = new Set<string>();

  const failedFor = (name: string, recordId: string): void => {
    const records = failedRecords.get(name) ?? new Set<string>();
    failedRecords.set(name, records.add(recordId));
  };

  // The jobs of a name are done again, and none of the records that failed waits any more: its alert
  // is put right. `pending` is what the ticker just read.
  async function putRight(
    service: string,
    name: string,
    pending: readonly string[],
  ): Promise<void> {
    const records = failedRecords.get(name);
    if (records === undefined || !working.has(name)) return;
    if (pending.some((recordId) => records.has(recordId))) return;
    failedRecords.delete(name);
    await tellOver(
      { alert, logger },
      {
        kind: 'events.jobFailed',
        service,
        message: `The jobs ${name} are done again.`,
        details: { job: name },
      },
      () => Promise.resolve(null),
    );
  }

  const queueOf = (name: string): Queue => {
    let queue = queues.get(name);
    if (queue === undefined) {
      queue = new Queue(name, {
        connection,
        prefix,
        defaultJobOptions: {
          attempts: JOB_ATTEMPTS,
          backoff: { type: 'exponential', delay: JOB_BACKOFF_MS },
          removeOnComplete: true,
          removeOnFail: { age: FAILED_JOB_AGE_SECONDS },
        },
      });
      // Without a listener BullMQ writes these to the console, past the logger and its masking. What a
      // call asked rejects on its own, and while Valkey is away each try to reach it gives one more.
      queue.on('error', (thrown) => {
        if (!valkey.isAway())
          logger.warn({ err: thrown, queue: name }, 'A job queue had an error.');
      });
      queues.set(name, queue);
    }
    return queue;
  };

  async function runJob(job: Job<{ recordId: string }>, token?: string): Promise<void> {
    const registered = kinds.get(job.name);
    if (registered === undefined) throw new RangeError(`No kind takes the job ${job.name}.`);
    try {
      await registered.kind.run(job.data.recordId, { db: registered.db });
    } catch (thrown) {
      if (!isUnavailable(thrown)) throw thrown;
      // What it needs is away: not the job's fault, so not one of its tries (§10.2 rule 11).
      const { type, message } = serializeError(thrown);
      logger.warn(
        { job: job.name, recordId: job.data.recordId, reason: `${type}: ${message}` },
        'A job waits: what it needs is away.',
      );
      await job.moveToDelayed(clock.now().getTime() + jobAwayDelay(job.attemptsStarted), token);
      throw new DelayedError();
    }
  }

  // A worker that was waiting for a job as the hold came still takes one: it goes back to its queue,
  // and that is not one of its tries.
  async function runHeavyJob(job: Job<{ recordId: string }>, token?: string): Promise<void> {
    if (heavyHeld) {
      await job.moveToWait(token);
      throw new WaitingError();
    }
    await runJob(job, token);
  }

  // BullMQ's pause is this worker's own: another process's heavy worker goes on. `true` does not wait
  // for the running job. To pause a paused worker, or to let a running one go on, changes nothing.
  async function applyHold(): Promise<void> {
    const worker = workers.get(HEAVY_QUEUE);
    try {
      await (heavyHeld ? worker?.pause(true) : worker?.resume());
    } catch (thrown) {
      logger.error(
        { err: thrown, held: heavyHeld },
        'The heavy queue could not be held or let go.',
      );
    }
  }

  function onFailed(job: Job<{ recordId: string }> | undefined, thrown: Error): void {
    if (job === undefined) return;
    const details = { job: job.name, recordId: job.data.recordId, attempts: job.attemptsMade };
    // Only a job that BullMQ gave up has its end. The count of its tries does not say so: one whose
    // process ended twice while it ran is given up before its last try.
    if (job.finishedOn === undefined) {
      logger.warn({ ...details, err: thrown }, 'A job failed and will be tried again.');
      return;
    }
    failedFor(job.name, job.data.recordId);
    working.delete(job.name);
    // BullMQ gives up a job that it found stalled a second time by a failure it keeps on the job.
    const stalled = Boolean(job.deferredFailure);
    logger.error(
      { ...details, err: thrown },
      stalled
        ? 'A job was given up: its process ended twice while it ran.'
        : 'A job failed after its last try.',
    );
    Promise.resolve(
      alert({
        kind: 'events.jobFailed',
        severity: 2,
        service: job.name.slice(0, job.name.indexOf('.')),
        message: stalled
          ? `The job ${job.name} was given up: its process ended twice while it ran.`
          : `The job ${job.name} failed after ${String(job.attemptsMade)} tries.`,
        details,
      }),
    ).catch((raised: unknown) => {
      logger.error({ ...details, err: raised }, 'The alert of a failed job could not be raised.');
    });
  }

  // Puts pending records' jobs on their queue. A job that is there already (waiting or running) is not
  // added again. One that failed for good keeps its record's id: once it has rested it goes, so that
  // its record, still pending, has a new job with new tries.
  async function putBack(kind: JobKind, queue: Queue, recordIds: readonly string[]): Promise<void> {
    const jobs = recordIds.map((recordId) => ({
      name: kind.name,
      data: { recordId },
      opts: { jobId: jobIdOf(kind.name, recordId) },
    }));
    const ids = jobs.map(({ opts }) => opts.jobId);
    // BullMQ keeps the failed jobs in a sorted set, each at the moment it ended.
    const endedAt = await valkey.run(() => connection.zmscore(queue.toKey('failed'), ids));
    recordIds.forEach((recordId, index) => {
      if ((endedAt[index] as string | null) !== null) failedFor(kind.name, recordId);
    });
    const restedSince = clock.now().getTime() - FAILED_JOB_REST_MS;
    const rested = ids.filter((_id, index) => {
      const ended = endedAt[index] as string | null;
      return ended !== null && Number(ended) <= restedSince;
    });
    await valkey.run(() => Promise.all(rested.map((id) => queue.remove(id))));
    await valkey.run(() => queue.addBulk(jobs));
  }

  return {
    service(service, { db, kinds: given }) {
      if (services.has(service)) throw new RangeError(`The jobs of ${service} are given twice.`);
      // All checked first: a service that is refused leaves nothing behind.
      const names = new Set<string>();
      for (const kind of given) {
        defineJob(kind);
        if (!kind.name.startsWith(`${service}.`)) {
          throw new RangeError(`The job ${kind.name} is not of ${service}.`);
        }
        if (names.has(kind.name)) throw new RangeError(`The job ${kind.name} is given twice.`);
        names.add(kind.name);
      }
      services.add(service);
      const own = [...given];
      for (const kind of own) {
        kinds.set(kind.name, { kind, db });
        failedRecords.set(kind.name, new Set());
      }
      const queueFor = (kind: JobKind): Queue =>
        queueOf(kind.queue === 'heavy' ? HEAVY_QUEUE : service);
      return {
        async enqueue(kind, recordId) {
          if (kinds.get(kind.name)?.kind !== kind)
            throw new RangeError(`The job ${kind.name} is not of ${service}.`);
          const jobId = jobIdOf(kind.name, recordId);
          try {
            await valkey.run(() => queueFor(kind).add(kind.name, { recordId }, { jobId }));
          } catch (thrown) {
            if (!(thrown instanceof ValkeyAway)) throw thrown;
            logger.warn(
              { err: thrown, job: kind.name, recordId },
              'A job was not queued; the ticker will queue it.',
            );
          }
        },
        async requeuePending() {
          let count = 0;
          for (const kind of own) {
            const ids = await kind.pending(db, REQUEUE_BATCH_SIZE);
            if (ids.length > 0) {
              try {
                await putBack(kind, queueFor(kind), ids);
              } catch (thrown) {
                if (!(thrown instanceof ValkeyAway)) throw thrown;
                // The tick goes on: this and the kinds after it wait for the next one.
                logger.warn({ err: thrown, job: kind.name }, 'The pending jobs wait for Valkey.');
                return count;
              }
              count += ids.length;
            }
            await putRight(service, kind.name, ids);
          }
          return count;
        },
      };
    },
    startWorkers() {
      if (workers.size > 0) return;
      // Each worker waits on its own queue: their order is no matter.
      for (const name of [...services, HEAVY_QUEUE]) {
        const worker = new Worker(name, name === HEAVY_QUEUE ? runHeavyJob : runJob, {
          connection,
          prefix,
          concurrency: name === HEAVY_QUEUE ? HEAVY_CONCURRENCY : LIGHT_CONCURRENCY,
        });
        worker.on('completed', (job) => working.add(job.name));
        worker.on('failed', onFailed);
        worker.on('error', (thrown) => {
          logger.error({ err: thrown, queue: name }, 'A job worker had an error.');
        });
        workers.set(name, worker);
      }
      void applyHold();
    },
    holdHeavy(held) {
      heavyHeld = held;
      void applyHold();
    },
    async depths() {
      const depths = await Promise.all(
        [...services, HEAVY_QUEUE].map(async (name) => {
          const counts = await valkey.run(() => queueOf(name).getJobCounts(...DEPTH_STATES));
          return [name, Object.values(counts).reduce((sum, count) => sum + count, 0)] as const;
        }),
      );
      return Object.fromEntries(depths);
    },
    async close() {
      await Promise.all([...workers.values()].map((worker) => worker.close()));
      workers.clear();
      await Promise.all([...queues.values()].map((queue) => queue.close()));
      queues.clear();
      valkey.close();
    },
  };
}
