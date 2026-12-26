import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { createOutbox } from '@beautinique/backend-events';
import { createMongoClient, releaseSchema } from '@beautinique/backend-mongo';
import { createServerKit, type Actor, type Grant } from '@beautinique/backend-server-kit';
import { addIstDays, createFakeClock, istDay, istDayStart } from '@beautinique/shared-clock';
import { notifyPermissions, type PermissionDefinition } from '@beautinique/shared-contracts';
import express from 'express';
import type { Db, MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { object, string } from 'zod';

import { createAlerts } from '../src/alerts/alerts.ts';
import { createAlertDays } from '../src/alerts/days.ts';
import { notifyCollections } from '../src/collections.ts';
import { createInbox, DEFAULT_INBOX_DAYS } from '../src/inbox/inbox.ts';
import { INBOX_TEMPLATES, type InboxTemplate } from '../src/inbox/templates.ts';
import { createOtherAlertDevices } from '../src/push/other-devices.ts';
import { createPersonDevices, type PersonPushRecord } from '../src/push/person-devices.ts';
import {
  createAlertDevices,
  PUSH_SUBSCRIPTIONS,
  type AlertDevices,
  type PushSubscriptionRecord,
} from '../src/push/subscriptions.ts';
import { notifyRegistrations } from '../src/routes.ts';
import { NOTIFY_SUBSCRIPTIONS } from '../src/service.ts';
import { holdTtls, integrationRuns, MONGO_PORT, MONGO_URI } from './utils/containers.ts';
import { fakePush, memoryLogger, subscriptionOf } from './utils/fakes.ts';

const runs = await integrationRuns('routes.int.test.ts', [MONGO_PORT]);

// An account item's template for the tests: an order's number only.
const orderTemplate: InboxTemplate = {
  id: 'order@1',
  params: object({ orderNumber: string() }),
  render: ({ params }) => ({
    title: `Order ${String(params['orderNumber'])}`,
    body: 'It is on its way.',
  }),
};
const TEMPLATES = new Map([...INBOX_TEMPLATES, [orderTemplate.id, orderTemplate]]);

const grant = (permission: PermissionDefinition, global = true): Grant => ({
  role: 'test-role',
  permission: permission.name,
  scope: { type: global ? 'global' : 'self' },
});
const OWNER_GRANTS = [
  grant(notifyPermissions.inboxRead, false),
  grant(notifyPermissions.opsInboxRead),
  grant(notifyPermissions.securityInboxRead),
  grant(notifyPermissions.alertDeviceManage),
];
const REMOVER_GRANTS = [...OWNER_GRANTS, grant(notifyPermissions.alertDeviceRemove)];
const FAR_AHEAD = new Date('2027-01-01T00:00:00.000Z').getTime();
const master = (accountId: string, deviceId: string, extra: Partial<Actor> = {}): Actor => ({
  accountId,
  personId: `per-${accountId}`,
  app: 'master',
  sessionId: `ses-${deviceId}`,
  deviceId,
  authenticator: true,
  stepUpUntil: FAR_AHEAD,
  grants: REMOVER_GRANTS,
  ...extra,
});
const ACTORS: Readonly<Record<string, Actor>> = {
  // One account on three devices, and another account, for the other devices with alerts (D-535).
  hereLaptop: master('own-1', 'dev-own-laptop'),
  lostPhone: master('own-1', 'dev-own-phone'),
  oldTablet: master('own-1', 'dev-own-tablet'),
  stranger: master('own-2', 'dev-stranger'),
  // The laptop with no fresh code, and with no permission to remove.
  hereNoCode: master('own-1', 'dev-own-laptop', { stepUpUntil: 1 }),
  hereNoRight: master('own-1', 'dev-own-laptop', { grants: OWNER_GRANTS }),
  owner: {
    accountId: 'owner-1',
    personId: 'per-owner-1',
    app: 'master',
    sessionId: 'ses-owner',
    deviceId: 'dev-owner-phone',
    authenticator: true,
    grants: OWNER_GRANTS,
  },
  ops: {
    accountId: 'ops-1',
    personId: 'per-ops-1',
    app: 'master',
    sessionId: 'ses-ops',
    deviceId: 'dev-ops-laptop',
    authenticator: true,
    grants: [
      grant(notifyPermissions.inboxRead, false),
      grant(notifyPermissions.opsInboxRead),
      grant(notifyPermissions.alertDeviceManage),
    ],
  },
  noBox: {
    accountId: 'staff-1',
    personId: 'per-staff-1',
    app: 'master',
    sessionId: 'ses-staff',
    deviceId: 'dev-staff',
    authenticator: true,
    grants: [grant(notifyPermissions.inboxRead, false), grant(notifyPermissions.alertDeviceManage)],
  },
  noAuthenticator: {
    accountId: 'owner-1',
    personId: 'per-owner-1',
    app: 'master',
    sessionId: 'ses-owner-2',
    deviceId: 'dev-owner-2',
    authenticator: false,
    grants: OWNER_GRANTS,
  },
  customer: {
    accountId: 'cust-1',
    personId: 'per-cust-1',
    app: 'customer',
    sessionId: 'ses-cust',
    deviceId: 'dev-cust',
    authenticator: false,
    grants: [grant(notifyPermissions.inboxRead, false), grant(notifyPermissions.pushManage, false)],
  },
  otherCustomer: {
    accountId: 'cust-2',
    personId: 'per-cust-2',
    app: 'customer',
    sessionId: 'ses-cust-2',
    deviceId: 'dev-cust-2',
    authenticator: false,
    grants: [grant(notifyPermissions.inboxRead, false)],
  },
};

describe.skipIf(!runs)('the routes of notify on the real MongoDB (ST-3, ST-4, D-483)', () => {
  const clock = createFakeClock(new Date('2026-12-03T06:00:00.000Z'));
  const dbName = `bq_test_routes_${randomUUID().slice(0, 8)}`;
  const push = fakePush();
  let client: MongoClient;
  let db: Db;
  let server: Server;
  let base = '';
  let inbox: ReturnType<typeof createInbox>;
  let alerts: ReturnType<typeof createAlerts>;
  let devices: AlertDevices;

  beforeAll(async () => {
    client = createMongoClient({
      uri: MONGO_URI,
      appName: 'bq-test-notify-routes',
      maxPoolSize: 5,
    });
    db = client.db(dbName);
    await releaseSchema(db, notifyCollections, { clock, owner: 'test-routes' });
    // The fake clock's records pass their TTL by the wall clock: only this file takes them.
    await holdTtls(db);
    const logger = memoryLogger();
    inbox = createInbox({
      db,
      clock,
      templates: TEMPLATES,
      days: () => DEFAULT_INBOX_DAYS,
      logger,
    });
    devices = createAlertDevices({
      db,
      clock,
      onLost: (box) => alerts.raise({ kind: 'notify.alertPush.lost', service: 'notify', key: box }),
    });
    alerts = createAlerts({
      db,
      clock,
      devices,
      transport: push.transport,
      queueEmail: () => Promise.resolve('email-1'),
      repeatMinutes: () => 60,
      boxDays: () => 365,
      logger,
    });
    const outbox = createOutbox({
      service: 'notify',
      subscriptions: NOTIFY_SUBSCRIPTIONS,
      clock,
    });
    const kit = createServerKit({
      clock,
      logger,
      actorOf: (request) => {
        const who = request.get('x-test-actor');
        return who === undefined ? undefined : ACTORS[who];
      },
    });
    const app = express();
    app.use(
      kit.router(
        'notify',
        notifyRegistrations({
          kit,
          inbox,
          devices,
          otherDevices: createOtherAlertDevices({ client, db, clock, outbox, devices }),
          personDevices: createPersonDevices({
            db,
            clock,
            liveSessions: (sessionIds) => Promise.resolve(sessionIds),
          }),
          publicKey: push.transport.publicKey,
          testDevice: (accountId, deviceId) => alerts.testDevice(accountId, deviceId),
          alertDays: createAlertDays({ db, clock, devices }),
          clock,
        }),
      ),
    );
    app.use((request, response) => {
      kit.notFound(request, response);
    });
    server = await new Promise<Server>((resolve) => {
      const started = app.listen(0, '127.0.0.1', () => {
        resolve(started);
      });
    });
    base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.dropDatabase();
    await client.close();
  });

  const call = async (
    who: string | null,
    method: string,
    path: string,
    body?: unknown,
    agent?: string,
  ) => {
    const headers: Record<string, string> = {};
    if (agent !== undefined) headers['user-agent'] = agent;
    if (who !== null) headers['x-test-actor'] = who;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const answer = await fetch(`${base}/api/v1/notify${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await answer.text();
    return { status: answer.status, json: text === '' ? undefined : (JSON.parse(text) as never) };
  };

  test('no session is a 401; another app or no authenticator for the boxes is a 403', async () => {
    expect((await call(null, 'GET', '/inbox')).status).toBe(401);
    expect((await call('customer', 'GET', '/ops-inbox')).status).toBe(403);
    expect((await call('noAuthenticator', 'GET', '/ops-inbox')).status).toBe(403);
    expect((await call('noBox', 'GET', '/security-inbox')).status).toBe(403);
    expect((await call('ops', 'GET', '/security-inbox')).status).toBe(403);
  });

  test("a person's own inbox: the newest first by cursor, the unread count, read one, read all; another's item is not there", async () => {
    const ids: string[] = [];
    for (let index = 1; index <= 5; index += 1) {
      clock.advance(1_000);
      ids.push(
        await inbox.addForAccount({
          accountId: 'cust-1',
          app: 'customer',
          template: 'order@1',
          params: { orderNumber: `BQ-100${String(index)}` },
        }),
      );
    }
    await inbox.addForAccount({
      accountId: 'cust-2',
      app: 'customer',
      template: 'order@1',
      params: { orderNumber: 'BQ-2001' },
    });

    const first = await call('customer', 'GET', '/inbox?limit=2');
    expect(first.status).toBe(200);
    const page = first.json as unknown as {
      items: { id: string; title: string; read: boolean }[];
      next: string;
    };
    expect(page.items.map((item) => item.title)).toEqual(['Order BQ-1005', 'Order BQ-1004']);
    expect(page.next).toBe(ids[3]);
    const second = await call('customer', 'GET', `/inbox?limit=2&cursor=${page.next}`);
    expect(
      (second.json as unknown as { items: { title: string }[] }).items.map((item) => item.title),
    ).toEqual(['Order BQ-1003', 'Order BQ-1002']);
    expect((await call('customer', 'GET', '/inbox?limit=51')).status).toBe(400);

    expect((await call('customer', 'GET', '/inbox/unread-count')).json).toEqual({ unread: 5 });
    expect((await call('customer', 'POST', `/inbox/${ids[0] ?? ''}/read`)).status).toBe(204);
    expect((await call('customer', 'GET', '/inbox/unread-count')).json).toEqual({ unread: 4 });

    // SR-033: another person's item is a 404, and stays unread for them.
    const theirs = (await call('otherCustomer', 'GET', '/inbox')).json as unknown as {
      items: { id: string }[];
    };
    expect(
      (await call('customer', 'POST', `/inbox/${theirs.items[0]?.id ?? ''}/read`)).status,
    ).toBe(404);
    expect((await call('otherCustomer', 'GET', '/inbox/unread-count')).json).toEqual({ unread: 1 });
    expect((await call('customer', 'POST', '/inbox/not-an-id/read')).status).toBe(400);

    expect((await call('customer', 'POST', '/inbox/read-all')).status).toBe(204);
    expect((await call('customer', 'GET', '/inbox/unread-count')).json).toEqual({ unread: 0 });
    expect((await call('otherCustomer', 'GET', '/inbox/unread-count')).json).toEqual({ unread: 1 });
  });

  test("D-483: the ops box is shared, and each reader's reads are their own", async () => {
    await alerts.raise({ kind: 'events.deadLetter', service: 'commerce', key: 'a' });
    clock.advance(1_000);
    await alerts.raise({ kind: 'events.jobFailed', service: 'notify', key: 'b' });

    const shown = (await call('owner', 'GET', '/ops-inbox')).json as unknown as {
      items: {
        id: string;
        title: string;
        body: string;
        read: boolean;
        alert: { severity: number; count: number };
      }[];
    };
    expect(shown.items.map((item) => [item.title, item.read, item.alert.severity])).toEqual([
      ['A background job was given up', false, 2],
      ['An event could not be taken and went to the dead letters', false, 2],
    ]);
    expect(shown.items[1]?.body).toBe('From commerce.');
    expect((await call('ops', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 2 });

    // The owner reads one: the Head of Operations still has both unread.
    expect(
      (await call('owner', 'POST', `/ops-inbox/${shown.items[1]?.id ?? ''}/read`)).status,
    ).toBe(204);
    expect(
      (await call('owner', 'POST', `/ops-inbox/${shown.items[1]?.id ?? ''}/read`)).status,
    ).toBe(204);
    expect((await call('owner', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 1 });
    expect((await call('ops', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 2 });

    // Read all, then a new alert: one unread for the owner, three for the other.
    expect((await call('owner', 'POST', '/ops-inbox/read-all')).status).toBe(204);
    expect((await call('owner', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 0 });
    clock.advance(1_000);
    await alerts.raise({ kind: 'events.timerFailed', service: 'logs', key: 'c' });
    expect((await call('owner', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 1 });
    expect((await call('ops', 'GET', '/ops-inbox/unread-count')).json).toEqual({ unread: 3 });
    const after = (await call('owner', 'GET', '/ops-inbox')).json as unknown as {
      items: { read: boolean }[];
    };
    expect(after.items.map((item) => item.read)).toEqual([false, true, true]);

    // D-508: the open ones only; one put right leaves the page, not the box. A person's own inbox
    // has no state to ask for.
    await alerts.resolve({ kind: 'events.jobFailed', service: 'notify', key: 'b' });
    const open = (await call('owner', 'GET', '/ops-inbox?state=open')).json as unknown as {
      items: { title: string; alert: { resolvedAt: string | null } }[];
    };
    expect(open.items).toHaveLength(2);
    expect(open.items.map((item) => item.title)).not.toContain('A background job was given up');
    expect(open.items[1]?.title).toBe('An event could not be taken and went to the dead letters');
    expect(open.items.every((item) => item.alert.resolvedAt === null)).toBe(true);
    expect((await call('owner', 'GET', '/ops-inbox')).json).toMatchObject({
      items: [{}, {}, {}],
    });
    expect((await call('owner', 'GET', '/ops-inbox?state=resolved')).status).toBe(400);
    expect((await call('customer', 'GET', '/inbox?state=open')).status).toBe(400);

    // D-510: a note (a day's summary) is in the box and unread, never among the open ones.
    clock.advance(1_000);
    await alerts.raise({ kind: 'logs.day.summary', service: 'logs', key: '2026-12-14' });
    const withNote = (await call('owner', 'GET', '/ops-inbox?state=open')).json as unknown as {
      items: { title: string }[];
    };
    expect(withNote.items.map((item) => item.title)).toEqual(open.items.map((item) => item.title));
    expect((await call('owner', 'GET', '/ops-inbox')).json).toMatchObject({
      items: [
        { title: "A day's summary of the server's measures and errors", read: false },
        {},
        {},
        {},
      ],
    });

    // An item of the security box is not in the ops box: who reads only the ops box cannot mark it read.
    await alerts.raise({ kind: 'identity.session.reused', service: 'identity', key: 'd' });
    const security = await db.collection('inbox').findOne({ box: 'security' });
    expect(security).not.toBeNull();
    const id = security?._id.toHexString() ?? '';
    expect((await call('ops', 'POST', `/ops-inbox/${id}/read`)).status).toBe(404);

    // After a rollback a box may have a kind of the later release: it opens, with that item in it.
    await db
      .collection('inbox')
      .updateOne({ box: 'security' }, { $set: { 'alert.kind': 'identity.later.kind' } });
    for (const query of ['', '?state=open']) {
      const box = await call('owner', 'GET', `/security-inbox${query}`);
      expect(box.status).toBe(200);
      expect(box.json).toMatchObject({
        items: [
          {
            title: 'An alert of another version of the server: identity.later.kind',
            body: 'From identity.',
            alert: { severity: 1 },
          },
        ],
      });
    }
  });

  test("SR-101: this device's alert subscription, bound to the session's device and the boxes its account reads", async () => {
    const empty = await call('owner', 'GET', '/alert-device');
    expect(empty.json).toEqual({ publicKey: push.transport.publicKey, device: null });

    const body = {
      endpoint: subscriptionOf('x').endpoint,
      keys: { p256dh: subscriptionOf('x').p256dh, auth: subscriptionOf('x').auth },
    };
    expect((await call('owner', 'PUT', '/alert-device', body)).status).toBe(204);
    expect((await call('ops', 'PUT', '/alert-device', body)).status).toBe(204);
    expect((await call('owner', 'GET', '/alert-device')).json).toMatchObject({
      device: { boxes: ['ops', 'security'], lastTestAt: null, lastTestOk: null },
    });
    expect((await call('ops', 'GET', '/alert-device')).json).toMatchObject({
      device: { boxes: ['ops'] },
    });
    const stored = await db
      .collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS)
      .find({}, { sort: { accountId: 1 } })
      .toArray();
    expect(stored.map((sub) => [sub.accountId, sub.deviceId])).toEqual([
      ['ops-1', 'dev-ops-laptop'],
      ['owner-1', 'dev-owner-phone'],
    ]);

    // No box to read is a 403; a host that is no push service, an id from the client or a bad key is a 400.
    expect((await call('noBox', 'PUT', '/alert-device', body)).status).toBe(403);
    for (const bad of [
      { ...body, endpoint: 'https://evil.example.com/push' },
      { ...body, deviceId: 'dev-other' },
      { ...body, keys: { ...body.keys, auth: 'short' } },
    ]) {
      expect((await call('owner', 'PUT', '/alert-device', bad)).status).toBe(400);
    }

    // D-508: "Send test push" goes to this device now and keeps whether it went; a device the
    // push service refuses keeps that it did not; no device is a 409.
    const sentBefore = push.sent.length;
    const tested = await call('owner', 'POST', '/alert-device/test');
    expect(tested.status).toBe(200);
    expect(tested.json).toMatchObject({
      device: {
        boxes: ['ops', 'security'],
        lastTestAt: clock.now().toISOString(),
        lastTestOk: true,
      },
    });
    expect(push.sent.slice(sentBefore).map((one) => one.endpoint)).toEqual([body.endpoint]);
    push.answerNext(body.endpoint, 403);
    expect((await call('ops', 'POST', '/alert-device/test')).json).toMatchObject({
      device: { lastTestOk: false },
    });
    expect(await call('noBox', 'POST', '/alert-device/test')).toMatchObject({
      status: 409,
      json: { error: { code: 'NOTIFY_NO_ALERT_DEVICE' } },
    });

    // "Alerts off": the owner's device goes, and the security box has no device left (a grave alert).
    expect((await call('owner', 'DELETE', '/alert-device')).status).toBe(204);
    expect((await call('owner', 'GET', '/alert-device')).json).toMatchObject({ device: null });
    expect(
      await db
        .collection('inbox')
        .countDocuments({ 'alert.fingerprint': 'notify.alertPush.lost|notify|security' }),
    ).toBe(1);
    expect(
      await db
        .collection('inbox')
        .countDocuments({ 'alert.fingerprint': 'notify.alertPush.lost|notify|ops' }),
    ).toBe(0);
  });

  test("SR-074, AC-NOTIFY-6: a customer's own news by push, bound to the session that asks", async () => {
    expect((await call('customer', 'GET', '/push')).json).toEqual({
      publicKey: push.transport.publicKey,
      on: false,
    });
    const { endpoint, p256dh, auth } = subscriptionOf('cust');
    const body = { endpoint, keys: { p256dh, auth } };
    expect((await call('customer', 'PUT', '/push', body)).status).toBe(204);
    expect((await call('customer', 'GET', '/push')).json).toMatchObject({ on: true });
    const stored = await db
      .collection<PersonPushRecord>(PUSH_SUBSCRIPTIONS)
      .find({ kind: 'session' })
      .toArray();
    expect(stored.map((sub) => [sub.accountId, sub.sessionId, sub.deviceId])).toEqual([
      ['cust-1', 'ses-cust', 'dev-cust'],
    ]);

    // A host that is no push service, and a session's id from the client, are a 400.
    for (const bad of [
      { ...body, endpoint: 'https://evil.example.com/push' },
      { ...body, sessionId: 'ses-other' },
    ]) {
      expect((await call('customer', 'PUT', '/push', bad)).status).toBe(400);
    }
    // No session, no permission, and another app.
    expect((await call(null, 'PUT', '/push', body)).status).toBe(401);
    expect((await call('otherCustomer', 'PUT', '/push', body)).status).toBe(403);
    expect((await call('owner', 'GET', '/push')).status).toBe(403);

    expect((await call('customer', 'DELETE', '/push')).status).toBe(204);
    expect((await call('customer', 'GET', '/push')).json).toMatchObject({ on: false });
  });

  test('AC-NOTIFY-9, SR-101: another device’s alerts are turned off from here with a fresh code, by its account only', async () => {
    const lost = { 'alert.fingerprint': 'notify.alertPush.lost|notify|ops' };
    const bodyOf = (name: string) => {
      const { endpoint, p256dh, auth } = subscriptionOf(name);
      return { endpoint, keys: { p256dh, auth } };
    };
    const on = async (who: string, agent?: string) =>
      (await call(who, 'PUT', '/alert-device', bodyOf(who), agent)).status;
    const started = clock.now();
    expect(await on('oldTablet')).toBe(204);
    clock.advance(60_000);
    expect(
      await on('lostPhone', 'Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131.0 Mobile'),
    ).toBe(204);
    expect(await on('stranger')).toBe(204);
    // One turned on before the browser's name was kept.
    await db
      .collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS)
      .updateOne({ deviceId: 'dev-own-tablet' }, { $unset: { browser: '' } });
    expect((await call('lostPhone', 'POST', '/alert-device/test')).status).toBe(200);

    const list = async (who: string) => {
      const answer = await call(who, 'GET', '/alert-devices');
      expect(answer.status).toBe(200);
      return (answer.json as unknown as { devices: Record<string, unknown>[] }).devices;
    };
    // This device gets none itself, and still sees the others: the newest first, no endpoint.
    const others = await list('hereLaptop');
    expect(others).toEqual([
      {
        id: expect.any(String) as string,
        browser: 'Chrome on Android',
        createdAt: clock.now().toISOString(),
        lastTestAt: clock.now().toISOString(),
        lastTestOk: true,
      },
      {
        id: expect.any(String) as string,
        browser: 'A browser',
        createdAt: started.toISOString(),
        lastTestAt: null,
        lastTestOk: null,
      },
    ]);
    const [phone, tablet] = others.map((device) => String(device['id'])) as [string, string];
    // The phone's own is not on its own list.
    expect((await list('lostPhone')).map((device) => device['id'])).toEqual([tablet]);

    const remove = (who: string | null, id: string) =>
      call(who, 'DELETE', `/alert-devices/${id}`, undefined, 'Test Browser/1');
    expect((await remove(null, phone)).status).toBe(401);
    expect(await remove('hereNoCode', phone)).toMatchObject({
      status: 403,
      json: { error: { code: 'STEP_UP_REQUIRED' } },
    });
    expect((await remove('hereNoRight', phone)).status).toBe(403);
    expect((await remove('stranger', phone)).status).toBe(404);
    expect((await remove('lostPhone', phone)).status).toBe(404);
    expect((await remove('hereLaptop', 'a'.repeat(24))).status).toBe(404);
    expect((await remove('hereLaptop', 'x')).status).toBe(400);
    expect(await list('hereLaptop')).toHaveLength(2);

    expect((await remove('hereLaptop', phone)).status).toBe(204);
    expect((await remove('hereLaptop', phone)).status).toBe(404);
    expect((await list('hereLaptop')).map((device) => device['id'])).toEqual([tablet]);
    // The phone itself now has its alerts off.
    expect((await call('lostPhone', 'GET', '/alert-device')).json).toMatchObject({ device: null });
    // One audit event, with who and what, and never the push address.
    const events = await db
      .collection<{ type: string; payload: string }>('outbox')
      .find({ type: 'notify.audit.recorded' })
      .toArray();
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).not.toContain('https://');
    expect(JSON.parse(events[0]?.payload ?? '')).toMatchObject({
      data: {
        action: 'notify.alertDevice.removed',
        actor: { accountId: 'own-1', role: 'test-role', app: 'master' },
        target: { type: 'alertDevice', id: phone },
        changes: [{ field: 'browser', shown: true, before: 'Chrome on Android', after: null }],
        result: 'succeeded',
        browser: 'Test Browser/1',
      },
    });

    // The last device of the boxes, removed from another: the grave alert of a lost push.
    const before = await db.collection('inbox').countDocuments(lost);
    await db
      .collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS)
      .deleteMany({ accountId: { $ne: 'own-1' } });
    expect((await remove('hereLaptop', tablet)).status).toBe(204);
    expect(await db.collection('inbox').countDocuments(lost)).toBe(before + 1);
    expect(await list('hereLaptop')).toEqual([]);
  });

  test("D-526: the last 7 days: each day's summaries in their boxes and its daily test pushes; audit's only for whoever reads the security box", async () => {
    await db.collection(PUSH_SUBSCRIPTIONS).deleteMany({});
    const today = istDay(clock.now());
    const day = (back: number) => addIstDays(today, -back);
    for (const back of [1, 2, 4, 5, 6, 7, 8])
      await alerts.raise({ kind: 'logs.day.summary', service: 'logs', key: day(back) });
    for (const back of [1, 2])
      await alerts.raise({ kind: 'audit.day.summary', service: 'audit', key: day(back) });
    // Today's summary is not of a whole day yet, and another kind keyed by a day is not a summary.
    await alerts.raise({ kind: 'logs.day.summary', service: 'logs', key: today });
    await alerts.raise({ kind: 'logs.ops.threshold', service: 'logs', key: day(3) });
    const longAgo = new Date(clock.now().getTime() - 30 * 86_400_000);
    // The laptop subscribed two days ago at noon: its first owed push is the next day's.
    const noon = new Date(istDayStart(day(2)).getTime() + 12 * 3_600_000);
    const device = (deviceId: string, since: Date, testDays: { day: string; ok: boolean }[]) => ({
      kind: 'alert',
      accountId: 'owner-1',
      deviceId,
      boxes: ['ops', 'security'],
      ...subscriptionOf(deviceId),
      createdAt: since,
      updatedAt: since,
      testDays,
    });
    await db.collection(PUSH_SUBSCRIPTIONS).insertMany([
      device('dev-phone', longAgo, [
        { day: day(7), ok: true },
        { day: day(6), ok: true },
        { day: day(5), ok: true },
        // Refused, then taken later the same day: the later one counts.
        { day: day(3), ok: false },
        { day: day(3), ok: true },
        { day: day(2), ok: false },
        { day: day(1), ok: true },
      ]),
      device('dev-laptop', noon, [{ day: day(1), ok: true }]),
    ]);

    const owner = await call('owner', 'GET', '/alert-days');
    expect(owner.status).toBe(200);
    expect(owner.json).toEqual({
      days: [
        { day: day(1), logsSummary: true, auditSummary: true, devices: 2, pushed: 2 },
        { day: day(2), logsSummary: true, auditSummary: true, devices: 1, pushed: 0 },
        { day: day(3), logsSummary: false, auditSummary: false, devices: 1, pushed: 1 },
        { day: day(4), logsSummary: true, auditSummary: false, devices: 1, pushed: 0 },
        { day: day(5), logsSummary: true, auditSummary: false, devices: 1, pushed: 1 },
        { day: day(6), logsSummary: true, auditSummary: false, devices: 1, pushed: 1 },
        { day: day(7), logsSummary: true, auditSummary: false, devices: 1, pushed: 1 },
      ],
    });

    // The Head of Operations reads the ops box only: no word of the security box's summaries.
    const ops = await call('ops', 'GET', '/alert-days');
    expect(ops.status).toBe(200);
    expect(ops.json).toMatchObject({
      days: Array.from({ length: 7 }, () => ({ auditSummary: null })),
    });
    for (const who of ['noBox', 'noAuthenticator', 'customer'])
      expect((await call(who, 'GET', '/alert-days')).status, who).toBe(403);
    expect((await call(null, 'GET', '/alert-days')).status).toBe(401);
  });
});
