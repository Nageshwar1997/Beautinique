import { Redis } from 'ioredis';
import type { Db } from 'mongodb';
import { describe, expect, it } from 'vitest';

import {
  createJobQueues,
  createQueueConnection,
  defineJob,
  jobIdOf,
  type JobKind,
} from '../src/queues.ts';
import { recordingLogger } from './utils/fixtures.ts';

const kind = (overrides: Partial<JobKind> = {}): JobKind => ({
  name: 'notify.email.send',
  queue: 'light',
  pending: () => Promise.resolve([]),
  run: () => Promise.resolve(),
  ...overrides,
});

describe('the kinds of job (docs/ARCHITECTURE.md §4 rules 2 and 3)', () => {
  it('AC-PLATFORM-7: a kind is <service>.<thing>.<work> of a service of the list, on the light or the heavy queue', () => {
    expect(defineJob(kind()).name).toBe('notify.email.send');
    expect(defineJob(kind({ name: 'finance.export.build', queue: 'heavy' })).queue).toBe('heavy');
    expect(() => defineJob(kind({ name: 'email.send' }))).toThrow(
      'The job email.send is not <service>.<thing>.<work>, like notify.email.send.',
    );
    expect(() => defineJob(kind({ name: 'shop.email.send' }))).toThrow(RangeError);
    expect(() => defineJob(kind({ queue: 'fast' as 'light' }))).toThrow(
      'The queue of notify.email.send is light or heavy.',
    );
  });

  it('AC-PLATFORM-7: the whole name is <service>.<thing>.<work>, not a part of it', () => {
    for (const name of ['1notify.email.send', 'notify.email.send!']) {
      expect(() => defineJob(kind({ name })), name).toThrow(
        `The job ${name} is not <service>.<thing>.<work>, like notify.email.send.`,
      );
    }
  });

  it('SR-071: a service takes only right kinds of its own, each once, before it touches Valkey', () => {
    // No connection is made: service() only checks and keeps the kinds.
    const queues = createJobQueues({
      connection: new Redis({ lazyConnect: true }),
      prefix: 'bq-test',
      logger: recordingLogger(),
      alert: () => undefined,
    });
    const db = Object.create(null) as Db;

    expect(() => queues.service('notify', { db, kinds: [kind({ name: 'notify.email' })] })).toThrow(
      'The job notify.email is not <service>.<thing>.<work>, like notify.email.send.',
    );
    expect(() => queues.service('notify', { db, kinds: [kind(), kind()] })).toThrow(
      'The job notify.email.send is given twice.',
    );
  });

  it("AC-PLATFORM-7: closed, the queues leave the caller's connection as they found it", async () => {
    const connection = new Redis({ lazyConnect: true });
    const listeners = () => [connection.listenerCount('close'), connection.listenerCount('ready')];
    const before = listeners();
    const queues = createJobQueues({
      connection,
      prefix: 'bq-test',
      logger: recordingLogger(),
      alert: () => undefined,
    });
    expect(listeners()).toEqual(before.map((count) => count + 1));
    await queues.close();
    expect(listeners()).toEqual(before);
  });

  it("AC-PLATFORM-7: the queues' connection waits for Valkey, is made again after 15 s of silence, and never ends a worker's wait for a job", () => {
    const connection = createQueueConnection('redis://127.0.0.1:1', 'bq-test-options');
    connection.on('error', () => undefined);
    connection.disconnect();
    expect(connection.options).toMatchObject({
      connectionName: 'bq-test-options',
      maxRetriesPerRequest: null,
      socketTimeout: 15_000,
    });
    // The workers' connections copy these options; a worker waits up to 10 s for a job by design.
    expect(connection.options.commandTimeout).toBeUndefined();
  });

  it('AC-PLATFORM-7: the job id is the kind and the record id, so one record is one job', () => {
    expect(jobIdOf('notify.email.send', '6747a1b2c3d4e5f601234567')).toBe(
      'notify.email.send.6747a1b2c3d4e5f601234567',
    );
    expect(jobIdOf('notify.email.send', '123')).toBe('notify.email.send.123');
    for (const bad of ['', 'a:b', 'a b', 'x'.repeat(129)]) {
      expect(() => jobIdOf('notify.email.send', bad)).toThrow(
        'The record id of a notify.email.send job is 1 to 128 letters, digits, _ and -.',
      );
    }
  });
});
