import { randomUUID } from 'node:crypto';

import { defineCollection, defineCollections, releaseSchema } from '@beautinique/backend-mongo';
import { serviceUnavailable } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { SERVICES } from '@beautinique/shared-contracts';
import { Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createJobQueues,
  createQueueConnection,
  defineJob,
  FAILED_JOB_REST_MS,
  HEAVY_CONCURRENCY,
  HEAVY_QUEUE,
  jobIdOf,
  LIGHT_CONCURRENCY,
  QUEUE_ANSWER_MS,
  QUEUE_SOCKET_MS,
  type JobKind,
  type JobQueues,
} from '../src/queues.ts';
import { ValkeyAway } from '../src/utils/valkey-gate.ts';
import { clockAt, recordingAlert, recordingLogger } from './utils/fixtures.ts';
import { setUpOnce } from './utils/hooks.ts';
import {
  connectTest,
  integrationRuns,
  MONGO_PORT,
  testDatabase,
  VALKEY_PORT,
  VALKEY_URL,
} from './utils/mongo.ts';
import { startValkeyProxy, type ValkeyProxy } from './utils/valkey-proxy.ts';
import { createWaits } from './utils/wait.ts';

// Every wait of this file: at most WAIT_MS, and none once one has run out.
const { waitUntil, within } = createWaits();

const runs = await integrationRuns('queues.int.test.ts', [MONGO_PORT, VALKEY_PORT]);

const emails = defineCollection({
  name: 'email_jobs',
  retention: 'tech',
  indexes: [{ name: 'status_id', key: { status: 1, _id: 1 } }],
  expiry: { never: 'A test collection.' },
  accountDelete: { none: 'A test collection.' },
});

interface EmailJob {
  _id: ObjectId;
  status: 'pending' | 'sent';
  runs: number;
}

