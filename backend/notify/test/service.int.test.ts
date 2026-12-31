import { randomUUID } from 'node:crypto';

import { openSealed } from '@beautinique/backend-crypto/break-glass';
import { SEALED_RECORDS_COLLECTION } from '@beautinique/backend-crypto/mongo';
import {
  createJobQueues,
  createOutbox,
  createQueueConnection,
  jobIdOf,
  OUTBOX_COLLECTION,
  type DeliveryRequest,
  type JobQueues,
  type OpsAlert,
  type OutboxRecord,
} from '@beautinique/backend-events';
import { createMongoClient, withTransaction } from '@beautinique/backend-mongo';
import { AppError, createFacadeClient, inProcessTransport } from '@beautinique/backend-server-kit';
import { createFakeClock, istDay } from '@beautinique/shared-clock';
import {
  accountErasedEvent,
  legalHoldEnd,
  sellerAppealKeptEvent,
  sellerStatusChangedEvent,
  staffShortChangedEvent,
  storeStateAnsweredEvent,
  storeRoleEndingEvent,
  storeStateOpenedEvent,
  waitlistOpenedEvent,
} from '@beautinique/shared-contracts';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { ObjectId, type Db, type Document, type MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { object, string } from 'zod';

import { createAlerts } from '../src/alerts/alerts.ts';
import { notifyCollections } from '../src/collections.ts';
import {
  createDayCaps,
  DEFAULT_CAPS,
  emailCapSettings,
  type EmailCaps,
} from '../src/email/caps.ts';
import { EMAIL_JOBS, type EmailRecord } from '../src/email/records.ts';
import { INBOX, INBOX_READS, type InboxItem } from '../src/inbox/records.ts';
import {
  SEND_EMAIL_JOB,
  type QueuedTemplate,
  type RecipientResolver,
} from '../src/email/queued.ts';
import { EmailNotSent, type EmailTransport } from '../src/email/transport.ts';
import { notifyFacade } from '../src/facade.ts';
import { createAlertDevices, PUSH_SUBSCRIPTIONS } from '../src/push/subscriptions.ts';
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
import {
  codeEmailOf,
  fakePush,
  fakeTransport,
  memoryLogger,
  TEST_HOLD_KEY,
  TEST_OPENING_KEY,
} from './utils/fakes.ts';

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
  [
    noteTemplate.id,
    {
      template: noteTemplate as never,
      params: object({ orderNumber: string() }),
      maxAgeDays: 7,
    },
  ],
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
  // Pune has a Super Admin, and no other place has anyone.
  areaStaff: (places) =>
    Promise.resolve(
      places.map(({ districtCode }) => ({
        admins: [],
        superAdmins: districtCode === 490 ? [ACCOUNT_ID] : [],
        stateAdmins: [],
      })),
    ),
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
      /** Its own queues, for a test that starts their workers; the others share one with none. */
      prefix?: string;
    } = {},
  ) => {
    const dbName = `bq_test_notify_${randomUUID().slice(0, 8)}`;
    dbNames.push(dbName);
    const fake = fakeTransport();
    const push = fakePush(options.pushName);
    const logger = memoryLogger();
    const opsAlerts: OpsAlert[] = [];
    const jobs = createJobQueues({
      connection,
      prefix: options.prefix ?? prefix,
      logger,
      alert: (alert) => {
        opsAlerts.push(alert);
      },
    });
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
      holdKey: TEST_HOLD_KEY,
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
      opsAlerts,
      jobs,
    };
  };

  // The alerts as another process has them: on the same database, with no devices.
  const createAlertsOf = (db: Db) =>
    createAlerts({
      db,
      clock,
      devices: createAlertDevices({ db, clock, onLost: () => Promise.resolve() }),
      transport: fakePush().transport,
      queueEmail: () => Promise.resolve(''),
      repeatMinutes: () => 60,
      boxDays: () => 365,
      logger: memoryLogger(),
    });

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
    const keys = await connection.keys(`${prefix}*`);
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

  test('the ticker pushes at 09:00 IST what began in the night and is still open', async () => {
    const { service, db, alerts } = await open();
    const start = clock.now();
    try {
      await service.tick();
      clock.set(new Date('2026-12-02T18:00:00.000Z'));
      await createAlertsOf(db).raise({ kind: 'events.deadLetter', service: 'commerce', key: 'k' });
      clock.set(new Date('2026-12-03T03:29:59.000Z'));
      await service.tick();
      expect((await alerts())[0]?.alert).toMatchObject({ push: 'night', pushDue: false });
      clock.set(new Date('2026-12-03T03:30:00.000Z'));
      await service.tick();
      expect((await alerts())[0]?.alert).toMatchObject({
        push: 'pending',
        pushDue: true,
        pushedAt: clock.now(),
      });
    } finally {
      clock.set(start);
    }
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

    // Asked for twice with an id, as by a job that runs again: one email.
    const ending = {
      id: '5f0c'.repeat(6),
      accountId: ACCOUNT_ID,
      app: 'admin',
      kind: 'roleEnding',
      at,
      place: 'Haveli, Pune, Maharashtra',
    } as const;
    for (const requestId of ['req-4', 'req-5']) {
      await facade.sendSecurity(ending, { actor: undefined, requestId });
    }
    expect((await records()).map((record) => record._id.toHexString())).toEqual(
      expect.arrayContaining([ending.id]),
    );
    expect(await records()).toHaveLength(2);
  });

  test('AC-NOTIFY-8: while the provider is away a queued email is tried again only by the queue, with one place of the day', async () => {
    const { service, fake, records, counts, alerts, logger } = await open();
    const id = await queueNote(service);
    // More tries than a job has, of a 429, a 5xx and no answer: none of them ends the email.
    fake.failNext(429, 429, 503, 'timeout', 429, 502, 503);
    for (const [status, total] of [
      [429, 0],
      [429, 0],
      [503, 1],
      [undefined, 1],
      [429, 1],
      [502, 1],
      [503, 1],
    ] as const) {
      await expect(service.runEmailJob(id)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
      // The provider surely did not take a 429, so it costs no place; what may have gone keeps its one.
      expect(await counts()).toMatchObject({ total, other: total });
      expect(logger.warns.at(-1)?.fields).toMatchObject({ recordId: id, status });
    }
    expect((await records())[0]).toMatchObject({ status: 'pending', awayAt: clock.now() });
    await service.runEmailJob(id);
    expect(fake.sent).toHaveLength(1);
    expect((await records())[0]).toMatchObject({ status: 'sent', tries: 0 });
    expect(await counts()).toMatchObject({ total: 1, other: 1 });
    expect(await alerts()).toHaveLength(0);
  });

  test("a place is held for its own day only: the next day's first try takes one of that day", async () => {
    const { service, fake, records, db } = await open();
    const start = clock.now();
    const id = await queueNote(service);
    try {
      fake.failNext(503, 503);
      await expect(service.runEmailJob(id)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
      clock.advance(24 * 3_600_000);
      await expect(service.runEmailJob(id)).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
      await service.runEmailJob(id);
      expect((await records())[0]).toMatchObject({ status: 'sent', placeDay: '2026-12-03' });
      const days = createDayCaps(db, { keepDays: 30 });
      expect((await days.countOf('2026-12-02'))?.total).toBe(1);
      expect((await days.countOf('2026-12-03'))?.total).toBe(1);
    } finally {
      clock.set(start);
    }
  });

  test('an email the provider said yes to, with an answer that cannot be read, has the tries of its job only', async () => {
    const { service, fake, records } = await open();
    const id = await queueNote(service);
    fake.failNext('unread', 'unread', 'unread', 'unread', 'unread');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expect(service.runEmailJob(id)).rejects.toBeInstanceOf(EmailNotSent);
    }
    expect((await records())[0]).toMatchObject({
      status: 'failed',
      failure: 'unavailable',
      tries: 4,
    });
    await service.runEmailJob(id);
    expect(fake.sent).toHaveLength(0);
  });

  test('an email ends by its age: a grave alert after 3 days, a security email after 7, an open area after 14', async () => {
    const { service, fake, records, db } = await open();
    const start = clock.now();
    const ask = {
      'alert@1': () =>
        service.queueEmail({
          line: 'alert',
          template: 'alert@1',
          app: 'master',
          recipient: { kind: 'alerts' },
          params: {
            kind: 'notify.alertPush.lost',
            severity: 1,
            raisedAt: clock.now().toISOString(),
          },
        }),
      'security@1': () =>
        service.queueEmail({
          line: 'other',
          template: 'security@1',
          app: 'master',
          recipient: { kind: 'account', accountId: 'a1' },
          params: {
            kind: 'sessionReused',
            app: 'master',
            at: clock.now().toISOString(),
            browser: 'Chrome on Windows',
          },
        }),
      'areaOpened@1': () =>
        service.queueEmail({
          line: 'other',
          template: 'areaOpened@1',
          app: 'customer',
          recipient: { kind: 'account', accountId: 'a1' },
          params: { pincode: '411001' },
        }),
    };
    const limits = { 'alert@1': 3, 'security@1': 7, 'areaOpened@1': 14 } as const;
    try {
      for (const [template, days] of Object.entries(limits)) {
        clock.set(start);
        const [early, late] = [
          await ask[template as keyof typeof ask](),
          await ask[template as keyof typeof ask](),
        ];
        clock.set(new Date(start.getTime() + days * 24 * 3_600_000));
        await service.runEmailJob(early);
        expect(fake.sent.at(-1)?.tags).toEqual([template]);
        const taken = fake.sent.length;
        const day = await createDayCaps(db, { keepDays: 30 }).countOf(istDay(clock.now()));
        clock.advance(1);
        // Its job ends for good, whatever tries it has left: the queue then raises its alert.
        await expect(service.runEmailJob(late)).rejects.toMatchObject({
          name: 'UnrecoverableError',
        });
        expect(fake.sent).toHaveLength(taken);
        const byId = new Map((await records()).map((record) => [record._id.toHexString(), record]));
        expect(byId.get(early)?.status).toBe('sent');
        expect(byId.get(late)).toMatchObject({ status: 'failed', failure: 'late' });
        expect(await createDayCaps(db, { keepDays: 30 }).countOf(istDay(clock.now()))).toEqual(day);
      }
    } finally {
      clock.set(start);
    }
  });

  test('emails that waited over an hour for the provider raise one alert, put right when they go again', async () => {
    const { service, fake, alerts } = await open();
    const start = clock.now();
    const providerAlerts = async () =>
      (await alerts()).filter((item) => item.alert?.kind === 'notify.emailProvider.away');
    try {
      const first = await queueNote(service);
      const second = await queueNote(service);
      // It took one before: from then on it is away.
      await service.runEmailJob(await queueNote(service));
      const waits = async (id: string) => {
        fake.failNext(503);
        await expect(service.runEmailJob(id)).rejects.toMatchObject({
          code: 'SERVICE_UNAVAILABLE',
        });
      };
      await waits(first);
      await waits(second);
      clock.advance(59 * 60_000);
      await waits(first);
      expect(await providerAlerts()).toHaveLength(0);
      clock.advance(60_000);
      await waits(first);
      await waits(second);
      expect(await providerAlerts()).toMatchObject([
        {
          box: 'ops',
          alert: { severity: 2, fingerprint: 'notify.emailProvider.away|notify|', count: 1 },
        },
      ]);
      // It goes on: told again, on the same item.
      clock.advance(15 * 60_000);
      await waits(second);
      expect((await providerAlerts()).map((item) => item.alert?.count)).toEqual([2]);

      await service.runEmailJob(first);
      expect((await providerAlerts())[0]?.alert?.resolvedAt).toEqual(clock.now());

      // The second had waited since the start, but the provider has just taken one: not away again yet.
      await waits(second);
      expect(await providerAlerts()).toHaveLength(1);
    } finally {
      clock.set(start);
    }
  });

  test('the alert of a provider that was away in an earlier process is put right by the first email that goes', async () => {
    const { service, db } = await open();
    await createAlertsOf(db).raise({ kind: 'notify.emailProvider.away', service: 'notify' });
    const item = () =>
      db.collection<InboxItem>(INBOX).findOne({ 'alert.kind': 'notify.emailProvider.away' });
    expect((await item())?.alert?.resolvedAt).toBeUndefined();
    await service.runEmailJob(await queueNote(service));
    expect((await item())?.alert?.resolvedAt).toEqual(clock.now());
  });

  test('on the real queue: an email waits while the provider is away with no failed job, and one too late is reported', async () => {
    const own = `${prefix}-own-${randomUUID().slice(0, 8)}`;
    const { service, fake, records, opsAlerts, jobs } = await open({ prefix: own });
    const start = clock.now();
    const queue = new Queue('notify', { connection, prefix: own });
    try {
      fake.failNext(503);
      jobs.startWorkers();
      const id = await queueNote(service);
      const jobId = jobIdOf(SEND_EMAIL_JOB, id);
      await expect.poll(() => queue.getJobState(jobId), { timeout: 10_000 }).toBe('delayed');
      expect((await queue.getJob(jobId))?.attemptsMade).toBe(0);
      expect(opsAlerts).toEqual([]);

      clock.advance(7 * 24 * 3_600_000 + 1);
      await (await queue.getJob(jobId))?.promote();
      await expect.poll(() => opsAlerts.length, { timeout: 10_000 }).toBe(1);
      expect(opsAlerts[0]).toMatchObject({
        kind: 'events.jobFailed',
        service: 'notify',
        details: { job: SEND_EMAIL_JOB, recordId: id },
      });
      expect((await records())[0]).toMatchObject({ status: 'failed', failure: 'late' });
      expect(fake.sent).toHaveLength(0);
    } finally {
      clock.set(start);
      await queue.close();
    }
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
    // Below the room that is kept for codes, no other line would ever get a place.
    for (const [setting, value] of [
      [emailCapSettings.dayTotal, 3],
      [emailCapSettings.otpReserved, 300],
    ] as const) {
      await expect(service.settings.set(setting.key, value, change)).rejects.toMatchObject({
        status: 422,
        details: {
          issues: [
            {
              path: 'value',
              message: 'The room kept for codes must be smaller than the emails in a day.',
            },
          ],
        },
      });
    }
    await service.settings.set(emailCapSettings.otpReserved.key, 1, change);
    await service.settings.set(emailCapSettings.dayTotal.key, 3, change);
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
        target: { type: 'setting', id: 'notify.email.otpReserved' },
      }),
      expect.objectContaining({
        action: 'notify.setting.changed',
        target: { type: 'setting', id: 'notify.email.dayTotal' },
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

  test('D-553 rule 8: each answer to a seller is in their inbox once, and by day in an email; a state to add is in the inbox alone', async () => {
    const { service, db, fake, records } = await open();
    const outbox = createOutbox({
      service: 'catalog',
      subscriptions: {
        'catalog.seller.statusChanged': ['notify'],
        'catalog.appeal.kept': ['notify'],
        'catalog.storeState.answered': ['notify'],
        'catalog.storeState.opened': ['notify'],
      },
      clock,
    });
    const applicationId = 'b'.repeat(24);
    const sellerId = 'c'.repeat(24);
    let version = 0;
    const by = () => {
      version += 1;
      return {
        aggregate: { type: 'seller_application', id: applicationId, version },
        actor: { type: 'account' as const, id: 'd'.repeat(24) },
        correlationId: 'req-1',
        causationId: 'req-1',
      };
    };
    const status = { applicationId, accountId: ACCOUNT_ID, sellerId: null, byAppeal: false };
    const ofState = { sellerId, accountId: ACCOUNT_ID, stateName: 'Kerala' };
    await withTransaction(
      admin,
      async (session) => {
        for (const data of [
          { ...status, status: 'submitted' as const, sections: [] },
          { ...status, status: 'draft' as const, sections: [] },
          { ...status, status: 'rejected' as const, sections: ['brand' as const, 'gst' as const] },
          { ...status, status: 'approved' as const, sections: [], sellerId, byAppeal: true },
        ]) {
          await outbox.append(db, session, sellerStatusChangedEvent, { ...by(), data });
        }
        await outbox.append(db, session, sellerAppealKeptEvent, {
          ...by(),
          data: { applicationId, accountId: ACCOUNT_ID },
        });
        await outbox.append(db, session, storeStateAnsweredEvent, {
          ...by(),
          data: { ...ofState, approved: true },
        });
        await outbox.append(db, session, storeStateAnsweredEvent, {
          ...by(),
          data: { ...ofState, approved: false },
        });
        await outbox.append(db, session, storeStateOpenedEvent, { ...by(), data: ofState });
      },
      { clock },
    );
    const inbox = service.inboxes?.[0];
    const events = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .find({ type: /^catalog\./ })
      .sort({ _id: 1 })
      .toArray();
    expect(events).toHaveLength(8);
    for (const { payload } of events) {
      const request = { subscriber: 'notify', payload, attempt: 1, maxAttempts: 5 };
      // At-least-once: the same event again adds nothing.
      expect(await inbox?.receive(request)).toBe('delivered');
      expect(await inbox?.receive({ ...request, attempt: 2 })).toBe('delivered');
    }
    const day = istDay(clock.now());
    const items = await db
      .collection<InboxItem>(INBOX)
      .find({ box: 'account' })
      .sort({ _id: 1 })
      .toArray();
    expect(items.map(({ template, params, notice }) => [template, params, notice?.due])).toEqual([
      ['sellerSentBack@1', { day, sections: 'brand,gst' }, true],
      ['sellerApproved@1', { day, by: 'appeal' }, true],
      ['sellerAppealKept@1', { day }, true],
      ['storeStateAnswered@1', { day, state: 'Kerala', answer: 'approved' }, true],
      ['storeStateAnswered@1', { day, state: 'Kerala', answer: 'sentBack' }, true],
      ['storeStateOpened@1', { state: 'Kerala' }, undefined],
    ]);
    expect(new Set(items.map(({ app, accountId }) => `${app ?? ''} ${accountId ?? ''}`))).toEqual(
      new Set([`seller ${ACCOUNT_ID}`]),
    );

    for (const item of items) await service.runNotice(item._id.toHexString());
    expect(await records()).toHaveLength(5);
    for (const record of await records()) await service.runEmailJob(record._id.toHexString());
    expect(fake.sent.map((email) => email.subject).sort()).toEqual([
      'Kerala is on your store',
      'Your GSTIN of Kerala needs a change',
      'Your appeal was accepted, and your application is approved',
      'Your appeal was read, and the answer stays',
      'Your application needs a change',
    ]);
  });

  test('D-554 rule 8: a role of a store that ends soon is in its owner’s inbox once, with no email', async () => {
    const { service, db, records } = await open();
    const outbox = createOutbox({
      service: 'identity',
      subscriptions: { 'identity.storeRole.ending': ['notify'] },
      clock,
    });
    await withTransaction(
      admin,
      (session) =>
        outbox.append(db, session, storeRoleEndingEvent, {
          aggregate: { type: 'account', id: 'e'.repeat(24), version: 0 },
          actor: { type: 'system', id: 'identity' },
          correlationId: 'timer-1',
          causationId: 'timer-1',
          data: {
            sellerId: 'c'.repeat(24),
            ownerId: ACCOUNT_ID,
            role: 'sellerFinance',
            lastDay: '2027-01-25',
          },
        }),
      { clock },
    );
    const event = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .findOne({ type: 'identity.storeRole.ending' });
    const request = {
      subscriber: 'notify',
      payload: event?.payload ?? '',
      attempt: 1,
      maxAttempts: 5,
    };
    const inbox = service.inboxes?.[0];
    expect(await inbox?.receive(request)).toBe('delivered');
    expect(await inbox?.receive({ ...request, attempt: 2 })).toBe('delivered');
    const items = await db.collection<InboxItem>(INBOX).find({ box: 'account' }).toArray();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      app: 'seller',
      template: 'storeRoleEnding@1',
      params: { role: 'sellerFinance', lastDay: '2027-01-25' },
    });
    expect(items[0]?.notice).toBeUndefined();
    expect(await records()).toEqual([]);
  });

  test('D-554 rule 12: a closed account leaves only sealed copies of its inbox and browsers, and one email says so', async () => {
    const { service, db, fake, records } = await open();
    const OTHER = 'b'.repeat(24);
    const now = clock.now();
    const push = (accountId: string, name: string) => ({
      _id: new ObjectId(),
      kind: 'session',
      accountId,
      deviceId: `dev-${name}`,
      sessionId: `ses-${name}`,
      browser: 'Chrome on Android',
      endpoint: `https://push.example.test/${name}`,
      p256dh: 'browser-key',
      auth: 'browser-secret',
      createdAt: now,
    });
    const phone = push(ACCOUNT_ID, 'phone');
    await db.collection(PUSH_SUBSCRIPTIONS).insertMany([phone, push(OTHER, 'other')]);
    await db.collection(INBOX_READS).insertMany([
      { box: 'ops', accountId: ACCOUNT_ID, upTo: new ObjectId() },
      { box: 'ops', accountId: OTHER, upTo: new ObjectId() },
    ]);
    const news = (accountId: string) =>
      service.addToInbox({
        accountId,
        app: 'seller',
        template: 'storeStateOpened@1',
        params: { state: 'Kerala' },
      });
    const itemId = await news(ACCOUNT_ID);
    await news(OTHER);
    // An email that waits goes with its account.
    await queueNote(service, 'other', ACCOUNT_ID);

    const outbox = createOutbox({
      service: 'identity',
      subscriptions: { 'identity.account.erased': ['notify'] },
      clock,
    });
    await withTransaction(
      admin,
      (session) =>
        outbox.append(db, session, accountErasedEvent, {
          aggregate: { type: 'account', id: ACCOUNT_ID, version: 0 },
          actor: { type: 'system', id: 'laptop' },
          correlationId: 'req-1',
          causationId: 'req-1',
          data: { accountId: ACCOUNT_ID, app: 'seller', why: 'asked' },
        }),
      { clock },
    );
    const event = await db
      .collection<OutboxRecord>(OUTBOX_COLLECTION)
      .findOne({ type: 'identity.account.erased' });
    const request = {
      subscriber: 'notify',
      payload: event?.payload ?? '',
      attempt: 1,
      maxAttempts: 5,
    };
    const inbox = service.inboxes?.[0];
    expect(await inbox?.receive(request)).toBe('delivered');
    expect(await inbox?.receive({ ...request, attempt: 2 })).toBe('delivered');

    // Nothing of the account is left, and all of everyone else's is.
    for (const name of [INBOX, INBOX_READS, PUSH_SUBSCRIPTIONS]) {
      const left = await db.collection(name).find().toArray();
      expect(left.map(({ accountId }) => accountId as string)).toEqual([OTHER]);
    }
    const copies = await db.collection(SEALED_RECORDS_COLLECTION).find().sort({ _id: 1 }).toArray();
    expect(copies).toMatchObject([
      { collection: INBOX, recordId: itemId },
      { collection: PUSH_SUBSCRIPTIONS, recordId: phone._id.toHexString() },
    ]);
    const opened = copies.map(({ accountId, eraseAt, sealed, collection, recordId }) => {
      expect(accountId).toEqual(new ObjectId(ACCOUNT_ID));
      expect(eraseAt).toEqual(legalHoldEnd(now));
      return openSealed(sealed as string, TEST_OPENING_KEY, {
        service: 'notify',
        collection: collection as string,
        recordId: recordId as string,
      });
    });
    expect(opened[0]).toMatchObject({
      accountId: ACCOUNT_ID,
      template: 'storeStateOpened@1',
      params: { state: 'Kerala' },
    });
    expect(opened[1]).toEqual({
      kind: 'session',
      accountId: ACCOUNT_ID,
      deviceId: 'dev-phone',
      sessionId: 'ses-phone',
      browser: 'Chrome on Android',
      createdAt: now.toISOString(),
    });

    // One email, on the ticker's list from the commit on.
    const [email, ...more] = await records();
    expect(more).toEqual([]);
    expect(email).toMatchObject({
      template: 'accountClosed@1',
      app: 'seller',
      status: 'pending',
      recipient: { accountId: ACCOUNT_ID },
      params: { app: 'seller', why: 'asked', at: now.toISOString() },
    });
    await service.runEmailJob(email?._id.toHexString() ?? '');
    expect(fake.sent.map(({ to, subject }) => [to, subject])).toEqual([
      ['ravi.kumar@example.com', 'Your Beautinique Seller account is closed'],
    ]);
  });

  test('D-549: a place short of staff is told once by its event, by email too, and the owner of one with nobody', async () => {
    const { service, db, fake, records } = await open();
    const outbox = createOutbox({
      service: 'logistics',
      subscriptions: { 'logistics.staffShort.changed': ['notify'] },
      clock,
    });
    const start = clock.now();
    /** One event of a site through notify's inbox, twice, as an outbox may give it. */
    const happens = async (
      id: string,
      version: number,
      district: { code: number; name: string },
      short: { role: 'returnsQc'; has: number; asked: number }[],
    ) => {
      await db.collection(OUTBOX_COLLECTION).deleteMany({});
      await withTransaction(
        admin,
        (session) =>
          outbox.append(db, session, staffShortChangedEvent, {
            aggregate: { type: 'warehouse', id, version },
            actor: { type: 'system', id: 'logistics' },
            correlationId: 'timer-1',
            causationId: 'timer-1',
            data: {
              site: 'warehouse',
              name: district.name,
              stateCode: 27,
              districtCode: district.code,
              subDistrictCode: null,
              short,
            },
          }),
        { clock },
      );
      const event = await db.collection<OutboxRecord>(OUTBOX_COLLECTION).findOne({});
      const request = {
        subscriber: 'notify',
        payload: event?.payload ?? '',
        attempt: 1,
        maxAttempts: 5,
      };
      expect(await service.inboxes?.[0]?.receive(request)).toBe('delivered');
      expect(await service.inboxes?.[0]?.receive({ ...request, attempt: 2 })).toBe('delivered');
      await service.tellStaffShort(id);
    };
    const inbox = db.collection<InboxItem>(INBOX);
    const short = [{ role: 'returnsQc' as const, has: 0, asked: 1 }];
    try {
      await happens('1'.repeat(24), 1, { code: 490, name: 'Pune warehouse' }, short);
      await happens('2'.repeat(24), 1, { code: 491, name: 'Satara warehouse' }, short);
      const own = await inbox.find({ box: 'account' }).toArray();
      expect(own).toMatchObject([
        {
          accountId: ACCOUNT_ID,
          app: 'super-admin',
          template: 'staffShort@1',
          params: { site: 'warehouse', name: 'Pune warehouse', returnsQc: '0/1' },
          place: { level: 'district', code: 490, emailDue: true },
        },
      ]);
      const opsItem = () => inbox.findOne({ 'alert.kind': 'logistics.staffShort.noOne' });
      expect(await opsItem()).toMatchObject({
        box: 'ops',
        params: { site: 'warehouse', state: 27, district: 491 },
        alert: { severity: 3, service: 'logistics', push: 'none' },
      });

      clock.advance(5 * 60_000);
      await service.emailStaffShort(ACCOUNT_ID);
      await service.emailStaffShort(ACCOUNT_ID);
      const [email, ...more] = await records();
      expect(more).toEqual([]);
      await service.runEmailJob(email?._id.toHexString() ?? '');
      const sent = () => fake.sent.map((one) => [one.to, one.fromName, one.subject]);
      const told = [
        ['ravi.kumar@example.com', 'Beautinique Super Admin', 'Pune warehouse is short of staff'],
      ];
      expect(sent()).toEqual(told);

      // One that waits while its place is put right is over, and takes no place of the day.
      await happens('3'.repeat(24), 1, { code: 490, name: 'Baner warehouse' }, short);
      clock.advance(5 * 60_000);
      await service.emailStaffShort(ACCOUNT_ID);
      await happens('3'.repeat(24), 2, { code: 490, name: 'Baner warehouse' }, []);
      const waiting = (await records()).find((record) => record.status === 'pending');
      await service.runEmailJob(waiting?._id.toHexString() ?? '');
      expect(sent()).toEqual(told);
      expect((await records()).find(({ _id }) => _id.equals(waiting?._id))).toMatchObject({
        status: 'failed',
        failure: 'over',
      });

      await happens('1'.repeat(24), 2, { code: 490, name: 'Pune warehouse' }, []);
      await happens('2'.repeat(24), 2, { code: 491, name: 'Satara warehouse' }, []);
      expect((await inbox.findOne({ 'place.siteId': '1'.repeat(24) }))?.place?.resolvedAt).toEqual(
        clock.now(),
      );
      expect((await opsItem())?.alert?.resolvedAt).toEqual(clock.now());
    } finally {
      clock.set(start);
    }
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
