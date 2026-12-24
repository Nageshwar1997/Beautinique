import { randomUUID } from 'node:crypto';

import {
  createJobQueues,
  createOutbox,
  createQueueConnection,
  jobIdOf,
  OUTBOX_COLLECTION,
  type DeliveryRequest,
  type JobQueues,
  type OutboxRecord,
} from '@beautinique/backend-events';
import { createMongoClient, withTransaction } from '@beautinique/backend-mongo';
import { AppError, createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock } from '@beautinique/shared-clock';
import { waitlistOpenedEvent } from '@beautinique/shared-contracts';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Document, MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { object, string } from 'zod';

import { notifyCollections } from '../src/collections.ts';
import {
  createDayCaps,
  DEFAULT_CAPS,
  emailCapSettings,
  type EmailCaps,
} from '../src/email/caps.ts';
import { EMAIL_JOBS, type EmailRecord } from '../src/email/records.ts';
import { INBOX, type InboxItem } from '../src/inbox/records.ts';
import {
  SEND_EMAIL_JOB,
  type QueuedTemplate,
  type RecipientResolver,
} from '../src/email/queued.ts';
import { EmailNotSent, type EmailTransport } from '../src/email/transport.ts';
import { notifyFacade } from '../src/facade.ts';
import type { PushTransport } from '../src/push/transport.ts';
import { createNotifyService, type NotifyService } from '../src/service.ts';
import { html } from '../src/templates/html.ts';
import { defineTemplate, layout } from '../src/templates/template.ts';
import {
  holdTtls,
  integrationRuns,
  MONGO_PORT,
  MONGO_URI,
  VALKEY_PORT,
  VALKEY_URL,
} from './utils/containers.ts';
import { codeEmailOf, fakePush, fakeTransport, memoryLogger } from './utils/fakes.ts';

const runs = await integrationRuns('service.int.test.ts', [MONGO_PORT, VALKEY_PORT]);

// A queued email's template for the tests: values with no personal data.
const noteTemplate = defineTemplate<{ orderNumber: string }>({
  name: 'note',
  version: 1,
  render: ({ orderNumber }) => ({
    subject: `Order ${orderNumber} for Beautinique`,
    text: `Order ${orderNumber}`,
    html: layout('customer', html`<p>Order ${orderNumber}</p>`),
  }),
});
const TEMPLATES: ReadonlyMap<string, QueuedTemplate> = new Map([
  [noteTemplate.id, { template: noteTemplate as never, params: object({ orderNumber: string() }) }],
]);

// An account id as identity gives it, for the calls whose schema checks one.
const ACCOUNT_ID = 'a'.repeat(24);
const ADDRESSES: Readonly<Record<string, string>> = {
  a1: 'meera.iyer@example.com',
  [ACCOUNT_ID]: 'ravi.kumar@example.com',
};
const recipients: RecipientResolver = {
  // 'down' stands for identity not answering.
  emailOf: ({ accountId }) =>
    accountId === 'down'
      ? Promise.reject(new Error('identity does not answer'))
      : Promise.resolve(ADDRESSES[accountId]),
  liveSessions: (sessionIds) => Promise.resolve(sessionIds),
};