describe.skipIf(!runs)(
  'the job queues on the real Valkey and MongoDB (docs/ARCHITECTURE.md §4 rules 2 and 3)',
  () => {
    let client: MongoClient;
    let db: Db;
    let connection: Redis;
    let queues: JobQueues | undefined;
    // Keys of their own, so a laptop's Valkey with other things in it is left as it was.
    let prefix: string;
    const logger = recordingLogger();
    const alert = recordingAlert();
    clockAt();

    // The work of one email: it reads the record first and does nothing when it is sent (§4 rule 4).
    let send: JobKind;
    // Made for each test, not while the file is collected: a change that makes it throw then
    // fails the test (docs/LESSONS.md §6).
    beforeEach(() => {
      send = defineJob({
        name: 'notify.email.send',
        queue: 'light',
        async pending(own, limit) {
          const records = await own
            .collection<EmailJob>('email_jobs')
            .find({ status: 'pending' }, { sort: { _id: 1 }, limit, projection: { _id: 1 } })
            .toArray();
          return records.map((record) => record._id.toHexString());
        },
        async run(recordId, { db: own }) {
          const jobs = own.collection<EmailJob>('email_jobs');
          const _id = ObjectId.createFromHexString(recordId);
          // One step: only a pending record is sent, and it is sent with its count.
          await jobs.updateOne(
            { _id, status: 'pending' },
            { $set: { status: 'sent' }, $inc: { runs: 1 } },
          );
        },
      });
    });

    async function newRecords(count: number): Promise<string[]> {
      const records = Array.from({ length: count }, () => ({
        _id: new ObjectId(),
        status: 'pending' as const,
        runs: 0,
      }));
      await db.collection<EmailJob>('email_jobs').insertMany(records);
      return records.map((record) => record._id.toHexString());
    }
    const runsOf = async (ids: string[]) =>
      (
        await db
          .collection<EmailJob>('email_jobs')
          .find({ _id: { $in: ids.map((id) => ObjectId.createFromHexString(id)) } })
          .toArray()
      ).map((record) => record.runs);
    // "Valkey is empty": every key of these tests goes (as after a restart without its data).
    async function emptyValkey(): Promise<void> {
      const keys = await connection.keys(`${prefix}:*`);
      if (keys.length > 0) await connection.del(...keys);
    }
    // A queue of the tests' own, to look into, closed after.
    async function inQueue<T>(name: string, look: (queue: Queue) => Promise<T>): Promise<T> {
      const queue = new Queue(name, { connection, prefix });
      try {
        return await look(queue);
      } finally {
        await queue.close();
      }
    }
    const waiting = (name: string) =>
      inQueue(name, (queue) => queue.getJobCounts('waiting', 'active', 'delayed'));
    // The one run of a heavy job that nothing holds: one that is put back on its queue fails here at
    // once, not after a wait in which it goes round and round.
    async function runsAtOnce(id: string): Promise<void> {
      const putBack = vi.spyOn(Job.prototype, 'moveToWait');
      await waitUntil(async () => {
        const [runs = 0] = await runsOf([id]);
        expect(runs + putBack.mock.calls.length).toBeGreaterThan(0);
      });
      expect(putBack).not.toHaveBeenCalled();
      putBack.mockRestore();
      expect(await runsOf([id])).toEqual([1]);
    }

    setUpOnce(async () => {
      ({ client } = await connectTest('queues'));
      db = testDatabase(client, 'queues');
      await releaseSchema(db, defineCollections('notify', [emails]), {
        clock: clockAt(),
        owner: 'test',
      });
      connection = createQueueConnection(VALKEY_URL, `bq-test-queues-${randomUUID().slice(0, 8)}`);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
      if (queues !== undefined) await within(queues.close(), 'The close of the queues');
      queues = undefined;
      await emptyValkey();
      prefix = `bq-test-${randomUUID().slice(0, 8)}`;
      await db.collection('email_jobs').deleteMany({});
    });

    afterAll(async () => {
      if (queues !== undefined) await within(queues.close(), 'The close of the queues');
      await emptyValkey();
      await db.dropDatabase();
      await client.close();
      connection.disconnect();
    });

    it("AC-PLATFORM-7: a job runs its record's work once, and the job id is the record's", async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const [id] = await newRecords(1);
      const recordId = id as string;

      await within(notify.enqueue(send, recordId), 'The job on its queue');
      await within(notify.enqueue(send, recordId), 'The job on its queue');
      const job = await inQueue('notify', (queue) => queue.getJob(jobIdOf(send.name, recordId)));
      expect(job?.data).toEqual({ recordId });
      expect((await waiting('notify')).waiting).toBe(1);

      queues.startWorkers();
      await waitUntil(async () => {
        expect(await runsOf([recordId])).toEqual([1]);
      });
    });

    it("AC-PLATFORM-7: Valkey is empty: the ticker's requeue puts the pending work back, and none runs twice", async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const ids = await newRecords(5);
      for (const id of ids) await within(notify.enqueue(send, id), 'The job on its queue');

      // Valkey loses everything before a worker took them.
      await emptyValkey();
      expect((await waiting('notify')).waiting).toBe(0);

      // The ticker puts them back, twice over: still one job for each record.
      expect(await within(notify.requeuePending(), 'The requeue')).toBe(5);
      expect(await within(notify.requeuePending(), 'The requeue')).toBe(5);
      expect((await waiting('notify')).waiting).toBe(5);

      queues.startWorkers();
      await waitUntil(async () => {
        expect(await runsOf(ids)).toEqual([1, 1, 1, 1, 1]);
      });
      // Done: nothing is pending, so nothing is put back.
      expect(await within(notify.requeuePending(), 'The requeue')).toBe(0);
    });

    it("AC-PLATFORM-7: a heavy kind goes to the one heavy queue of the process; a light one to its service's", async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const build: JobKind = defineJob({ ...send, name: 'finance.export.build', queue: 'heavy' });
      const finance = queues.service('finance', { db, kinds: [build] });
      const [id] = await newRecords(1);

      await within(finance.enqueue(build, id as string), 'The job on its queue');

      expect((await waiting(HEAVY_QUEUE)).waiting).toBe(1);
      expect((await waiting('finance')).waiting).toBe(0);
      queues.startWorkers();
      await runsAtOnce(id as string);
    });

    it('§9 rule 4: a held heavy queue starts no job, the light ones go on, and it goes on when let go', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const own = queues;
      const build: JobKind = defineJob({ ...send, name: 'finance.export.build', queue: 'heavy' });
      const finance = own.service('finance', { db, kinds: [build] });
      const notify = own.service('notify', { db, kinds: [send] });
      const [first, light, second, third] = (await newRecords(4)) as [
        string,
        string,
        string,
        string,
      ];

      // Held before its worker starts: there is nothing to pause yet, and that is no error.
      logger.lines.length = 0;
      own.holdHeavy(false);
      own.holdHeavy(true);
      own.startWorkers();
      await within(finance.enqueue(build, first), 'The heavy job on its queue');
      await within(notify.enqueue(send, light), 'The light job on its queue');
      await waitUntil(async () => {
        expect(await runsOf([light])).toEqual([1]);
      });
      expect(await runsOf([first])).toEqual([0]);
      expect(logger.lines).toEqual([]);
      // The worker does not even take it, only to put it back again and again.
      expect(
        await inQueue(HEAVY_QUEUE, async (queue) =>
          (await queue.getJobs(['waiting'])).map((job) => job.attemptsStarted),
        ),
      ).toEqual([0]);

      own.holdHeavy(false);
      await runsAtOnce(first);
      await waitUntil(async () => {
        expect(await own.depths()).toMatchObject({ heavy: 0 });
      });

      // Held while its worker waits for a job: the next one waits too, however often it is said.
      own.holdHeavy(true);
      own.holdHeavy(true);
      await within(finance.enqueue(build, second), 'The heavy job on its queue');
      await within(notify.enqueue(send, third), 'The light job on its queue');
      await waitUntil(async () => {
        expect(await runsOf([third])).toEqual([1]);
      });
      expect(await runsOf([second])).toEqual([0]);
      expect(await within(own.depths(), 'The depths of the queues')).toMatchObject({ heavy: 1 });
      own.holdHeavy(false);
      await waitUntil(async () => {
        expect(await runsOf([second])).toEqual([1]);
      });
    });

    it('a hold does not wait for the running job, and one that fails is an error in the log', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const away = new Error('Valkey is away.');
      const pause = vi.spyOn(Worker.prototype, 'pause').mockRejectedValue(away);
      queues.startWorkers();
      queues.holdHeavy(true);
      await waitUntil(() => {
        expect(logger.lines).toContainEqual({
          level: 'error',
          fields: { err: away, held: true },
          message: 'The heavy queue could not be held or let go.',
        });
      });
      expect(pause.mock.calls).toEqual([[true]]);
    });

    it("AC-LOGS-4: a queue's depth is its jobs not done yet: waiting, prioritized, delayed and running (D-494)", async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const own = queues;
      const notify = own.service('notify', { db, kinds: [send] });
      const depths = () => within(own.depths(), 'The depths of the queues');
      expect(await depths()).toEqual({ notify: 0, heavy: 0 });

      for (const id of await newRecords(2)) {
        await within(notify.enqueue(send, id), 'The job on its queue');
      }
      await inQueue('notify', async (queue) => {
        await queue.add(send.name, { recordId: 'later' }, { jobId: 'later', delay: 60_000 });
        await queue.add(send.name, { recordId: 'urgent' }, { jobId: 'urgent', priority: 1 });
      });
      expect(await waiting('notify')).toMatchObject({ waiting: 2, delayed: 1 });
      expect(await depths()).toEqual({ notify: 4, heavy: 0 });

      // A worker of the test's own holds the job it takes: running, it is still in the depth.
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const worker = new Worker('notify', () => held, { connection, prefix, concurrency: 1 });
      try {
        await waitUntil(async () => {
          expect((await waiting('notify')).active).toBe(1);
        });
        expect(await depths()).toEqual({ notify: 4, heavy: 0 });

        // Done jobs leave it; the delayed one is still to come.
        release();
        await waitUntil(async () => {
          expect(await depths()).toEqual({ notify: 1, heavy: 0 });
        });
      } finally {
        release();
        await within(worker.close(), 'The close of the worker');
      }
    });

    it('AC-PLATFORM-7: a job that fails every try fails for good, with an alert', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const broken = defineJob({
        ...send,
        name: 'notify.email.broken',
        run: () => Promise.reject(new TypeError('The template is not there.')),
      });
      queues.service('notify', { db, kinds: [broken] });
      const [id] = await newRecords(1);
      const before = alert.raised.length;

      // Two tries a moment apart, so the test does not wait for the real backoff.
      await inQueue('notify', (queue) =>
        queue.add(
          broken.name,
          { recordId: id },
          {
            jobId: jobIdOf(broken.name, id as string),
            attempts: 2,
            backoff: { type: 'fixed', delay: 1 },
          },
        ),
      );
      queues.startWorkers();

      await waitUntil(() => {
        expect(alert.raised.slice(before).map((raised) => raised.kind)).toEqual([
          'events.jobFailed',
        ]);
      });
      expect(alert.raised.at(-1)).toMatchObject({
        service: 'notify',
        details: { job: 'notify.email.broken', recordId: id, attempts: 2 },
      });
    });

    it('R-007: a process of every service has its queues within 20 Valkey connections', async () => {
      const name = `bq-test-count-${randomUUID().slice(0, 8)}`;
      const shared = createQueueConnection(VALKEY_URL, name);
      queues = createJobQueues({ connection: shared, prefix, logger, alert });
      for (const service of SERVICES) {
        const kind = defineJob({ ...send, name: `${service}.work.run` });
        queues.service(service, { db, kinds: [kind] });
      }
      queues.startWorkers();
      const counter = new Redis(VALKEY_URL);
      await waitUntil(async () => {
        const list = String(await counter.call('CLIENT', 'LIST'));
        // BullMQ names each connection of a queue `<prefix>:<queue>`; the shared one may keep its own name.
        const ours = list
          .split('\n')
          .filter((line) => line.includes(`name=${prefix}:`) || line.includes(`name=${name} `));
        // Every worker has its connection for waiting: the services and the heavy queue.
        expect(ours.length).toBeGreaterThanOrEqual(SERVICES.length + 1);
        expect(ours.length).toBeLessThanOrEqual(20);
      });
      await queues.close();
      queues = undefined;
      counter.disconnect();
      shared.disconnect();
    });

    it('AC-PLATFORM-7: an alert of a failed job that cannot be raised is logged; a kind not given cannot be put on a queue', async () => {
      queues = createJobQueues({
        connection,
        prefix,
        logger,
        alert: () => Promise.reject(new Error('The push service is down.')),
      });
      const broken = defineJob({
        ...send,
        name: 'notify.email.broken',
        run: () => Promise.reject(new TypeError('The template is not there.')),
      });
      const notify = queues.service('notify', { db, kinds: [broken] });
      const [id] = await newRecords(1);
      await expect(notify.enqueue(send, id as string)).rejects.toThrow(
        'The job notify.email.send is not of notify.',
      );
      await inQueue('notify', (queue) =>
        queue.add(
          broken.name,
          { recordId: id },
          { jobId: jobIdOf(broken.name, id as string), attempts: 1 },
        ),
      );
      queues.startWorkers();
      queues.startWorkers();

      await waitUntil(() => {
        expect(logger.lines.map((line) => line.message)).toContain(
          'The alert of a failed job could not be raised.',
        );
      });
      const told = logger.lines.find(
        (line) => line.message === 'The alert of a failed job could not be raised.',
      );
      expect(told?.fields).toMatchObject({ job: 'notify.email.broken', recordId: id, attempts: 1 });
      expect(told?.fields['err']).toEqual(new Error('The push service is down.'));
    });

    it('AC-PLATFORM-7: a job goes with its tries, its wait, and how long it stays once it ended', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const [id] = await newRecords(1);
      await within(notify.enqueue(send, id as string), 'The job on its queue');

      const job = await inQueue('notify', (queue) =>
        queue.getJob(jobIdOf(send.name, id as string)),
      );
      expect(job?.opts).toMatchObject({
        attempts: 5,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 60 * 60 },
      });
    });

    it('AC-PLATFORM-7: one queue object for each queue, nothing put back when nothing is pending, and close ends each once', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const add = vi.spyOn(Queue.prototype, 'add');
      const addBulk = vi.spyOn(Queue.prototype, 'addBulk');
      const closeQueue = vi.spyOn(Queue.prototype, 'close');
      const closeWorker = vi.spyOn(Worker.prototype, 'close');
      try {
        const ids = await newRecords(2);
        for (const id of ids) await within(notify.enqueue(send, id), 'The job on its queue');
        expect(new Set(add.mock.contexts).size).toBe(1);
        await db.collection('email_jobs').deleteMany({});
        expect(await within(notify.requeuePending(), 'The requeue')).toBe(0);
        expect(addBulk).not.toHaveBeenCalled();

        queues.startWorkers();
        queues.startWorkers();
        await queues.close();
        // The notify worker and the heavy one, once; and the notify queue.
        expect(closeWorker).toHaveBeenCalledTimes(2);
        expect(closeQueue).toHaveBeenCalledTimes(1);
        await queues.close();
        expect(closeQueue).toHaveBeenCalledTimes(1);
        expect(closeWorker).toHaveBeenCalledTimes(2);
      } finally {
        vi.restoreAllMocks();
      }
      queues = undefined;
    });

    it('AC-PLATFORM-7: each worker by its queue: the heavy one with its own concurrency, and an error of one is logged', () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      queues.service('notify', { db, kinds: [send] });
      const on = vi.spyOn(Worker.prototype, 'on');
      try {
        queues.startWorkers();
        // They are started once, however often it is asked.
        queues.startWorkers();
        const workers = [...new Set(on.mock.contexts as Worker[])];
        expect(workers.map((worker) => [worker.name, worker.concurrency])).toEqual([
          ['notify', LIGHT_CONCURRENCY],
          [HEAVY_QUEUE, HEAVY_CONCURRENCY],
        ]);
        const failed = on.mock.calls.find(([event]) => event === 'failed')?.[1] as (
          job: undefined,
          thrown: Error,
        ) => void;
        const before = logger.lines.length;
        // BullMQ gives no job when it could not read it: nothing to say of it.
        failed(undefined, new Error('No job.'));
        expect(logger.lines).toHaveLength(before);

        const thrown = new Error('The connection broke.');
        workers[0]?.emit('error', thrown);
        expect(logger.lines.at(-1)).toEqual({
          level: 'error',
          fields: { err: thrown, queue: 'notify' },
          message: 'A job worker had an error.',
        });
      } finally {
        on.mockRestore();
      }
    });

    it('AC-PLATFORM-7: a job no kind takes fails, is told at each try, and its last try raises an alert', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      queues.service('notify', { db, kinds: [send] });
      const before = { lines: logger.lines.length, alerts: alert.raised.length };
      await inQueue('notify', (queue) =>
        queue.add(
          'notify.email.unknown',
          { recordId: 'r1' },
          { jobId: 'notify.email.unknown.r1', attempts: 2, backoff: { type: 'fixed', delay: 1 } },
        ),
      );
      queues.startWorkers();

      await waitUntil(() => {
        expect(alert.raised.length).toBe(before.alerts + 1);
      });
      const details = { job: 'notify.email.unknown', recordId: 'r1' };
      const lines = logger.lines.slice(before.lines);
      expect(lines.map((line) => [line.level, line.message, line.fields['attempts']])).toEqual([
        ['warn', 'A job failed and will be tried again.', 1],
        ['error', 'A job failed after its last try.', 2],
      ]);
      for (const line of lines) {
        expect(line.fields).toMatchObject(details);
        expect(line.fields['err']).toEqual(
          new RangeError('No kind takes the job notify.email.unknown.'),
        );
      }
      expect(alert.raised.at(-1)).toMatchObject({
        message: 'The job notify.email.unknown failed after 2 tries.',
      });
    });

    // A clock some time behind or before the process's own, by which BullMQ writes its times.
    const shifted = (ms: number) => ({ now: () => new Date(Date.now() + ms) });
    const linesFrom = (start: number) =>
      logger.lines.slice(start).map((line) => [line.level, line.message]);
    // A job of the kind that fails its one try, as one that has used them all.
    async function failForGood(kind: JobKind, recordId: string): Promise<number> {
      const jobId = jobIdOf(kind.name, recordId);
      return inQueue('notify', async (queue) => {
        await queue.add(kind.name, { recordId }, { jobId, attempts: 1 });
        let ended: number | undefined;
        await waitUntil(async () => {
          ended = (await queue.getJob(jobId))?.finishedOn;
          expect(ended).toBeGreaterThan(0);
        });
        return ended as number;
      });
    }

    it('§10.2 rule 11: what a job needs is away: it waits 1, 2, 4, 8, then every 15 minutes, no try is counted and nobody is told', async () => {
      // A clock far behind: each wait is over at once, and shows when the job would have started.
      const clock = createFakeClock(new Date('2026-11-27T04:30:00.000Z'));
      queues = createJobQueues({ connection, prefix, logger, alert, clock });
      let starts = 0;
      const away = defineJob({
        ...send,
        async run(recordId, context) {
          starts += 1;
          if (starts <= 6) throw serviceUnavailable(5);
          await send.run(recordId, context);
        },
      });
      const notify = queues.service('notify', { db, kinds: [away] });
      const [id] = await newRecords(1);
      const recordId = id as string;
      const before = { lines: logger.lines.length, alerts: alert.raised.length };
      const move = vi.spyOn(Job.prototype, 'moveToDelayed');
      try {
        await within(notify.enqueue(away, recordId), 'The job on its queue');
        queues.startWorkers();
        await waitUntil(async () => {
          expect(await runsOf([recordId])).toEqual([1]);
        });
        const now = clock.now().getTime();
        expect(move.mock.calls.map(([at]) => (at - now) / 60_000)).toEqual([1, 2, 4, 8, 15, 15]);
      } finally {
        move.mockRestore();
      }
      expect(starts).toBe(7);
      expect(alert.raised).toHaveLength(before.alerts);
      expect(linesFrom(before.lines)).toEqual(
        Array.from({ length: 6 }, () => ['warn', 'A job waits: what it needs is away.']),
      );
      expect(logger.lines.at(-1)?.fields).toEqual({
        job: 'notify.email.send',
        recordId,
        reason: 'AppError: The service is busy. Try again in a moment.',
      });
    });

    it('§10.2 rule 11: a job that waits for what is away is still there, with all its tries', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const away = defineJob({ ...send, run: () => Promise.reject(serviceUnavailable(5)) });
      const notify = queues.service('notify', { db, kinds: [away] });
      const [id] = await newRecords(1);
      const jobId = jobIdOf(away.name, id as string);
      await within(notify.enqueue(away, id as string), 'The job on its queue');
      const from = Date.now();
      queues.startWorkers();

      await waitUntil(async () => {
        expect((await waiting('notify')).delayed).toBe(1);
      });
      const job = await inQueue('notify', (queue) => queue.getJob(jobId));
      expect(job).toMatchObject({ attemptsMade: 0, attemptsStarted: 1 });
      expect(job?.finishedOn).toBeUndefined();
      // A minute from its start; the test itself takes some seconds at most.
      expect(job?.delay).toBeGreaterThan(50_000);
      expect(job?.delay).toBeLessThanOrEqual(60_000);
      expect(Date.now() - from).toBeLessThan(10_000);
      // The ticker finds its record pending and leaves the job as it is.
      expect(await within(notify.requeuePending(), 'The requeue')).toBe(1);
      expect(await waiting('notify')).toMatchObject({ waiting: 0, delayed: 1 });
    });

    it('AC-PLATFORM-7: a job that failed for good rests an hour; then its record, still pending, has a new one', async () => {
      const broken = defineJob({
        ...send,
        name: 'notify.email.broken',
        run: () => Promise.reject(new TypeError('The template is not there.')),
      });
      queues = createJobQueues({ connection, prefix, logger, alert });
      queues.service('notify', { db, kinds: [broken] });
      queues.startWorkers();
      const [pending, other] = (await newRecords(2)) as [string, string];
      const endedAt = await failForGood(broken, pending);
      await failForGood(broken, other);
      await within(queues.close(), 'The close of the queues');
      // Its record is done with: its job is no matter of the ticker's.
      await db.collection('email_jobs').deleteOne({ _id: ObjectId.createFromHexString(other) });

      const clock = createFakeClock(new Date(endedAt + FAILED_JOB_REST_MS - 1));
      queues = createJobQueues({ connection, prefix, logger, alert, clock });
      const notify = queues.service('notify', { db, kinds: [broken] });
      const counts = () => inQueue('notify', (queue) => queue.getJobCounts('waiting', 'failed'));
      const remove = vi.spyOn(Queue.prototype, 'remove');
      try {
        expect(await within(notify.requeuePending(), 'The requeue')).toBe(1);
        expect(await counts()).toEqual({ waiting: 0, failed: 2 });
        expect(remove).not.toHaveBeenCalled();

        clock.advance(1);
        expect(await within(notify.requeuePending(), 'The requeue')).toBe(1);
        expect(await counts()).toEqual({ waiting: 1, failed: 1 });
        expect(remove.mock.calls).toEqual([[jobIdOf(broken.name, pending)]]);
      } finally {
        remove.mockRestore();
      }
      const job = await inQueue('notify', (queue) => queue.getJob(jobIdOf(broken.name, pending)));
      expect(job).toMatchObject({ attemptsMade: 0, opts: { attempts: 5 } });
    });

    it('the alert of failed jobs is put right when jobs of the name are done again and no failed one is pending', async () => {
      const from = alert.raised.length;
      let broken = true;
      const kind = defineJob({
        ...send,
        name: 'notify.email.broken',
        run: (recordId, context) =>
          broken
            ? Promise.reject(new TypeError('The template is not there.'))
            : send.run(recordId, context),
      });
      const over = {
        kind: 'events.jobFailed',
        severity: 2,
        over: true,
        service: 'notify',
        message: 'The jobs notify.email.broken are done again.',
        details: { job: 'notify.email.broken' },
      };
      const told = () => alert.raised.slice(from);
      const clock = createFakeClock(new Date());
      const open = () => {
        queues = createJobQueues({ connection, prefix, logger, alert, clock });
        const notify = queues.service('notify', { db, kinds: [kind] });
        queues.startWorkers();
        return notify;
      };
      const tick = (jobs: { requeuePending(): Promise<number> }) =>
        within(jobs.requeuePending(), 'The requeue');
      let notify = open();
      const [failing, other, last] = (await newRecords(3)) as [string, string, string];
      const doneOf = async (id: string) => {
        await notify.enqueue(kind, id);
        await waitUntil(async () => {
          expect(await runsOf([id])).toEqual([1]);
          expect(await waiting('notify')).toEqual({ waiting: 0, active: 0, delayed: 0 });
        });
      };
      // Only the failing one is pending for the ticker until its own turn comes.
      const statusOf = (id: string, status: 'pending' | 'sent') =>
        db
          .collection<EmailJob>('email_jobs')
          .updateOne({ _id: ObjectId.createFromHexString(id) }, { $set: { status } });
      for (const id of [other, last]) await statusOf(id, 'sent');

      await failForGood(kind, failing);
      await waitUntil(() => {
        expect(told()).toHaveLength(1);
      });
      // Nothing is done since: not over. Another record's job is done: the failed one still waits.
      await tick(notify);
      broken = false;
      await statusOf(other, 'pending');
      await doneOf(other);
      await tick(notify);
      expect(told()).toHaveLength(1);

      // A new process knows of it from its failed job, and still waits for it.
      await within((queues as JobQueues).close(), 'The close of the queues');
      notify = open();
      await statusOf(last, 'pending');
      await doneOf(last);
      await tick(notify);
      expect(told()).toHaveLength(1);

      // Rested, it has a new job, which is done: at the next tick it is over, once.
      clock.advance(FAILED_JOB_REST_MS + 60_000);
      await tick(notify);
      await waitUntil(async () => {
        expect(await runsOf([failing])).toEqual([1]);
        expect(await waiting('notify')).toEqual({ waiting: 0, active: 0, delayed: 0 });
      });
      // The worker's own word that the job is done comes a moment after.
      await waitUntil(async () => {
        await tick(notify);
        expect(told().slice(1)).toEqual([over]);
      });
      await tick(notify);
      expect(told()).toHaveLength(2);
    });

    it('a job that fails after that opens the alert again: over once a job is done since, whatever else waits', async () => {
      const from = alert.raised.length;
      const failing = new Set<string>();
      const kind = defineJob({
        ...send,
        name: 'notify.email.broken',
        run: (recordId, context) =>
          failing.has(recordId)
            ? Promise.reject(new TypeError('The template is not there.'))
            : send.run(recordId, context),
      });
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [kind] });
      queues.startWorkers();
      const told = () =>
        alert.raised.slice(from).map(({ over }) => (over === true ? 'over' : 'failed'));
      const tick = () => within(notify.requeuePending(), 'The requeue');
      const oneDone = async () => {
        const [id] = (await newRecords(1)) as [string];
        await within(notify.enqueue(kind, id), 'The job on its queue');
        await waitUntil(async () => {
          expect(await runsOf([id])).toEqual([1]);
        });
      };
      // The worker's own word that a job is done comes a moment after its record says so.
      const overAt = (expected: string[]) =>
        waitUntil(async () => {
          await tick();
          expect(told()).toEqual(expected);
        });
      await oneDone();
      await overAt(['over']);

      // One fails for good, and its record is then done with, so the ticker never sees it.
      const [gone] = (await newRecords(1)) as [string];
      failing.add(gone);
      await failForGood(kind, gone);
      await waitUntil(() => {
        expect(told()).toEqual(['over', 'failed']);
      });
      await db.collection('email_jobs').deleteOne({ _id: ObjectId.createFromHexString(gone) });
      // The jobs done before it say nothing of it.
      await tick();
      expect(told()).toEqual(['over', 'failed']);

      // One is done since: over, though the job of another record, which never failed, still waits.
      const [later] = (await newRecords(1)) as [string];
      await inQueue('notify', (queue) =>
        queue.add(
          kind.name,
          { recordId: later },
          { jobId: jobIdOf(kind.name, later), delay: 60_000 },
        ),
      );
      await oneDone();
      await overAt(['over', 'failed', 'over']);
      await tick();
      expect(told()).toHaveLength(3);
    });

    it('a new process puts right once what an earlier one left open: a failed job whose record is done with', async () => {
      const from = alert.raised.length;
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      queues.startWorkers();
      // No job is done yet: nothing is known of the kind.
      await within(notify.requeuePending(), 'The requeue');
      expect(alert.raised).toHaveLength(from);
      for (const time of [1, 2]) {
        const [id] = (await newRecords(1)) as [string];
        await notify.enqueue(send, id);
        await waitUntil(async () => {
          expect(await runsOf([id]), String(time)).toEqual([1]);
          expect(await waiting('notify')).toEqual({ waiting: 0, active: 0, delayed: 0 });
        });
        await within(notify.requeuePending(), 'The requeue');
      }
      expect(alert.raised.slice(from).map(({ kind, over }) => [kind, over])).toEqual([
        ['events.jobFailed', true],
      ]);
    });

    it('AC-PLATFORM-7: a job whose process ended twice while it ran is told at once, and its record has a new one after the rest', async () => {
      const [id] = await newRecords(1);
      const recordId = id as string;
      const jobId = jobIdOf(send.name, recordId);
      // Two workers that take the job and never end it nor hold their lock: two processes that ended.
      let release = (): void => undefined;
      const never = new Promise<void>((resolve) => {
        release = resolve;
      });
      let taken = 0;
      const take = () => {
        taken += 1;
        return never;
      };
      const ended = [1, 2].map(
        () =>
          new Worker('notify', take, {
            connection,
            prefix,
            concurrency: 1,
            lockDuration: 50,
            stalledInterval: 50,
            skipLockRenewal: true,
          }),
      );
      for (const worker of ended) worker.on('error', () => undefined);
      const before = { lines: logger.lines.length, alerts: alert.raised.length };
      try {
        await inQueue('notify', async (queue) => {
          await queue.add(send.name, { recordId }, { jobId, attempts: 5 });
          await waitUntil(async () => {
            expect(taken).toBe(2);
            // Found without its lock a second time, it waits only for a worker to give it up.
            expect((await queue.getJob(jobId))?.deferredFailure).toBeTruthy();
          });
        });
        queues = createJobQueues({ connection, prefix, logger, alert });
        queues.service('notify', { db, kinds: [send] });
        queues.startWorkers();
        await waitUntil(() => {
          expect(alert.raised).toHaveLength(before.alerts + 1);
        });
      } finally {
        await within(
          Promise.all(ended.map((worker) => worker.close(true))),
          'The close of the workers',
        );
        release();
      }
      expect(alert.raised.at(-1)).toEqual({
        kind: 'events.jobFailed',
        severity: 2,
        service: 'notify',
        message: 'The job notify.email.send was given up: its process ended twice while it ran.',
        details: { job: 'notify.email.send', recordId, attempts: 1 },
      });
      expect(linesFrom(before.lines)).toEqual([
        ['error', 'A job was given up: its process ended twice while it ran.'],
      ]);
      expect(await runsOf([recordId])).toEqual([0]);

      await within(queues.close(), 'The close of the queues');
      const clock = shifted(FAILED_JOB_REST_MS);
      queues = createJobQueues({ connection, prefix, logger, alert, clock });
      const notify = queues.service('notify', { db, kinds: [send] });
      expect(await within(notify.requeuePending(), 'The requeue')).toBe(1);
      queues.startWorkers();
      await waitUntil(async () => {
        expect(await runsOf([recordId])).toEqual([1]);
      });
    });

    it('AC-PLATFORM-7: an error Valkey answers with goes up from enqueue and from the requeue', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const [id] = await newRecords(1);
      const before = logger.lines.length;
      const refused = new Error('OOM command not allowed when used memory > maxmemory.');
      const add = vi.spyOn(Queue.prototype, 'add').mockRejectedValue(refused);
      const addBulk = vi.spyOn(Queue.prototype, 'addBulk').mockRejectedValue(refused);
      try {
        await expect(notify.enqueue(send, id as string)).rejects.toBe(refused);
        await expect(notify.requeuePending()).rejects.toBe(refused);
      } finally {
        add.mockRestore();
        addBulk.mockRestore();
      }
      expect(logger.lines).toHaveLength(before);
    });

    it('SR-077: an error of a queue goes to the logger, once while Valkey is away', async () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      const notify = queues.service('notify', { db, kinds: [send] });
      const add = vi.spyOn(Queue.prototype, 'add');
      const [id] = await newRecords(1);
      await within(notify.enqueue(send, id as string), 'The job on its queue');
      const queue = add.mock.contexts[0] as Queue;
      add.mockRestore();
      const before = logger.lines.length;
      const thrown = new Error('read ECONNRESET');

      queue.emit('error', thrown);
      expect(logger.lines.slice(before)).toEqual([
        {
          level: 'warn',
          fields: { err: thrown, queue: 'notify' },
          message: 'A job queue had an error.',
        },
      ]);
      connection.emit('close');
      queue.emit('error', new Error('connect ECONNREFUSED'));
      expect(logger.lines).toHaveLength(before + 1);
      connection.emit('ready');
      queue.emit('error', thrown);
      expect(logger.lines).toHaveLength(before + 2);
    });

    it('SR-071: kinds are checked when a service is given: its own, once each; a service once', () => {
      queues = createJobQueues({ connection, prefix, logger, alert });
      expect(() => queues?.service('finance', { db, kinds: [send] })).toThrow(
        'The job notify.email.send is not of finance.',
      );
      queues.service('notify', { db, kinds: [send] });
      expect(() => queues?.service('notify', { db, kinds: [] })).toThrow(
        'The jobs of notify are given twice.',
      );
      expect(() => queues?.service('commerce', { db, kinds: [send] })).toThrow(RangeError);
    });
  },
);

