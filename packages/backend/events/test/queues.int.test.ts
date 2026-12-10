import { randomUUID } from 'node:crypto';

import { defineCollection, defineCollections, releaseSchema } from '@beautinique/backend-mongo';
import { SERVICES } from '@beautinique/shared-contracts';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createJobQueues,
  createQueueConnection,
  defineJob,
  HEAVY_CONCURRENCY,
  HEAVY_QUEUE,
  jobIdOf,
  LIGHT_CONCURRENCY,
  type JobKind,
  type JobQueues,
} from '../src/queues.ts';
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
      await waitUntil(async () => {
        expect(await runsOf([id as string])).toEqual([1]);
      });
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
