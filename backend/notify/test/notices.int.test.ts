import { randomUUID } from 'node:crypto';

import { JOB_ATTEMPTS } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema, withTransaction } from '@beautinique/backend-mongo';
import { createFakeClock } from '@beautinique/shared-clock';
import type { MongoClient } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';

import { notifyCollections } from '../src/collections.ts';
import type { QueuedEmail } from '../src/email/queued.ts';
import { createInbox, DEFAULT_INBOX_DAYS } from '../src/inbox/inbox.ts';
import { INBOX, type InboxItem } from '../src/inbox/records.ts';
import { INBOX_TEMPLATES } from '../src/inbox/templates.ts';
import { createNotices } from '../src/notices/notices.ts';
import {
  createPersonDevices,
  PERSON_PUSH_DAYS,
  type PersonPushRecord,
} from '../src/push/person-devices.ts';
import { PUSH_SUBSCRIPTIONS } from '../src/push/subscriptions.ts';
import { PushNotSent } from '../src/push/transport.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { fakePush, memoryLogger, subscriptionOf } from './utils/fakes.ts';

const runs = await integrationRuns('notices.int.test.ts', [MONGO_PORT]);

// 11:30 IST, and 22:30 IST of the same day.
const DAY = new Date('2026-12-03T06:00:00.000Z');
const NIGHT = new Date('2026-12-03T17:00:00.000Z');
const DAY_MS = 24 * 3_600_000;