describe.skipIf(!runs)('the notify service on the real MongoDB and Valkey (TASK 07, D-482)', () => {
  const clock = createFakeClock(new Date('2026-12-02T06:00:00.000Z'));
  const prefix = `bq-test-notify-${randomUUID().slice(0, 8)}`;
  const dbNames: string[] = [];
  const opened: { service: NotifyService; jobs: JobQueues }[] = [];
  let admin: MongoClient;
  let connection: Redis;

  const open = async (
    options: {
      transport?: EmailTransport;
      pushName?: PushTransport['name'];
      caps?: EmailCaps;
      /** False: the service is made and not yet started, as while the modules start in order. */
      started?: false;
    } = {},
  ) => {
    const dbName = `bq_test_notify_${randomUUID().slice(0, 8)}`;
    dbNames.push(dbName);
    const fake = fakeTransport();
    const push = fakePush(options.pushName);
    const logger = memoryLogger();
    const jobs = createJobQueues({ connection, prefix, logger, alert: () => undefined });
    const delivered: DeliveryRequest[] = [];
    const service = createNotifyService({
      client: createMongoClient({ uri: MONGO_URI, appName: 'bq-test-notify', maxPoolSize: 5 }),
      releaseClient: createMongoClient({
        uri: MONGO_URI,
        appName: 'bq-test-notify-release',
        maxPoolSize: 1,
      }),
      dbName,
      transport: options.transport ?? fake.transport,
      push: push.transport,
      alertEmail: 'owner.alerts@example.com',
      actorOf: () => undefined,
      clock,
      logger,
      jobs,
      alert: () => undefined,
      recipients,
      templates: TEMPLATES,
      ...(options.caps === undefined ? {} : { caps: () => options.caps as EmailCaps }),
      delivery: {
        subscribers: new Set(['audit']),
        deliver: (request) => {
          delivered.push(request);
          return Promise.resolve('delivered');
        },
      },
      instance: `test-${randomUUID().slice(0, 8)}`,
      tickMs: 3_600_000,
      bootDelayMs: 3_600_000,
    });
    if (options.started !== false) await service.start();
    // The fake clock's records pass their TTL by the wall clock: only this file takes them (the start
    // released the schema).
    await holdTtls(admin.db(dbName));
    opened.push({ service, jobs });
    const db = admin.db(dbName);
    const binding = service.facades[0];
    const facade = createFacadeClient(
      notifyFacade,
      inProcessTransport(binding?.facade ?? notifyFacade, binding?.implementation as never),
    );
    const call = { actor: undefined, requestId: 'req-1' };
    const sendCode = (change: Parameters<typeof codeEmailOf>[0] = {}) => {
      const email = codeEmailOf(change);
      return facade.sendCode({ ...email, requestedAt: email.requestedAt.toISOString() }, call);
    };
    const records = () => db.collection<EmailRecord>(EMAIL_JOBS).find().toArray();
    const counts = () => createDayCaps(db, { keepDays: 30 }).countOf('2026-12-02');
    const alerts = () => db.collection<InboxItem>(INBOX).find().toArray();
    return {
      service,
      fake,
      push,
      logger,
      db,
      sendCode,
      records,
      counts,
      alerts,
      dbName,
      delivered,
    };
  };

  const queueNote = (
    service: NotifyService,
    line: 'other' | 'money' | 'recall' = 'other',
    accountId = 'a1',
  ) =>
    service.queueEmail({
      line,
      template: 'note@1',
      app: 'customer',
      recipient: { kind: 'account', accountId },
      params: { orderNumber: 'BQ-1001' },
    });

  beforeAll(() => {
    admin = createMongoClient({ uri: MONGO_URI, appName: 'bq-test-notify-admin', maxPoolSize: 3 });
    connection = createQueueConnection(VALKEY_URL, prefix);
  });

  afterAll(async () => {
    for (const { service, jobs } of opened) {
      await jobs.close();
      await service.stop();
    }
    for (const name of dbNames) await admin.db(name).dropDatabase();
    const keys = await connection.keys(`${prefix}:*`);
    if (keys.length > 0) await connection.del(...keys);
    await connection.quit();
    await admin.close();
  });

  test('the release step makes the collections, their validators and TTLs; it is ready, and Brevo and web push are no fakes', async () => {
    const { service, db } = await open();
    const names = (await db.listCollections().toArray()).map((collection) => collection.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'email_jobs',
        'email_day_counts',
        'inbox',
        'inbox_reads',
        'push_subscriptions',
        'settings',
        'outbox',
        'processed_events',
        'dead_letters',
        'timers',
        'leases',
        'migrations',
      ]),
    );
    const indexes = (await db.collection(EMAIL_JOBS).listIndexes().toArray()) as Document[];
    expect(indexes.map((index): unknown => index['name'])).toEqual(
      expect.arrayContaining([
        'status_rank_createdAt_sendDay',
        'recipientAccountId',
        'expireAt_ttl',
      ]),
    );
    expect(
      (await db.collection('migrations').findOne({ _id: 'schema' as never }))?.['fingerprint'],
    ).toBe(notifyCollections.fingerprint);
    expect(service.readiness.map((part) => part.name)).toEqual([
      'mongo:notify',
      'dispatcher:notify',
      'ticker:notify',
    ]);
    expect(await Promise.all(service.readiness.map((part) => part.check()))).toEqual([
      true,
      true,
      true,
    ]);
    expect(service.fakes).toEqual([]);
  });

  test('SR-102: with the local inbox and the fake push the module names its fakes', async () => {
    const { service } = await open({
      transport: { name: 'inbox', send: () => Promise.reject(new Error('unused')) },
      pushName: 'fake',
    });
    expect(service.fakes).toEqual(['email:inbox', 'push:fake']);
  });

  test('AC-NOTIFY-4: a code goes at once, and the code and the address are nowhere in the database', async () => {
    const { fake, sendCode, db, counts, logger } = await open();
    await expect(sendCode()).resolves.toBeNull();

    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]?.to).toBe('asha.verma@example.com');
    expect(fake.sent[0]?.text).toContain('482913');
    expect(fake.sent[0]?.fromName).toBe('Beautinique Seller');
    expect(fake.sent[0]?.tags).toEqual(['code@1']);

    const everything: Document[] = [];
    for (const { name } of await db.listCollections().toArray()) {
      everything.push(...(await db.collection(name).find().toArray()));
    }
    const stored = JSON.stringify(everything);
    expect(stored).not.toContain('482913');
    expect(stored).not.toContain('asha.verma');
    expect(JSON.stringify([logger.errors, logger.warns, logger.infos])).not.toContain('482913');

    const [record] = await db.collection<EmailRecord>(EMAIL_JOBS).find().toArray();
    expect(record).toMatchObject({
      kind: 'direct',
      line: 'otp',
      template: 'code@1',
      status: 'sent',
      purpose: 'signIn',
    });
    expect(record?.providerMessageId).toBe('<fake-1@example.test>');
    expect(await counts()).toMatchObject({ total: 1, otp: 1, nonOtp: 0 });
  });

  test('D-482: a 429 gives identity a 503 at once and its place back; a 5xx a 503 and its place kept', async () => {
    const { fake, sendCode, counts, records } = await open();
    fake.failNext(429);
    const limited = await sendCode().catch((error: unknown) => error);
    expect(limited).toBeInstanceOf(AppError);
    expect((limited as AppError).code).toBe('SERVICE_UNAVAILABLE');
    expect(await counts()).toMatchObject({ total: 0, otp: 0 });

    fake.failNext(502);
    await expect(sendCode()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(await counts()).toMatchObject({ total: 1, otp: 1 });

    fake.failNext(400);
    await expect(sendCode()).rejects.toMatchObject({ code: 'INTERNAL' });
    expect(fake.sent).toHaveLength(0);
    expect((await records()).map((record) => [record.status, record.failure])).toEqual([
      ['failed', 'rateLimited'],
      ['failed', 'unavailable'],
      ['failed', 'refused'],
    ]);
  });

  test('AC-NOTIFY-3: with the "other" line full a code still goes, and the full line waits for the next IST day', async () => {
    const caps = { ...DEFAULT_CAPS, otherMax: 2 };
    const { service, fake, sendCode, records, counts } = await open({ caps });
    const ids = [await queueNote(service), await queueNote(service), await queueNote(service)];
    for (const id of ids) await service.runEmailJob(id);
    await sendCode();

    expect(fake.sent.map((email) => email.tags[0])).toEqual(['note@1', 'note@1', 'code@1']);
    expect(fake.sent[0]?.to).toBe('meera.iyer@example.com');
    const third = (await records()).find((record) => record._id.toHexString() === ids[2]);
    expect(third).toMatchObject({ status: 'pending', sendDay: '2026-12-03' });
    expect(await counts()).toMatchObject({ total: 3, other: 2, otp: 1, nonOtp: 2 });

    // The same day it does not go again; the next IST day it does.
    await service.runEmailJob(ids[2] ?? '');
    expect(fake.sent).toHaveLength(3);
    clock.set(new Date('2026-12-02T18:30:00.000Z'));
    try {
      await service.runEmailJob(ids[2] ?? '');
      expect(fake.sent).toHaveLength(4);
    } finally {
      clock.set(new Date('2026-12-02T06:00:00.000Z'));
    }
  });

  test('AC-NOTIFY-3: emails taken at once never pass the cap', async () => {
    const { db } = await open();
    const caps = createDayCaps(db, { keepDays: 30 });
    const limits = { ...DEFAULT_CAPS, otherMax: 20 };
    const taken = await Promise.all(
      Array.from({ length: 60 }, () => caps.reserve('other', clock.now(), limits)),
    );
    expect(taken.filter((place) => place.reserved)).toHaveLength(20);
    expect(await caps.countOf('2026-12-02')).toMatchObject({ total: 20, other: 20, nonOtp: 20 });
  });

  test('D-142 rule 6, D-483: the email that takes the day past 80% raises one alert in the ops box', async () => {
    const { sendCode, alerts } = await open({
      caps: { ...DEFAULT_CAPS, dayTotal: 10, otpReserved: 2 },
    });
    for (let index = 0; index < 10; index += 1) await sendCode();
    await expect(sendCode()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    await expect.poll(async () => (await alerts()).length).toBe(1);
    expect((await alerts())[0]).toMatchObject({
      box: 'ops',
      alert: {
        kind: 'notify.emailCap.warning',
        fingerprint: 'notify.emailCap.warning|notify|2026-12-02',
        count: 1,
      },
    });
  });

  test("raiseAlert in the call, and a grave alert's email to the owner's address with no detail (SR-078)", async () => {
    const { service, fake, records, alerts } = await open();
    const binding = service.facades[0];
    const facade = createFacadeClient(
      notifyFacade,
      inProcessTransport(binding?.facade ?? notifyFacade, binding?.implementation as never),
    );
    const call = { actor: undefined, requestId: 'req-2' };
    await expect(
      facade.raiseAlert(
        { kind: 'notify.alertPush.lost', service: 'notify', key: 'ops', details: { devices: 0 } },
        call,
      ),
    ).resolves.toBeNull();
    expect((await alerts())[0]).toMatchObject({ box: 'security', alert: { severity: 1 } });
    const [email] = await records();
    expect(email).toMatchObject({
      kind: 'queued',
      line: 'alert',
      template: 'alert@1',
      app: 'master',
      recipient: { alerts: true },
    });
    await service.runEmailJob(email?._id.toHexString() ?? '');
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]?.to).toBe('owner.alerts@example.com');
    expect(fake.sent[0]?.subject).toBe('Severity 1 alert in Beautinique Master');
    expect(fake.sent[0]?.text).not.toContain('devices');

    await expect(
      facade.resolveAlert({ kind: 'notify.alertPush.lost', service: 'notify', key: 'ops' }, call),
    ).resolves.toBeNull();
    expect((await alerts())[0]?.alert?.resolvedAt).toBeInstanceOf(Date);
    await expect(
      facade.raiseAlert({ kind: 'notify.anything', service: 'notify' } as never, call),
    ).rejects.toThrow(/kind/);
  });

  test('D-489 rule 6: a security email goes by the queue on the other line, to the account’s address', async () => {
    const { service, fake, records } = await open();
    const binding = service.facades[0];
    const facade = createFacadeClient(
      notifyFacade,
      inProcessTransport(binding?.facade ?? notifyFacade, binding?.implementation as never),
    );
    const at = '2026-12-02T05:30:00.000Z';
    await expect(
      facade.sendSecurity(
        {
          accountId: ACCOUNT_ID,
          app: 'master',
          kind: 'sessionReused',
          at,
          browser: 'Chrome on Windows',
        },
        { actor: undefined, requestId: 'req-3' },
      ),
    ).resolves.toBeNull();
    const [email] = await records();
    expect(email).toMatchObject({
      kind: 'queued',
      line: 'other',
      template: 'security@1',
      app: 'master',
      recipient: { accountId: ACCOUNT_ID },
      params: { kind: 'sessionReused', app: 'master', at, browser: 'Chrome on Windows' },
    });
    expect(JSON.stringify(email)).not.toContain('ravi.kumar');
    await service.runEmailJob(email?._id.toHexString() ?? '');
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]?.to).toBe('ravi.kumar@example.com');
    expect(fake.sent[0]?.subject).toBe('We signed you out to keep your account safe');
    expect(fake.sent[0]?.text).toContain('Beautinique Master');
  });

  test('AC-NOTIFY-8: a 429 on a queued email is tried again only by the queue, and fails for good after the last try', async () => {
    const { service, fake, records, counts } = await open();
    const id = await queueNote(service);
    fake.failNext(429, 429, 429, 429, 429);
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expect(service.runEmailJob(id)).rejects.toBeInstanceOf(EmailNotSent);
    }
    expect((await records())[0]).toMatchObject({
      status: 'failed',
      failure: 'rateLimited',
      tries: 4,
    });
    expect(await counts()).toMatchObject({ total: 0, other: 0 });
    await service.runEmailJob(id);
    expect(fake.sent).toHaveLength(0);
  });

  test('AC-NOTIFY-8: the job id is the record id, so one email is one job and one record', async () => {
    const { service, records } = await open();
    // The tests share one queue with no workers: it is emptied first.
    const queue = new Queue('notify', { connection, prefix });
    try {
      await queue.obliterate({ force: true });
      const id = await queueNote(service);
      await queue.add(SEND_EMAIL_JOB, { recordId: id }, { jobId: jobIdOf(SEND_EMAIL_JOB, id) });
      await service.tick();
      const job = await queue.getJob(jobIdOf(SEND_EMAIL_JOB, id));
      expect(job?.data).toEqual({ recordId: id });
      expect(await queue.count()).toBe(1);
    } finally {
      await queue.obliterate({ force: true });
      await queue.close();
    }
    expect(await records()).toHaveLength(1);
  });

  test('an email asked for before the service has started has its record, and the ticker lets it out', async () => {
    const { service, records } = await open({ started: false });
    const id = await queueNote(service);
    expect((await records()).map((record) => [record._id.toHexString(), record.status])).toEqual([
      [id, 'pending'],
    ]);
    await service.start();
    const queue = new Queue('notify', { connection, prefix });
    try {
      await queue.obliterate({ force: true });
      await service.tick();
      expect((await queue.getJob(jobIdOf(SEND_EMAIL_JOB, id)))?.data).toEqual({ recordId: id });
    } finally {
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  test('an account that is gone fails its email and gives its place back', async () => {
    const { service, fake, records, counts } = await open();
    const id = await queueNote(service, 'money', 'nobody');
    await service.runEmailJob(id);
    expect(fake.sent).toHaveLength(0);
    expect((await records())[0]).toMatchObject({ status: 'failed', failure: 'gone' });
    expect(await counts()).toMatchObject({ total: 0, money: 0 });
  });

  test('an address that cannot be looked up gives its place back before the queue tries again (TASK 07 §3 rule 7)', async () => {
    const { service, fake, records, counts } = await open();
    const id = await queueNote(service, 'money', 'down');
    await expect(service.runEmailJob(id)).rejects.toThrow('identity does not answer');
    expect(fake.sent).toHaveLength(0);
    expect((await records())[0]).toMatchObject({ status: 'pending' });
    expect(await counts()).toMatchObject({ total: 0, money: 0 });
  });

  test("the ticker's tick puts the pending emails back on the queue in line order", async () => {
    const { service } = await open();
    const other = await queueNote(service, 'other');
    const recall = await queueNote(service, 'recall');
    const money = await queueNote(service, 'money');
    const queue = new Queue('notify', { connection, prefix });
    try {
      await queue.obliterate({ force: true });
      await service.tick();
      // Oldest first: the order the ticker put them on.
      const waiting = await queue.getJobs(['waiting'], 0, -1, true);
      expect(waiting.map((job) => (job.data as { recordId: string }).recordId)).toEqual([
        recall,
        money,
        other,
      ]);
    } finally {
      await queue.obliterate({ force: true });
      await queue.close();
    }
  });

  test('D-522: Master’s change of the day’s emails reaches the caps at once, with its audit event for audit', async () => {
    const { service, sendCode, db } = await open();
    const change = {
      actor: {
        accountId: 'a'.repeat(24),
        personId: 'b'.repeat(24),
        app: 'master' as const,
        sessionId: 'c'.repeat(24),
        deviceId: 'd'.repeat(24),
        authenticator: true,
        stepUpUntil: clock.now().getTime() + 60 * 60_000,
        grants: [
          {
            role: 'master',
            permission: 'notify.settings.change',
            scope: { type: 'global' as const },
          },
        ],
      },
      requestId: 'r-caps',
      ip: '203.0.113.7',
      browser: null,
      reason: 'A small day for this test.',
    };
    await service.settings.set(emailCapSettings.dayTotal.key, 3, change);
    await service.settings.set(emailCapSettings.otpReserved.key, 1, change);
    for (let index = 0; index < 3; index += 1) await sendCode();
    await expect(sendCode()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    const events = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .find({ type: 'notify.audit.recorded' })
      .sort({ _id: 1 })
      .toArray();
    expect(events.map((event) => event.deliveries.map((delivery) => delivery.subscriber))).toEqual([
      ['audit'],
      ['audit'],
    ]);
    const actions = events.map(
      (event) => (JSON.parse(event.payload) as { data: { action: string; target: unknown } }).data,
    );
    expect(actions).toEqual([
      expect.objectContaining({
        action: 'notify.setting.changed',
        target: { type: 'setting', id: 'notify.email.dayTotal' },
      }),
      expect.objectContaining({
        action: 'notify.setting.changed',
        target: { type: 'setting', id: 'notify.email.otpReserved' },
      }),
    ]);
  });

  test("D-541: logistics' event is news in the inbox once, and by day its email goes to the account's address", async () => {
    const { service, db, fake, records } = await open();
    const outbox = createOutbox({
      service: 'logistics',
      subscriptions: { 'logistics.waitlist.opened': ['notify'] },
      clock,
    });
    await withTransaction(
      admin,
      (session) =>
        outbox.append(db, session, waitlistOpenedEvent, {
          aggregate: { type: 'waitlist', id: 'w-1', version: 1 },
          actor: { type: 'system', id: 'logistics' },
          correlationId: 'timer-1',
          causationId: 'timer-1',
          data: { accountId: ACCOUNT_ID, pincode: '411001', stateCode: 27 },
        }),
      { clock },
    );
    const event = await db.collection<OutboxRecord>(OUTBOX_COLLECTION).findOne({
      type: 'logistics.waitlist.opened',
    });
    const request = {
      subscriber: 'notify',
      payload: event?.payload ?? '',
      attempt: 1,
      maxAttempts: 5,
    };
    const inbox = service.inboxes?.[0];
    expect(inbox?.subscriber).toBe('notify');
    // At-least-once: the same event again adds nothing.
    expect(await inbox?.receive(request)).toBe('delivered');
    expect(await inbox?.receive({ ...request, attempt: 2 })).toBe('delivered');
    const items = await db.collection<InboxItem>(INBOX).find({ box: 'account' }).toArray();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      template: 'areaOpened@1',
      params: { pincode: '411001' },
      notice: { due: true },
    });

    // No browser has push: the email goes, once, though the job comes twice.
    const id = items[0]?._id.toHexString() ?? '';
    await service.runNotice(id);
    await service.runNotice(id);
    expect((await records()).map((record) => record._id.toHexString())).toEqual([id]);
    await service.runEmailJob(id);
    await service.runEmailJob(id);
    expect((await records())[0]?.status).toBe('sent');
    expect(fake.sent.map((email) => [email.to, email.subject])).toEqual([
      ['ravi.kumar@example.com', 'We now deliver to 411001'],
    ]);
  });

  test('D-541 rule 3: an email of the day only waits for the morning, and one asked twice is one', async () => {
    const { service, fake, records } = await open();
    const night = new Date('2026-12-02T17:00:00.000Z');
    const start = clock.now();
    clock.set(night);
    try {
      const email = {
        id: 'b'.repeat(24),
        line: 'other',
        template: 'note@1',
        app: 'customer',
        recipient: { kind: 'account', accountId: 'a1' },
        params: { orderNumber: 'BQ-1001' },
        dayOnly: true,
      } as const;
      expect(await service.queueEmail(email)).toBe(email.id);
      expect(await service.queueEmail(email)).toBe(email.id);
      await service.runEmailJob(email.id);
      expect(fake.sent).toEqual([]);
      expect((await records()).map((record) => record.status)).toEqual(['pending']);

      clock.set(new Date('2026-12-03T03:30:00.000Z'));
      await service.runEmailJob(email.id);
      expect(fake.sent).toHaveLength(1);
    } finally {
      clock.set(start);
    }
  });

  test('AC-LOGS-4, D-494: the probe gives the longest wait for a pooled connection, in whole ms', async () => {
    const { service } = await open();
    await queueNote(service);
    const measures = await service.probe?.();
    expect(Object.keys(measures ?? {})).toEqual([
      'outboxAgeSeconds',
      'deadLetters',
      'dbPoolWaitMs',
    ]);
    expect(measures?.dbPoolWaitMs).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(measures?.dbPoolWaitMs)).toBe(true);
  });
});
