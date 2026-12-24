import { randomUUID } from 'node:crypto';

import { JOB_ATTEMPTS, type ServiceJobs } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { addIstDays, createFakeClock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { createAlerts, fingerprintOf, isIstNight } from '../src/alerts/alerts.ts';
import { notifyCollections } from '../src/collections.ts';
import type { QueuedEmail } from '../src/email/queued.ts';
import { INBOX, type InboxItem } from '../src/inbox/records.ts';
import {
  createAlertDevices,
  PUSH_SUBSCRIPTIONS,
  type AlertDevices,
  type PushSubscriptionRecord,
  TEST_DAYS_KEPT,
} from '../src/push/subscriptions.ts';
import { PushNotSent } from '../src/push/transport.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { fakePush, memoryLogger, subscriptionOf } from './utils/fakes.ts';

const runs = await integrationRuns('alerts.int.test.ts', [MONGO_PORT]);

// 11:30 IST: a day hour.
const DAY = new Date('2026-12-03T06:00:00.000Z');

describe.skipIf(!runs)("the owner's alerts on the real MongoDB (ST-4, D-482 rule 5, D-483)", () => {
  const clock = createFakeClock(DAY);
  const dbNames: string[] = [];
  let client: MongoClient;

  const open = async () => {
    const dbName = `bq_test_alerts_${randomUUID().slice(0, 8)}`;
    dbNames.push(dbName);
    const db = client.db(dbName);
    await releaseSchema(db, notifyCollections, { clock, owner: `test-${dbName}` });
    // The fake clock's records pass their TTL by the wall clock: only this file takes them.
    await holdTtls(db);
    const push = fakePush();
    const logger = memoryLogger();
    const emails: QueuedEmail[] = [];
    let emailsRefused: Error | undefined;
    const devices: AlertDevices = createAlertDevices({
      db,
      clock,
      onLost: (box) => alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: box }),
    });
    const alerts = createAlerts({
      db,
      clock,
      devices,
      transport: push.transport,
      queueEmail: (email) => {
        if (emailsRefused !== undefined) return Promise.reject(emailsRefused);
        emails.push(email);
        return Promise.resolve(`email-${String(emails.length)}`);
      },
      repeatMinutes: () => 60,
      boxDays: () => 365,
      logger,
    });
    const items = db.collection<InboxItem>(INBOX);
    const subscribe = (deviceId: string, boxes: ('ops' | 'security')[] = ['ops']) =>
      devices.subscribe({
        browser: 'Chrome on Windows',
        accountId: 'owner-1',
        deviceId,
        boxes,
        ...subscriptionOf(deviceId),
      });
    const only = async () => {
      const all = await items.find().toArray();
      expect(all).toHaveLength(1);
      return all[0] as InboxItem;
    };
    const refuseEmails = (error: Error | undefined): void => {
      emailsRefused = error;
    };
    return { db, alerts, devices, push, logger, emails, refuseEmails, items, subscribe, only };
  };

  const deadLetter = {
    kind: 'events.deadLetter',
    service: 'commerce',
    key: 'commerce.order.placed:stock.reserve',
    details: { eventId: '6750a1b2c3d4e5f6a7b8c9d0' },
  } as const;

  beforeAll(() => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-notify-alerts',
      maxPoolSize: 5,
    });
  });

  beforeEach(() => {
    clock.set(DAY);
  });

  afterAll(async () => {
    for (const name of dbNames) await client.db(name).dropDatabase();
    await client.close();
  });

  test('an alert goes into its box in the call, with its kind, severity, fingerprint and an owed push', async () => {
    const { alerts, only, logger } = await open();
    await alerts.raise(deadLetter);
    const item = await only();
    expect(item).toMatchObject({
      box: 'ops',
      template: 'alert@1',
      params: { eventId: '6750a1b2c3d4e5f6a7b8c9d0' },
      alert: {
        kind: 'events.deadLetter',
        severity: 2,
        service: 'commerce',
        fingerprint: 'events.deadLetter|commerce|commerce.order.placed:stock.reserve',
        count: 1,
        push: 'pending',
        pushDue: true,
      },
    });
    expect(item.expireAt.getTime() - DAY.getTime()).toBe(365 * 24 * 3600_000);
    // The service has no queue here: the ticker owes it.
    expect(logger.warns.map((entry) => entry.message)).toContain(
      "An alert's push waits for the ticker: the service has not started.",
    );
    // The raising service is `from`: `service` is the logger's own, notify, and one key per line.
    const raised = logger.warns.find((entry) => entry.message === 'An alert was raised.');
    expect(raised?.fields).toEqual({ alert: 'events.deadLetter', from: 'commerce', severity: 2 });
  });

  test('OPERATIONS §7 rule 4: the same fingerprint within the hour counts again on its item; after it, a new item', async () => {
    const { alerts, items, only } = await open();
    await alerts.raise(deadLetter);
    clock.advance(30 * 60_000);
    await alerts.raise(deadLetter);
    expect((await only()).alert).toMatchObject({ count: 2, lastAt: clock.now() });

    // Another key is another alert.
    await alerts.raise({ ...deadLetter, key: 'commerce.order.paid:finance.book' });
    expect(await items.countDocuments()).toBe(2);

    // The hour runs from the last time it came.
    clock.advance(59 * 60_000);
    await alerts.raise(deadLetter);
    clock.advance(61 * 60_000);
    await alerts.raise(deadLetter);
    const counts = await items
      .find({ 'alert.fingerprint': fingerprintOf(deadLetter) }, { sort: { _id: 1 } })
      .toArray();
    expect(counts.map((item) => item.alert?.count)).toEqual([3, 1]);
  });

  test('one process makes one item for a fingerprint raised many times at once', async () => {
    const { alerts, only } = await open();
    await Promise.all(Array.from({ length: 25 }, () => alerts.raise(deadLetter)));
    expect((await only()).alert?.count).toBe(25);
  });

  test('D-324: at night a severity 2 alert waits in its box with no push; a severity 1 still pushes', async () => {
    const { alerts, items } = await open();
    clock.set(new Date('2026-12-03T17:00:00.000Z'));
    expect(isIstNight(clock.now())).toBe(true);
    await alerts.raise(deadLetter);
    await alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: 'ops' });
    const byKind = new Map(
      (await items.find().toArray()).map((item) => [item.alert?.kind, item.alert]),
    );
    expect(byKind.get('events.deadLetter')).toMatchObject({ push: 'night', pushDue: false });
    expect(byKind.get('notify.alertPush.lost')).toMatchObject({
      severity: 1,
      push: 'pending',
      pushDue: true,
    });
    expect(isIstNight(new Date('2026-12-03T03:29:00.000Z'))).toBe(true);
    expect(isIstNight(new Date('2026-12-03T03:30:00.000Z'))).toBe(false);
    expect(isIstNight(new Date('2026-12-03T16:29:00.000Z'))).toBe(false);
  });

  test("SR-078: a grave alert's email goes on the alert line to the owner's address, with no detail, once an hour", async () => {
    const { alerts, emails, items } = await open();
    await alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: 'security' });
    await alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: 'security' });
    await alerts.raise(deadLetter);
    const item = await items.findOne({ box: 'security' });
    expect(emails).toEqual([
      {
        id: item?._id.toHexString(),
        line: 'alert',
        template: 'alert@1',
        app: 'master',
        recipient: { kind: 'alerts' },
        params: { kind: 'notify.alertPush.lost', severity: 1, raisedAt: DAY.toISOString() },
      },
    ]);
    expect(item?.alert?.count).toBe(2);
  });

  test("a grave alert's email is on its line first: a push job that hangs or an item that fails does not lose it", async () => {
    const lost = { kind: 'notify.alertPush.lost', service: 'notify', key: 'ops' } as const;
    const hanging = await open();
    hanging.alerts.attach({
      enqueue: () => new Promise(() => undefined),
    } as unknown as ServiceJobs);
    void hanging.alerts.raise(lost);
    await expect.poll(() => hanging.items.countDocuments()).toBe(1);
    expect(hanging.emails.map((email) => email.id)).toEqual([
      (await hanging.only())._id.toHexString(),
    ]);

    const failing = await open();
    await failing.db.command({ collMod: INBOX, validator: { never: { $exists: true } } });
    await expect(failing.alerts.raise(lost)).rejects.toThrow('Document failed validation');
    expect(failing.emails).toHaveLength(1);
  });

  test('a grave alert whose email has no record is refused, with no item, so it can be raised again', async () => {
    const { alerts, emails, items, refuseEmails } = await open();
    const lost = { kind: 'notify.alertPush.lost', service: 'notify', key: 'ops' } as const;
    refuseEmails(new Error('no primary'));
    await expect(alerts.raise(lost)).rejects.toThrow('no primary');
    expect(await items.countDocuments()).toBe(0);
    refuseEmails(undefined);
    await alerts.raise(lost);
    expect(emails).toHaveLength(1);
    expect(await items.countDocuments()).toBe(1);
  });

  test("SR-101: the push goes to each of the box's devices once, with the owner's words only", async () => {
    const { alerts, push, subscribe, only } = await open();
    await subscribe('phone', ['ops', 'security']);
    await subscribe('laptop', ['security']);
    await subscribe('tablet', ['ops']);
    await alerts.raise(deadLetter);
    const item = await only();
    await alerts.run(item._id.toHexString());

    expect(push.sent.map((sent) => sent.endpoint.split('/').at(-1))).toEqual(['phone', 'tablet']);
    expect(push.sent[0]?.message).toEqual({
      payload: {
        severity: 2,
        title: 'Beautinique Master',
        body: 'A severity 2 alert. Open the Beautinique Master app.',
      },
      ttlSeconds: 4 * 3600,
      urgency: 'normal',
    });
    expect(JSON.stringify(push.sent)).not.toContain('6750a1b2');
    expect((await only()).alert).toMatchObject({ push: 'sent', pushDue: false, pushedTo: [] });

    // Run again (a job that came twice): nothing more.
    await alerts.run(item._id.toHexString());
    expect(push.sent).toHaveLength(2);
  });

  test('a 429 is tried again by the queue for the device it missed only; after the last try it is failed', async () => {
    const { alerts, push, subscribe, only } = await open();
    await subscribe('phone');
    await subscribe('tablet');
    await alerts.raise(deadLetter);
    const id = (await only())._id.toHexString();

    push.answerNext(subscriptionOf('tablet').endpoint, 429);
    await expect(alerts.run(id)).rejects.toBeInstanceOf(PushNotSent);
    expect((await only()).alert).toMatchObject({ push: 'pending', pushTries: 1 });
    expect((await only()).alert?.pushedTo).toHaveLength(1);

    await alerts.run(id);
    expect(push.sent.map((sent) => sent.endpoint.split('/').at(-1))).toEqual(['phone', 'tablet']);
    expect((await only()).alert).toMatchObject({ push: 'sent', pushTries: 0, pushDue: false });
  });

  test('after JOB_ATTEMPTS tries a push that never goes is failed and no longer owed', async () => {
    const { alerts, push, subscribe, only } = await open();
    await subscribe('phone');
    await alerts.raise(deadLetter);
    const id = (await only())._id.toHexString();
    push.answerNext(subscriptionOf('phone').endpoint, ...Array<number>(JOB_ATTEMPTS).fill(503));
    for (let attempt = 1; attempt <= JOB_ATTEMPTS; attempt += 1) {
      await expect(alerts.run(id)).rejects.toMatchObject({ reason: 'unavailable' });
    }
    expect((await only()).alert).toMatchObject({ push: 'failed', pushDue: false });
    await alerts.run(id);
    expect(push.sent).toHaveLength(0);
  });

  test("SR-074: a gone device's subscription goes, and with the box's last device gone a grave alert is raised", async () => {
    const { alerts, push, subscribe, items, db, emails } = await open();
    await subscribe('phone', ['ops']);
    await alerts.raise(deadLetter);
    const item = await items.findOne({ box: 'ops' });
    push.answerNext(subscriptionOf('phone').endpoint, 'gone');
    await alerts.run(item?._id.toHexString() ?? '');

    expect(await db.collection(PUSH_SUBSCRIPTIONS).countDocuments()).toBe(0);
    const lost = await items.findOne({ box: 'security' });
    expect(lost?.alert).toMatchObject({
      kind: 'notify.alertPush.lost',
      severity: 1,
      fingerprint: 'notify.alertPush.lost|notify|ops',
    });
    expect(emails).toHaveLength(1);
  });

  test('a resolved alert is marked put right; one that was pushed gets a "put right" push', async () => {
    const { alerts, push, subscribe, only } = await open();
    await subscribe('phone');
    await alerts.raise(deadLetter);
    const id = (await only())._id.toHexString();
    await alerts.run(id);
    clock.advance(10 * 60_000);
    await alerts.resolve(deadLetter);
    expect((await only()).alert).toMatchObject({
      resolvedAt: clock.now(),
      resolvedPush: 'pending',
      pushDue: true,
    });
    await alerts.run(id);
    expect(push.sent.at(-1)?.message.payload).toMatchObject({ resolved: true, severity: 2 });
    expect((await only()).alert).toMatchObject({ resolvedPush: 'sent', pushDue: false });
  });

  test('D-510: put right closes every open item of the fingerprint, an older one past the hour too', async () => {
    const { alerts, items } = await open();
    await alerts.raise(deadLetter);
    clock.advance(61 * 60_000);
    await alerts.raise(deadLetter);
    await alerts.raise({ ...deadLetter, key: 'another' });
    await alerts.resolve(deadLetter);
    const mine = await items
      .find({ 'alert.fingerprint': fingerprintOf(deadLetter) }, { sort: { _id: 1 } })
      .toArray();
    expect(mine.map((item) => item.alert?.resolvedAt)).toEqual([clock.now(), clock.now()]);
    const other = await items.findOne({ 'alert.fingerprint': { $ne: fingerprintOf(deadLetter) } });
    expect(other?.alert?.resolvedAt).toBeUndefined();
  });

  test('raised again after it was put right is a new item, even within the hour', async () => {
    const { alerts, items } = await open();
    await alerts.raise(deadLetter);
    await alerts.resolve(deadLetter);
    clock.advance(5 * 60_000);
    await alerts.raise(deadLetter);
    const found = await items.find({}, { sort: { _id: 1 } }).toArray();
    expect(found.map((item) => [item.alert?.count, item.alert?.resolvedAt === undefined])).toEqual([
      [1, false],
      [1, true],
    ]);
  });

  test('a night alert put right owes no push, and resolving what is not open does nothing', async () => {
    const { alerts, only } = await open();
    clock.set(new Date('2026-12-03T17:00:00.000Z'));
    await alerts.raise(deadLetter);
    await alerts.resolve(deadLetter);
    await alerts.resolve({ ...deadLetter, key: 'never-raised' });
    const item = await only();
    expect(item.alert?.resolvedAt).toEqual(clock.now());
    expect(item.alert?.pushDue).toBe(false);
    expect(item.alert?.resolvedPush).toBeUndefined();
  });

  test('the daily test push goes to every device the day after, records how it went, and drops a gone one', async () => {
    const { alerts, push, subscribe, db } = await open();
    await subscribe('phone', ['ops', 'security']);
    await subscribe('laptop', ['security']);
    await subscribe('tablet', ['ops']);
    push.answerNext(subscriptionOf('laptop').endpoint, 503);
    push.answerNext(subscriptionOf('tablet').endpoint, 'gone');

    // A missed day of a long sleep is not pushed late.
    await alerts.testDay('2026-12-01');
    expect(push.sent).toHaveLength(0);

    await alerts.testDay('2026-12-02');
    expect(push.sent.map((sent) => sent.message.payload['test'])).toEqual([true]);
    const subs = await db
      .collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS)
      .find({}, { sort: { deviceId: 1 } })
      .toArray();
    expect(subs.map((sub) => [sub.deviceId, sub.lastTestOk, sub.lastTestAt])).toEqual([
      ['laptop', false, DAY],
      ['phone', true, DAY],
    ]);
    // D-526: the IST day it went, for the Ops page's "Last 7 days".
    expect(subs.map((sub) => [sub.deviceId, sub.testDays])).toEqual([
      ['laptop', [{ day: '2026-12-03', ok: false }]],
      ['phone', [{ day: '2026-12-03', ok: true }]],
    ]);
  });

  test('D-526: each daily test push keeps its IST day, the last 8 only; "Send test push" keeps none', async () => {
    const { alerts, subscribe, db } = await open();
    await subscribe('phone', ['ops', 'security']);
    try {
      for (let back = 9; back >= 0; back -= 1) {
        clock.set(new Date(DAY.getTime() - back * 86_400_000));
        await alerts.testDay(addIstDays('2026-12-03', -back - 1));
      }
      clock.set(new Date(DAY.getTime() + 3_600_000));
      expect(await alerts.testDevice('owner-1', 'phone')).toBe(true);
      const sub = await db.collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS).findOne();
      expect(sub?.lastTestAt).toEqual(clock.now());
      expect(sub?.testDays).toHaveLength(TEST_DAYS_KEPT);
      expect(sub?.testDays?.map((test) => test.day)).toEqual(
        Array.from({ length: TEST_DAYS_KEPT }, (_, at) => addIstDays('2026-12-03', at - 7)),
      );
    } finally {
      clock.set(DAY);
    }
  });

  test('a device subscribed again is replaced; one that drops a box it was the last of raises the lost alert', async () => {
    const { subscribe, devices, items, db } = await open();
    await subscribe('phone', ['ops', 'security']);
    await devices.recordTest(
      (await db.collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS).findOne())?._id as never,
      true,
      '2026-12-03',
    );
    await subscribe('phone', ['ops']);
    const [sub] = await db.collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS).find().toArray();
    expect(sub).toMatchObject({ deviceId: 'phone', boxes: ['ops'] });
    expect(sub?.lastTestAt).toBeUndefined();
    expect(sub?.testDays).toBeUndefined();
    expect((await items.findOne({ box: 'security' }))?.alert?.fingerprint).toBe(
      'notify.alertPush.lost|notify|security',
    );
    expect(await devices.get('owner-1', 'phone')).toMatchObject({ boxes: ['ops'] });

    await devices.unsubscribe('owner-1', 'phone');
    expect(await devices.get('owner-1', 'phone')).toBeUndefined();
    expect(await items.countDocuments({ 'alert.kind': 'notify.alertPush.lost' })).toBe(2);
  });
});
