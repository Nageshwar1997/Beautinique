import { describe, expect, it } from 'vitest';

import {
  ALERT_DAYS,
  ALERT_STATES,
  AUDIT_PRODUCERS,
  alertDaysSchema,
  alertDeviceSchema,
  APPS,
  buildOpenApi,
  buildRouteManifest,
  inboxItemSchema,
  inboxPageSchema,
  isAllowedPushEndpoint,
  notifyAuditActions,
  notifyErrors,
  NOTIFY_ROUTES,
  notifyPermissions,
  notifyRoutes,
  otherAlertDeviceSchema,
  otherAlertDevicesSchema,
  unreadCountSchema,
} from '../src/index.ts';

const messages = (
  schema: { safeParse(value: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues.map((issue) => issue.message);

const P256DH = `B${'A'.repeat(86)}`;
const AUTH = 'A'.repeat(22);

describe('isAllowedPushEndpoint (SR-072, D-482)', () => {
  it('takes https on its own port at a browser push service', () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/QH4',
      'https://wns2-db5p.notify.windows.com/w/?token=abc',
    ])
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(true);
  });

  it('refuses another scheme, a port, a user, another host, a look-alike and what is not a URL', () => {
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://user:pass@fcm.googleapis.com/fcm/send/abc',
      'https://user@fcm.googleapis.com/fcm/send/abc',
      'https://:pass@fcm.googleapis.com/fcm/send/abc',
      'https://127.0.0.1/push',
      'https://fcm.googleapis.com.evil.test/abc',
      'https://notify.windows.com/w',
      'https://a.b.notify.windows.com/w',
      'https://wns2.notify.windows.com.evil.test/w',
      'not a url',
    ])
      expect(isAllowedPushEndpoint(endpoint), endpoint).toBe(false);
  });
});