describe.skipIf(!runs)("a person's own news on the real MongoDB (07 ST-5, D-541, SR-074)", () => {
  const clock = createFakeClock(DAY);
  const dbName = `bq_test_notices_${randomUUID().slice(0, 8)}`;
  let client: MongoClient;

  /** The parts for one test, on the file's one database with nothing of the tests before in it. */
  const open = async () => {
    const db = client.db(dbName);
    await Promise.all([INBOX, PUSH_SUBSCRIPTIONS].map((name) => db.collection(name).deleteMany()));
    const push = fakePush();
    const logger = memoryLogger();
    const emails: QueuedEmail[] = [];
    // The sessions identity says are over.
    const over = new Set<string>();
    const asked: string[][] = [];
    const devices = createPersonDevices({
      db,
      clock,
      liveSessions: (sessionIds) => {
        asked.push([...sessionIds]);
        return over.has('identity is down')
          ? Promise.reject(new Error('identity does not answer'))
          : Promise.resolve(sessionIds.filter((id) => !over.has(id)));
      },
    });
    const notices = createNotices({
      db,
      clock,
      inbox: createInbox({
        db,
        clock,
        templates: INBOX_TEMPLATES,
        days: () => DEFAULT_INBOX_DAYS,
        logger,
      }),
      devices,
      transport: push.transport,
      queueEmail: (email) => {
        emails.push(email);
        return Promise.resolve(email.id ?? 'no-id');
      },
      logger,
    });
    const items = db.collection<InboxItem>(INBOX);
    const subs = db.collection<PersonPushRecord>(PUSH_SUBSCRIPTIONS);
    const turnOn = (name: string, accountId = 'cust-1', endpoint = name) =>
      devices.subscribe(
        { accountId, deviceId: `dev-${name}`, sessionId: `ses-${name}` },
        subscriptionOf(endpoint),
      );
    /** The news of one pincode for the account: its item's id. */
    const news = async (accountId = 'cust-1') => {
      await withTransaction(
        client,
        (session) =>
          notices.add(
            { accountId, template: 'areaOpened@1', params: { pincode: '411001' } },
            session,
          ),
        { clock },
      );
      const item = await items.findOne({ accountId }, { sort: { _id: -1 } });
      if (item === null) throw new Error('The news is not in the inbox.');
      return item._id.toHexString();
    };
    const only = async () => {
      const all = await items.find().toArray();
      expect(all).toHaveLength(1);
      return all[0] as InboxItem;
    };
    const pending = () => notices.kind.pending(db, 10);
    const pushed = () => push.sent.map((one) => one.endpoint);
    return {
      db,
      push,
      logger,
      emails,
      over,
      asked,
      devices,
      notices,
      items,
      subs,
      turnOn,
      news,
      only,
      pending,
      pushed,
    };
  };

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-notify-notices',
      maxPoolSize: 5,
    });
    const db = client.db(dbName);
    await releaseSchema(db, notifyCollections, { clock, owner: `test-${dbName}` });
    // The fake clock's records pass their TTL by the wall clock: only this file takes them.
    await holdTtls(db);
  });

  beforeEach(() => {
    clock.set(DAY);
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  test('the news is in the inbox at once with what it owes, and by day it goes to each browser of its person', async () => {
    const { turnOn, news, only, pending, notices, pushed, push, emails } = await open();
    await turnOn('phone');
    await turnOn('laptop');
    await turnOn('other', 'cust-2');
    const id = await news();
    expect(await only()).toMatchObject({
      box: 'account',
      accountId: 'cust-1',
      app: 'customer',
      template: 'areaOpened@1',
      params: { pincode: '411001' },
      read: false,
      notice: { due: true, pushedTo: [], tries: 0 },
    });
    expect(await pending()).toEqual([id]);

    await notices.run(id);
    expect(pushed().sort()).toEqual(
      [subscriptionOf('laptop').endpoint, subscriptionOf('phone').endpoint].sort(),
    );
    expect(push.sent[0]?.message.payload).toMatchObject({ tag: 'areaOpened' });
    expect((await only()).notice).toMatchObject({ due: false, sentBy: 'push', sentAt: DAY });
    expect(emails).toEqual([]);

    // Once: the same job again sends nothing.
    expect(await pending()).toEqual([]);
    await notices.run(id);
    expect(push.sent).toHaveLength(2);
  });

  test('news whose event is rolled back is not in the inbox', async () => {
    const { notices, items } = await open();
    await expect(
      withTransaction(
        client,
        async (session) => {
          await notices.add(
            { accountId: 'cust-1', template: 'areaOpened@1', params: { pincode: '411001' } },
            session,
          );
          throw new Error('the event failed');
        },
        { clock },
      ),
    ).rejects.toThrow('the event failed');
    expect(await items.countDocuments()).toBe(0);
  });

  test('at night it stays owed, and goes in the morning', async () => {
    const { turnOn, news, only, pending, notices, pushed } = await open();
    await turnOn('phone');
    clock.set(NIGHT);
    const id = await news();
    expect(await pending()).toEqual([]);
    await notices.run(id);
    expect(pushed()).toEqual([]);
    expect((await only()).notice).toMatchObject({ due: true });

    clock.set(new Date('2026-12-04T03:30:00.000Z'));
    expect(await pending()).toEqual([id]);
    await notices.run(id);
    expect(pushed()).toEqual([subscriptionOf('phone').endpoint]);
  });

  test('with no push it goes by email, by day only, under the id of its item', async () => {
    const { news, notices, emails, only } = await open();
    const id = await news();
    await notices.run(id);
    expect(emails).toEqual([
      {
        id,
        line: 'other',
        template: 'areaOpened@1',
        app: 'customer',
        recipient: { kind: 'account', accountId: 'cust-1' },
        params: { pincode: '411001' },
        dayOnly: true,
      },
    ]);
    expect((await only()).notice).toMatchObject({ due: false, sentBy: 'email' });
  });

  test('D-553 rule 9: an app without a push gives its news by email, and no browser is asked for', async () => {
    const { turnOn, notices, items, asked, pushed, emails, pending } = await open();
    await turnOn('phone', 'seller-1');
    clock.set(NIGHT);
    const params = { day: '2026-12-03', sections: 'brand,gst' };
    await withTransaction(
      client,
      (session) =>
        notices.add({ accountId: 'seller-1', template: 'sellerSentBack@1', params }, session),
      { clock },
    );
    const item = await items.findOne({ accountId: 'seller-1' });
    expect(item).toMatchObject({ app: 'seller', read: false, notice: { due: true } });
    expect(await pending()).toEqual([]);

    clock.set(new Date('2026-12-04T03:30:00.000Z'));
    const id = item?._id.toHexString() ?? '';
    expect(await pending()).toEqual([id]);
    await notices.run(id);
    await notices.run(id);
    expect([asked, pushed()]).toEqual([[], []]);
    expect(emails).toEqual([
      {
        id,
        line: 'other',
        template: 'sellerSentBack@1',
        app: 'seller',
        recipient: { kind: 'account', accountId: 'seller-1' },
        params,
        dayOnly: true,
      },
    ]);
  });

  test('SR-074: a browser whose session is over gets nothing, and its subscription goes', async () => {
    const { turnOn, news, notices, over, pushed, subs, emails, asked } = await open();
    await turnOn('phone');
    await turnOn('laptop');
    over.add('ses-phone');
    await notices.run(await news());
    expect(asked).toEqual([['ses-laptop', 'ses-phone']]);
    expect(pushed()).toEqual([subscriptionOf('laptop').endpoint]);
    expect((await subs.find().toArray()).map((sub) => sub.sessionId)).toEqual(['ses-laptop']);

    // The last one signs out too: the next news goes by email.
    over.add('ses-laptop');
    await notices.run(await news());
    expect(pushed()).toHaveLength(1);
    expect(await subs.countDocuments()).toBe(0);
    expect(emails).toHaveLength(1);
  });

  test('SR-074: with identity not answering, no push and no email goes, and the news stays owed', async () => {
    const { turnOn, news, notices, over, pushed, subs, emails, pending } = await open();
    await turnOn('phone');
    over.add('identity is down');
    const id = await news();
    await expect(notices.run(id)).rejects.toThrow('identity does not answer');
    expect(pushed()).toEqual([]);
    expect(emails).toEqual([]);
    expect(await subs.countDocuments()).toBe(1);
    expect(await pending()).toEqual([id]);
  });

  test('AC-NOTIFY-6: a 404 or a 410 takes the subscription away, and the email goes instead', async () => {
    const { turnOn, news, notices, push, subs, emails } = await open();
    await turnOn('phone');
    push.answerNext(subscriptionOf('phone').endpoint, 'gone');
    await notices.run(await news());
    expect(await subs.countDocuments()).toBe(0);
    expect(emails).toHaveLength(1);
  });

  test('a 503 is tried again by the queue, and a browser that has it is not pushed twice', async () => {
    const { turnOn, news, notices, push, pushed, only, emails } = await open();
    await turnOn('phone');
    await turnOn('laptop');
    push.answerNext(subscriptionOf('phone').endpoint, 503);
    const id = await news();
    await expect(notices.run(id)).rejects.toThrow(PushNotSent);
    expect(pushed()).toEqual([subscriptionOf('laptop').endpoint]);
    expect((await only()).notice).toMatchObject({ due: true, tries: 1 });

    await notices.run(id);
    expect(pushed()).toEqual([subscriptionOf('laptop').endpoint, subscriptionOf('phone').endpoint]);
    expect((await only()).notice).toMatchObject({ due: false, sentBy: 'push' });
    expect(emails).toEqual([]);
  });

  test('a push service that never takes it: after the last try the email goes', async () => {
    const { turnOn, news, notices, push, emails, only } = await open();
    await turnOn('phone');
    push.answerNext(subscriptionOf('phone').endpoint, ...Array<number>(JOB_ATTEMPTS).fill(503));
    const id = await news();
    for (let attempt = 1; attempt < JOB_ATTEMPTS; attempt += 1) {
      await expect(notices.run(id)).rejects.toThrow(PushNotSent);
    }
    expect(emails).toEqual([]);
    await notices.run(id);
    expect(emails).toHaveLength(1);
    expect((await only()).notice).toMatchObject({ due: false, sentBy: 'email' });
  });

  test('a push that is refused for good is logged without its endpoint, and the email goes', async () => {
    const { turnOn, news, notices, push, emails, logger } = await open();
    await turnOn('phone');
    push.answerNext(subscriptionOf('phone').endpoint, 403);
    await notices.run(await news());
    expect(emails).toHaveLength(1);
    expect(logger.errors).toHaveLength(1);
    expect(JSON.stringify(logger.errors)).not.toContain('fcm.googleapis.com');
  });

  test('a job with an id that is not an item’s is an error, and one of an item that is gone does nothing', async () => {
    const { notices, emails } = await open();
    await expect(notices.run('not-an-id')).rejects.toThrow(RangeError);
    await notices.run('a'.repeat(24));
    expect(emails).toEqual([]);
  });

  test('SR-074: a browser is of one person at a time, and of its last session', async () => {
    const { devices, subs, turnOn } = await open();
    const first = { accountId: 'cust-1', deviceId: 'dev-shared', sessionId: 'ses-1' };
    await devices.subscribe(first, subscriptionOf('shared'));
    expect(await devices.isOn(first)).toBe(true);
    expect((await subs.findOne({ sessionId: 'ses-1' }))?.expireAt).toEqual(
      new Date(DAY.getTime() + PERSON_PUSH_DAYS * DAY_MS),
    );

    // The same person signs in again: the old session no longer has it, the new one does.
    const again = { ...first, sessionId: 'ses-2' };
    expect(await devices.isOn(again)).toBe(false);
    await devices.subscribe(again, subscriptionOf('shared'));
    expect(await devices.isOn(first)).toBe(false);
    expect(await devices.isOn(again)).toBe(true);

    // Another person on the same browser: only theirs is left.
    const next = { accountId: 'cust-2', deviceId: 'dev-shared', sessionId: 'ses-3' };
    await devices.subscribe(next, subscriptionOf('shared'));
    expect(await devices.isOn(again)).toBe(false);
    expect(await subs.countDocuments()).toBe(1);

    // Two at once leave one.
    await Promise.all([turnOn('twice'), turnOn('twice')]);
    expect(await subs.countDocuments({ deviceId: 'dev-twice' })).toBe(1);

    await devices.forget('ses-3');
    expect(await devices.isOn(next)).toBe(false);
    await devices.unsubscribe({
      accountId: 'cust-1',
      deviceId: 'dev-twice',
      sessionId: 'ses-twice',
    });
    expect(await subs.countDocuments()).toBe(0);
  });

  test("an alert device's subscription is not a person's: neither takes the other's", async () => {
    const { db, devices, turnOn, news, notices, pushed } = await open();
    await db.collection(PUSH_SUBSCRIPTIONS).insertOne({
      kind: 'alert',
      accountId: 'cust-1',
      deviceId: 'dev-phone',
      boxes: ['ops'],
      ...subscriptionOf('phone'),
      createdAt: DAY,
    });
    await turnOn('phone');
    await notices.run(await news());
    expect(pushed()).toHaveLength(1);
    await devices.forget('ses-phone');
    expect(await db.collection(PUSH_SUBSCRIPTIONS).countDocuments({ kind: 'alert' })).toBe(1);
  });
});