describe.skipIf(!runs)('the producers while Valkey does not answer (docs/RULES.md RT-47)', () => {
  let proxy: ValkeyProxy;
  let connection: Redis;
  let queues: JobQueues;
  let look: Redis;
  let prefix: string;
  const logger = recordingLogger();
  // Two kinds, each with one pending record; the database is no part of these tests.
  const kindOf = (name: string): JobKind => ({
    name,
    queue: 'light',
    pending: () => Promise.resolve(['r1']),
    run: () => Promise.resolve(),
  });
  let first: JobKind;
  let second: JobKind;
  const jobs = () =>
    queues.service('notify', { db: Object.create(null) as Db, kinds: [first, second] });

  beforeEach(async () => {
    prefix = `bq-test-${randomUUID().slice(0, 8)}`;
    first = defineJob(kindOf('notify.email.send'));
    second = defineJob(kindOf('notify.push.send'));
    logger.lines.length = 0;
    look = new Redis(VALKEY_URL);
    proxy = await startValkeyProxy();
    connection = createQueueConnection(proxy.url(), `${prefix}-queues`);
    connection.on('error', () => undefined);
    queues = createJobQueues({ connection, prefix, logger, alert: () => undefined });
    // The queues are made while Valkey answers.
    expect(await within(queues.depths(), 'The depths of the queues')).toEqual({ heavy: 0 });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await within(queues.close(), 'The close of the queues');
    connection.disconnect();
    await proxy.stop();
    const keys = await look.keys(`${prefix}:*`);
    if (keys.length > 0) await look.del(...keys);
    look.disconnect();
  });

  const queued = async (kind: JobKind) =>
    (await look.exists(`${prefix}:notify:${jobIdOf(kind.name, 'r1')}`)) === 1;
  const closed = () =>
    waitUntil(() => {
      expect(['close', 'reconnecting', 'connecting']).toContain(connection.status);
    });

  it('AC-PLATFORM-7: Valkey is away: enqueue warns and returns, a requeue ends, the depths are refused; back again, the ticker queues the work', async () => {
    const notify = jobs();
    await proxy.cut();
    await closed();

    await within(notify.enqueue(first, 'r1'), 'The enqueue');
    expect(logger.lines.at(-1)).toMatchObject({
      level: 'warn',
      fields: { job: 'notify.email.send', recordId: 'r1', err: { message: 'Valkey is away.' } },
      message: 'A job was not queued; the ticker will queue it.',
    });
    expect(await within(notify.requeuePending(), 'The requeue')).toBe(0);
    expect(logger.lines.at(-1)).toMatchObject({
      level: 'warn',
      fields: { job: 'notify.email.send', err: { message: 'Valkey is away.' } },
      message: 'The pending jobs wait for Valkey.',
    });
    await expect(within(queues.depths(), 'The depths of the queues')).rejects.toThrow(
      'Valkey is away.',
    );
    expect(await queued(first)).toBe(false);

    await proxy.restore();
    await waitUntil(async () => {
      expect(await notify.requeuePending()).toBe(2);
    });
    expect([await queued(first), await queued(second)]).toEqual([true, true]);
  });

  it('RT-47: Valkey is silent: a call is given up after 2 seconds and the next at once, and the connection is made again after 15', async () => {
    const notify = jobs();
    proxy.silence();
    // The limits are waits of timers only, so the test moves them. What a call gave is looked at and
    // not waited for: with the timers still, no other limit would end it.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const watched = (call: Promise<unknown>) => {
      const seen: { given: unknown } = { given: 'waits' };
      const give = (value: unknown): void => {
        seen.given = value;
      };
      call.then(give, give);
      return seen;
    };
    const enqueued = watched(notify.enqueue(first, 'r1'));
    await vi.advanceTimersByTimeAsync(QUEUE_ANSWER_MS - 1);
    expect(enqueued.given).toBe('waits');
    await vi.advanceTimersByTimeAsync(1);
    expect(enqueued.given).toBeUndefined();
    expect(logger.lines.map((line) => line.fields['err'])).toMatchObject([
      { message: 'Valkey did not answer in 2000 ms.' },
    ]);
    // Known to be away: neither of these waits.
    const requeued = watched(notify.requeuePending());
    const depths = watched(queues.depths());
    await vi.advanceTimersByTimeAsync(0);
    expect(requeued.given).toBe(0);
    expect(depths.given).toEqual(new ValkeyAway('Valkey is away.'));

    // No byte in 15 seconds: the connection is closed and made again (`waitUntil` moves the timers on),
    // and what was asked before is done after all.
    await vi.advanceTimersByTimeAsync(QUEUE_SOCKET_MS - QUEUE_ANSWER_MS - 1);
    expect(connection.status).toBe('ready');
    await vi.advanceTimersByTimeAsync(1);
    await closed();
    await waitUntil(async () => {
      expect(await queued(first)).toBe(true);
    });
    await waitUntil(async () => {
      expect(await notify.requeuePending()).toBe(2);
    });
    expect(await queued(second)).toBe(true);
  });
});