describe("notify's routes (D-483)", () => {
  it('make one manifest and one OpenAPI document: no two at one place', () => {
    const manifest = buildRouteManifest(NOTIFY_ROUTES);
    expect(manifest).toHaveLength(22);
    expect(new Set(NOTIFY_ROUTES.map((route) => route.id)).size).toBe(22);
    expect(Object.keys(buildOpenApi(NOTIFY_ROUTES, { title: 't', version: '1' }).paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/notify/inbox',
        '/api/v1/notify/ops-inbox/{id}/read',
        '/api/v1/notify/alert-device',
      ]),
    );
  });

  it('CR-12: the routes, each group of them and the list cannot be changed, as those of identity', () => {
    expect(Object.isFrozen(notifyRoutes)).toBe(true);
    for (const [name, group] of Object.entries(notifyRoutes)) {
      expect(Object.isFrozen(group), name).toBe(true);
    }
    expect(Object.isFrozen(NOTIFY_ROUTES)).toBe(true);
    for (const route of NOTIFY_ROUTES) expect(Object.isFrozen(route), route.id).toBe(true);
  });

  it('each route has its method, its path and a sentence for a summary', () => {
    expect(NOTIFY_ROUTES.map((route) => `${route.method} ${route.path}`)).toEqual(
      ['inbox', 'ops-inbox', 'security-inbox']
        .flatMap((box) => [
          `GET /api/v1/notify/${box}`,
          `GET /api/v1/notify/${box}/unread-count`,
          `POST /api/v1/notify/${box}/:id/read`,
          `POST /api/v1/notify/${box}/read-all`,
        ])
        .concat([
          'GET /api/v1/notify/push',
          'PUT /api/v1/notify/push',
          'DELETE /api/v1/notify/push',
          'GET /api/v1/notify/alert-device',
          'PUT /api/v1/notify/alert-device',
          'POST /api/v1/notify/alert-device/test',
          'DELETE /api/v1/notify/alert-device',
          'GET /api/v1/notify/alert-devices',
          'DELETE /api/v1/notify/alert-devices/:id',
          'GET /api/v1/notify/alert-days',
        ]),
    );
    for (const route of NOTIFY_ROUTES) expect(route.summary, route.id).toMatch(/^[A-Z].+\.$/);
  });

  it('a page of an alert box may ask for the open alerts only; a person’s own inbox may not (D-508)', () => {
    for (const box of [notifyRoutes.opsInbox, notifyRoutes.securityInbox]) {
      expect(box.list.query.parse({ state: 'open' })).toEqual({ state: 'open' });
      expect(messages(box.list.query, { state: 'resolved' })).toEqual(['state is open.']);
    }
    expect(ALERT_STATES).toEqual(['open']);
    expect(notifyRoutes.inbox.list.query.safeParse({ state: 'open' }).success).toBe(false);
  });

  it('the test push: this device, a small limit, and 409 when the device gets no alerts (D-508)', () => {
    const { test } = notifyRoutes.alertDevice;
    expect(test).toMatchObject({
      id: 'notify.alert_device.test',
      apps: ['master'],
      permission: notifyPermissions.alertDeviceManage,
      rateLimit: 'push-test',
      errors: { NOTIFY_NO_ALERT_DEVICE: 409 },
      response: alertDeviceSchema,
    });
    expect(notifyErrors).toEqual({ NOTIFY_NO_ALERT_DEVICE: 409 });
    expect(test.body).toBeUndefined();
  });

  it('the permissions: a person reads their own inbox; the boxes and the device need the authenticator', () => {
    const owner = { scope: 'global', authenticator: true, stepUp: false, subRoleAllowed: false };
    expect(notifyPermissions).toEqual({
      inboxRead: {
        name: 'notify.inbox.read',
        scope: 'self',
        authenticator: false,
        stepUp: false,
        subRoleAllowed: true,
      },
      opsInboxRead: { name: 'notify.ops_inbox.read', ...owner },
      securityInboxRead: { name: 'notify.security_inbox.read', ...owner },
      // A person's own news on the browser they are signed in on (SR-074, D-541 rule 2).
      pushManage: { name: 'notify.push.manage', ...owner, scope: 'self', authenticator: false },
      alertDeviceManage: { name: 'notify.alert_device.manage', ...owner },
      // Another device's alerts (D-535): with a fresh code.
      alertDeviceRemove: { name: 'notify.alert_device.remove', ...owner, stepUp: true },
      // Its settings from Master (D-522): with a fresh code.
      settingsChange: { name: 'notify.settings.change', ...owner, stepUp: true },
    });
  });

  it('notify is a producer of the audit: a setting shows its value, a removed device its browser (D-522, D-535)', () => {
    expect(notifyAuditActions.event.type).toBe('notify.audit.recorded');
    expect(
      [...notifyAuditActions.actions.values()].map((action) => [action.id, [...action.shown]]),
    ).toEqual([
      ['notify.alertDevice.removed', ['browser']],
      ['notify.setting.changed', ['value', 'usesDefault']],
    ]);
    expect(AUDIT_PRODUCERS).toContain(notifyAuditActions);
  });

  it('a person reads their own inbox in every app; the boxes and the alert device only in Master', () => {
    expect(notifyRoutes.inbox.list.apps).toEqual(APPS);
    expect(notifyRoutes.inbox.list.permission).toBe(notifyPermissions.inboxRead);
    for (const route of [
      ...Object.values(notifyRoutes.opsInbox),
      ...Object.values(notifyRoutes.securityInbox),
      ...Object.values(notifyRoutes.alertDevice),
      notifyRoutes.alertDays,
    ])
      expect(route.apps, route.id).toEqual(['master']);
    expect(notifyRoutes.opsInbox.markRead.permission).toBe(notifyPermissions.opsInboxRead);
    expect(notifyRoutes.securityInbox.markAllRead.permission).toBe(
      notifyPermissions.securityInboxRead,
    );
    expect(notifyPermissions.securityInboxRead).toMatchObject({
      scope: 'global',
      authenticator: true,
      subRoleAllowed: false,
    });
  });

  it('a page query and an item id say what is wrong', () => {
    const query = notifyRoutes.inbox.list.query;
    expect(messages(query, {})).toBeUndefined();
    expect(messages(query, { cursor: 'a'.repeat(24), limit: 50 })).toBeUndefined();
    expect(messages(query, { limit: 0 })).toEqual(['limit is 1 or more.']);
    expect(messages(query, { limit: 51 })).toEqual(['limit is 50 or less.']);
    expect(messages(query, { cursor: 'zz' })).toEqual(['cursor is the next of the page before.']);
    for (const cursor of [`${'a'.repeat(24)}z`, `z${'a'.repeat(24)}`])
      expect(messages(query, { cursor }), cursor).toEqual([
        'cursor is the next of the page before.',
      ]);
    expect(messages(query, { cursor: 5 })).toEqual(['cursor is text.']);
    expect(messages(query, { limit: 'ten' })).toEqual(['limit is a whole number.']);
    const params = notifyRoutes.opsInbox.markRead.params;
    expect(messages(params, { id: 'x' })).toEqual(['id is the id of an inbox item.']);
    expect(messages(params, { id: `${'a'.repeat(24)}0` })).toEqual([
      'id is the id of an inbox item.',
    ]);
    expect(messages(params, {})).toEqual(['id is required.']);
  });

  it('a mark-read answer has no body', () => {
    expect(notifyRoutes.inbox.markRead.status).toBe(204);
    expect(messages(notifyRoutes.inbox.markRead.response, undefined)).toBeUndefined();
    expect(messages(notifyRoutes.inbox.markAllRead.response, {})).toEqual([
      'The answer has no body.',
    ]);
  });

  it('the unread count is a whole number, 0 or more', () => {
    expect(messages(unreadCountSchema, { unread: 0 })).toBeUndefined();
    expect(messages(unreadCountSchema, { unread: 7 })).toBeUndefined();
    expect(unreadCountSchema.safeParse({ unread: -1 }).success).toBe(false);
    expect(unreadCountSchema.safeParse({}).success).toBe(false);
  });

  it('a subscription is kept only for a push service, with keys of the right size', () => {
    const body = notifyRoutes.alertDevice.subscribe.body;
    const good = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: P256DH, auth: AUTH },
    };
    expect(messages(body, good)).toBeUndefined();
    expect(messages(body, { ...good, endpoint: 'https://169.254.169.254/latest' })).toEqual([
      'endpoint is an https address of a browser push service.',
    ]);
    expect(
      messages(body, { ...good, endpoint: `https://fcm.googleapis.com/${'a'.repeat(1024)}` }),
    ).toContain('endpoint is 1024 characters or less.');
    expect(messages(body, { ...good, keys: { p256dh: `C${'A'.repeat(86)}`, auth: AUTH } })).toEqual(
      ['keys.p256dh is a P-256 public key in base64url.'],
    );
    expect(messages(body, { ...good, keys: { p256dh: P256DH, auth: 'short' } })).toEqual([
      'keys.auth is 16 bytes in base64url.',
    ]);
    expect(messages(body, { ...good, keys: { p256dh: P256DH, auth: AUTH, extra: 1 } })).toEqual([
      'keys is { p256dh, auth } and nothing else.',
    ]);
    for (const p256dh of [`A${P256DH}`, `${P256DH}A`])
      expect(messages(body, { ...good, keys: { p256dh, auth: AUTH } }), p256dh).toEqual([
        'keys.p256dh is a P-256 public key in base64url.',
      ]);
    expect(messages(body, { ...good, keys: { p256dh: P256DH, auth: `${AUTH}A` } })).toEqual([
      'keys.auth is 16 bytes in base64url.',
    ]);
    expect(messages(body, { keys: good.keys })).toEqual(['endpoint is required.']);
    expect(messages(body, { ...good, keys: { auth: AUTH } })).toEqual(['keys.p256dh is required.']);
    expect(messages(body, { ...good, keys: { p256dh: P256DH } })).toEqual([
      'keys.auth is required.',
    ]);
  });

  it("the alert device: the key to subscribe with, and this device's subscription or null", () => {
    const device = {
      boxes: ['ops', 'security'],
      createdAt: '2026-12-03T00:00:00.000Z',
      lastTestAt: null,
      lastTestOk: null,
    };
    expect(messages(alertDeviceSchema, { publicKey: 'B', device: null })).toBeUndefined();
    expect(messages(alertDeviceSchema, { publicKey: 'B', device })).toBeUndefined();
    expect(
      messages(alertDeviceSchema, {
        publicKey: 'B',
        device: { ...device, lastTestAt: device.createdAt, lastTestOk: true },
      }),
    ).toBeUndefined();
    expect(
      messages(alertDeviceSchema, { publicKey: 'B', device: { ...device, createdAt: 'x' } }),
    ).toEqual(['createdAt is an ISO date and time in UTC.']);
    expect(
      messages(alertDeviceSchema, { publicKey: 'B', device: { ...device, lastTestAt: 'x' } }),
    ).toEqual(['lastTestAt is an ISO date and time in UTC.']);
    expect(alertDeviceSchema.safeParse({ device: null }).success).toBe(false);
    expect(alertDeviceSchema.safeParse({ publicKey: 'B', device: { boxes: [] } }).success).toBe(
      false,
    );
  });

  it('SR-101, D-535: the other devices with alerts, never their endpoint; removing one takes a fresh code', () => {
    const { others, remove } = notifyRoutes.alertDevice;
    const id = 'a'.repeat(24);
    const device = {
      id,
      browser: 'Chrome on Android',
      createdAt: '2026-12-15T09:00:00.000Z',
      lastTestAt: '2026-12-22T03:30:00.000Z',
      lastTestOk: true,
    };
    expect(others.permission).toBe(notifyPermissions.alertDeviceManage);
    expect(others.response).toBe(otherAlertDevicesSchema);
    expect(messages(otherAlertDevicesSchema, { devices: [device] })).toBeUndefined();
    expect(
      messages(otherAlertDevicesSchema, {
        devices: [{ ...device, lastTestAt: null, lastTestOk: null }],
      }),
    ).toBeUndefined();
    for (const wrong of [
      { ...device, endpoint: 'https://fcm.googleapis.com/fcm/send/abc' },
      { ...device, id: 'x' },
      { ...device, id: `${id}0` },
      { ...device, id: `0${id}` },
      { ...device, browser: null },
      { ...device, createdAt: null },
      { ...device, lastTestAt: 'x' },
      { ...device, lastTestOk: 'yes' },
    ])
      expect(otherAlertDeviceSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    for (const time of ['createdAt', 'lastTestAt'])
      expect(messages(otherAlertDeviceSchema, { ...device, [time]: 'x' }), time).toEqual([
        `${time} is an ISO date and time in UTC.`,
      ]);
    expect(otherAlertDevicesSchema.safeParse({}).success).toBe(false);

    expect(remove.permission).toBe(notifyPermissions.alertDeviceRemove);
    expect(remove.stepUp).toBe(true);
    expect(remove.status).toBe(204);
    expect(messages(remove.params, { id })).toBeUndefined();
    for (const wrong of ['x', `${id}0`, `0${id}`])
      expect(messages(remove.params, { id: wrong }), wrong).toEqual([
        'id is an alert device’s id.',
      ]);
    expect(messages(remove.params, {})).toEqual(['id is required.']);
    expect(messages(remove.response, undefined)).toBeUndefined();
  });

  it('the last 7 days of the alerts: whoever reads the ops box, 7 days each with its summaries and pushes (D-526)', () => {
    expect(notifyRoutes.alertDays).toMatchObject({
      id: 'notify.alert_days.get',
      method: 'GET',
      apps: ['master'],
      permission: notifyPermissions.opsInboxRead,
      rateLimit: 'read',
      response: alertDaysSchema,
    });
    expect(ALERT_DAYS).toBe(7);
    const day = { day: '2026-12-19', logsSummary: true, auditSummary: null, devices: 2, pushed: 1 };
    const days = Array.from({ length: ALERT_DAYS }, () => day);
    expect(messages(alertDaysSchema, { days })).toBeUndefined();
    expect(messages(alertDaysSchema, { days: [...days, day] })).toBeDefined();
    expect(messages(alertDaysSchema, { days: days.slice(1) })).toBeDefined();
    // Only a whole day: nothing before it and nothing after it.
    for (const wrong of ['19-12-2026', 'x2026-12-19', '2026-12-19x'])
      expect(
        messages(alertDaysSchema, { days: [{ ...day, day: wrong }, ...days.slice(1)] }),
        wrong,
      ).toEqual(['day is an IST day, YYYY-MM-DD.']);
    expect(
      alertDaysSchema.safeParse({ days: [{ ...day, pushed: -1 }, ...days.slice(1)] }).success,
    ).toBe(false);
    expect(
      alertDaysSchema.safeParse({ days: [{ ...day, extra: 1 }, ...days.slice(1)] }).success,
    ).toBe(false);
  });

  it('a page has at most 50 items, each with its alert or null', () => {
    const item = {
      id: 'a'.repeat(24),
      title: 'T',
      body: 'B',
      createdAt: '2026-12-03T00:00:00.000Z',
      read: false,
      alert: null,
      place: null,
    };
    expect(messages(inboxPageSchema, { items: [item], next: null })).toBeUndefined();
    expect(inboxPageSchema.safeParse({ items: Array(51).fill(item), next: null }).success).toBe(
      false,
    );
    expect(
      inboxPageSchema.safeParse({
        items: [
          { ...item, alert: { severity: 4, count: 1, lastAt: item.createdAt, resolvedAt: null } },
        ],
        next: null,
      }).success,
    ).toBe(false);
  });

  it('an item of an alert box has its severity, its count, when it came last and when it was put right', () => {
    const alert = { severity: 1, count: 3, lastAt: '2026-12-03T01:00:00.000Z', resolvedAt: null };
    const item = {
      id: 'a'.repeat(24),
      title: 'T',
      body: 'B',
      createdAt: '2026-12-03T00:00:00.000Z',
      read: true,
      alert,
      place: null,
    };
    for (const severity of [1, 2, 3])
      expect(messages(inboxItemSchema, { ...item, alert: { ...alert, severity } })).toBeUndefined();
    expect(
      messages(inboxItemSchema, { ...item, alert: { ...alert, resolvedAt: alert.lastAt } }),
    ).toBeUndefined();
    expect(inboxItemSchema.safeParse({ ...item, alert: { ...alert, count: 0 } }).success).toBe(
      false,
    );
    expect(messages(inboxItemSchema, { ...item, createdAt: '2026-12-03' })).toEqual([
      'createdAt is an ISO date and time in UTC.',
    ]);
    expect(messages(inboxItemSchema, { ...item, alert: { ...alert, lastAt: 'x' } })).toEqual([
      'lastAt is an ISO date and time in UTC.',
    ]);
    expect(messages(inboxItemSchema, { ...item, alert: { ...alert, resolvedAt: 'x' } })).toEqual([
      'resolvedAt is an ISO date and time in UTC.',
    ]);
  });

  it('D-549: an item about a place has the place whose page has it, and when it was put right', () => {
    const item = {
      id: 'a'.repeat(24),
      title: 'Haveli hub is short of staff',
      body: 'Delivery Partner 1/2.',
      createdAt: '2026-12-28T06:00:00.000Z',
      read: false,
      alert: null,
      place: { level: 'subDistrict', code: 4185, resolvedAt: null },
    };
    expect(messages(inboxItemSchema, item)).toBeUndefined();
    // An item with no place says so: a missing one is a bug of the server (D-549 rule 2).
    const missing = Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'place'));
    expect(messages(inboxItemSchema, missing)).toBeDefined();
    expect(
      messages(inboxItemSchema, {
        ...item,
        place: { level: 'district', code: 490, resolvedAt: item.createdAt },
      }),
    ).toBeUndefined();
    expect(
      messages(inboxItemSchema, { ...item, place: { ...item.place, resolvedAt: 'x' } }),
    ).toEqual(['resolvedAt is an ISO date and time in UTC.']);
    for (const place of [
      { ...item.place, level: 'hub' },
      { ...item.place, code: 0 },
      { ...item.place, siteId: 'a'.repeat(24) },
    ]) {
      expect(inboxItemSchema.safeParse({ ...item, place }).success, JSON.stringify(place)).toBe(
        false,
      );
    }
  });
});
