// The routes and permissions of the notify service (docs/tasks/07-notify/TASK.md §6, D-482, D-483):
// a person's own inbox in every app, the owner's ops and security boxes in the Master app, and the
// device that gets the owner's alerts by browser push.
import {
  array,
  boolean,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  undefined as nothing,
  union,
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { APPS, type App } from '../constants/apps.ts';
import { defineErrors } from '../error-codes.ts';
import { definePermission, type PermissionDefinition } from '../permission.ts';
import { defineRoute } from '../route.ts';
import { AREA_LEVELS } from './logistics.ts';

/** A person reads their own inbox, in any app. */
const inboxRead = definePermission({
  name: 'notify.inbox.read',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

/** The owner's ops box: the owner and the Head of Operations (D-142 rule 6, D-483). */
const opsInboxRead = definePermission({
  name: 'notify.ops_inbox.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The owner's security box (SR-078, D-483). */
const securityInboxRead = definePermission({
  name: 'notify.security_inbox.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** This device gets the alerts of the boxes its account reads, by browser push (SR-101, D-401). */
const alertDeviceManage = definePermission({
  name: 'notify.alert_device.manage',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * A person's own news by browser push, on the browser they are signed in on (SR-074, D-541 rule 2):
 * the subscription is bound to the session, and goes with it.
 */
const pushManage = definePermission({
  name: 'notify.push.manage',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * Turning off the alerts of another device of the account, such as a lost phone (SR-101, D-535):
 * with a fresh step-up, so a stolen session cannot silence the owner's own devices.
 */
const alertDeviceRemove = definePermission({
  name: 'notify.alert_device.remove',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * Changing notify's settings from Master (SR-043, D-522): the day's email caps, the alerts' repeat
 * and the inboxes' days. With a fresh step-up, never a sub-role's.
 */
const settingsChange = definePermission({
  name: 'notify.settings.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

export const notifyPermissions = Object.freeze({
  inboxRead,
  opsInboxRead,
  securityInboxRead,
  pushManage,
  alertDeviceManage,
  alertDeviceRemove,
  settingsChange,
});

/** The actions of notify that audit keeps (D-486 rule 4): its settings changed from Master (D-522). */
export const notifyAuditActions = defineAuditActions('notify', {
  'alertDevice.removed': {
    description: 'The alerts of another device of the account were turned off from Master.',
    shown: ['browser'],
  },
  'setting.changed': {
    description: 'A setting of notify was changed from Master, with the reason.',
    shown: ['value', 'usesDefault'],
  },
});

/** The owner's shared boxes of alerts (D-483). */
export const ALERT_BOXES = ['ops', 'security'] as const;
export type AlertBox = (typeof ALERT_BOXES)[number];

/** The most items of one inbox page. */
export const INBOX_PAGE_MAX = 50;

const OBJECT_ID = /^[a-f0-9]{24}$/;

/**
 * The hosts of the browsers' push services (SR-072, D-482): Chrome (and the others on Google's),
 * Firefox, Safari and Edge. A subscription to any other host is not kept, and none is ever fetched.
 */
export const PUSH_HOSTS: ReadonlySet<string> = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);
/** Edge's hosts are many, each `<name>.notify.windows.com`. */
const WINDOWS_PUSH = /^[a-z0-9-]+\.notify\.windows\.com$/;

/**
 * Whether a push subscription's endpoint may be kept and sent to (SR-072): `https` on its own port,
 * no user or password in it, and a push service's host.
 */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '')
    return false;
  return PUSH_HOSTS.has(url.hostname) || WINDOWS_PUSH.test(url.hostname);
}

const isoTime = (key: string) => iso.datetime(`${key} is an ISO date and time in UTC.`);

/** One item of an inbox, as the app shows it: the text is made on the server as it is read (D-482). */
export const inboxItemSchema = strictObject({
  id: string(),
  title: string(),
  body: string(),
  createdAt: isoTime('createdAt'),
  read: boolean(),
  /** An item of an alert box: its severity, how often it came, and when it was put right. */
  alert: strictObject({
    severity: union([literal(1), literal(2), literal(3)]),
    count: int().min(1),
    lastAt: isoTime('lastAt'),
    resolvedAt: isoTime('resolvedAt').nullable(),
  }).nullable(),
  /**
   * A staff member's own item about a place (D-549 rule 2): the place whose page has it, by its LGD
   * code, and when what it says was put right. Optional for one release: an app may be live before
   * the server that sends it, or outlive that server's rollback.
   */
  place: strictObject({
    level: enumOf(AREA_LEVELS),
    code: int().min(1),
    resolvedAt: isoTime('resolvedAt').nullable(),
  })
    .nullable()
    .optional(),
});

/** A page of an inbox, the newest first; `next` is the cursor of the page after it. */
export const inboxPageSchema = strictObject({
  items: array(inboxItemSchema).max(INBOX_PAGE_MAX),
  next: string().nullable(),
});

export const unreadCountSchema = strictObject({ unread: int().min(0) });

const pageQuery = {
  cursor: string('cursor is text.')
    .regex(OBJECT_ID, 'cursor is the next of the page before.')
    .optional(),
  limit: int('limit is a whole number.')
    .min(1, 'limit is 1 or more.')
    .max(INBOX_PAGE_MAX, `limit is ${String(INBOX_PAGE_MAX)} or less.`)
    .optional(),
};
/** The states an item of an alert box is in: `open` is an alert not put right yet (D-508). */
export const ALERT_STATES = ['open'] as const;

/** Notify's own answers: "Send test push" on a device that gets no alerts (D-508). */
export const notifyErrors = defineErrors('notify', { NO_ALERT_DEVICE: 409 });

/** A page of an alert box: all of it, or only the alerts not put right yet (D-508). */
const boxQuery = {
  ...pageQuery,
  state: enumOf(ALERT_STATES, 'state is open.').optional(),
};
const itemParams = {
  id: string('id is required.').regex(OBJECT_ID, 'id is the id of an inbox item.'),
};
const noBody = nothing('The answer has no body.');

/** The four routes of an inbox: a page, the unread count, one item read, and all read. */
function inboxRoutes<Q extends typeof pageQuery>(
  resource: string,
  path: string,
  apps: readonly [App, ...App[]],
  permission: PermissionDefinition,
  query: Q,
) {
  const base = `/api/v1/notify/${path}` as const;
  return Object.freeze({
    list: defineRoute({
      id: `notify.${resource}.list`,
      method: 'GET',
      path: base,
      summary: 'A page of the inbox, the newest first.',
      apps,
      permission,
      rateLimit: 'read',
      query,
      response: inboxPageSchema,
    }),
    unreadCount: defineRoute({
      id: `notify.${resource}.unread_count`,
      method: 'GET',
      path: `${base}/unread-count`,
      summary: 'How many items of the inbox are not read.',
      apps,
      permission,
      rateLimit: 'read',
      response: unreadCountSchema,
    }),
    markRead: defineRoute({
      id: `notify.${resource}.mark_read`,
      method: 'POST',
      path: `${base}/:id/read`,
      summary: 'Marks one item of the inbox read.',
      apps,
      permission,
      rateLimit: 'write',
      params: itemParams,
      response: noBody,
      status: 204,
    }),
    markAllRead: defineRoute({
      id: `notify.${resource}.mark_all_read`,
      method: 'POST',
      path: `${base}/read-all`,
      summary: 'Marks every item of the inbox read.',
      apps,
      permission,
      rateLimit: 'write',
      response: noBody,
      status: 204,
    }),
  });
}

/** A browser's push subscription, as `PushSubscription.toJSON()` gives it (RFC 8030, RFC 8291). */
const subscriptionBody = {
  endpoint: string('endpoint is required.')
    .max(1024, 'endpoint is 1024 characters or less.')
    .refine(isAllowedPushEndpoint, 'endpoint is an https address of a browser push service.'),
  keys: strictObject(
    {
      p256dh: string('keys.p256dh is required.').regex(
        /^B[A-Za-z0-9_-]{86}$/,
        'keys.p256dh is a P-256 public key in base64url.',
      ),
      auth: string('keys.auth is required.').regex(
        /^[A-Za-z0-9_-]{22}$/,
        'keys.auth is 16 bytes in base64url.',
      ),
    },
    'keys is { p256dh, auth } and nothing else.',
  ),
};

/** Whether this browser gets the person's news by push, and the key to subscribe with. */
export const pushSchema = strictObject({
  /** The VAPID public key the browser subscribes with (`applicationServerKey`). */
  publicKey: string(),
  on: boolean(),
});

/** This device's subscription to the alerts, if it has one. */
export const alertDeviceSchema = strictObject({
  /** The VAPID public key the browser subscribes with (`applicationServerKey`). */
  publicKey: string(),
  device: strictObject({
    boxes: array(enumOf(ALERT_BOXES)),
    createdAt: isoTime('createdAt'),
    lastTestAt: isoTime('lastTestAt').nullable(),
    lastTestOk: boolean().nullable(),
  }).nullable(),
});

/** Another device of the account that gets the alerts (D-535): never its endpoint or keys. */
export const otherAlertDeviceSchema = strictObject({
  id: string().regex(OBJECT_ID),
  /** "Chrome on Android", or "A browser" for one turned on before names were kept. */
  browser: string(),
  createdAt: isoTime('createdAt'),
  lastTestAt: isoTime('lastTestAt').nullable(),
  lastTestOk: boolean().nullable(),
});

/** The account's other devices with alerts, the newest first. */
export const otherAlertDevicesSchema = strictObject({ devices: array(otherAlertDeviceSchema) });

const alertDeviceApps = ['master'] as const;

/** The days of the Ops page's "Last 7 days" card (docs/OPERATIONS.md §7 rule 9, D-526). */
export const ALERT_DAYS = 7;

/**
 * The alerts' own beat over the last 7 whole IST days, the newest first (D-526): whether each day's
 * summary of logs and of audit is in its box, and for how many of the day's alert devices the push
 * service took the day's test push. `auditSummary` is `null` for an account that does not read the
 * security box.
 */
export const alertDaysSchema = strictObject({
  days: array(
    strictObject({
      day: string().regex(/^\d{4}-\d{2}-\d{2}$/, 'day is an IST day, YYYY-MM-DD.'),
      logsSummary: boolean(),
      auditSummary: boolean().nullable(),
      devices: int().min(0),
      pushed: int().min(0),
    }),
  ).length(ALERT_DAYS),
});

/** Every route of notify (docs/ARCHITECTURE.md §5 rule 1). */
export const notifyRoutes = Object.freeze({
  inbox: inboxRoutes('inbox', 'inbox', APPS, inboxRead, pageQuery),
  opsInbox: inboxRoutes('ops_inbox', 'ops-inbox', ['master'], opsInboxRead, boxQuery),
  securityInbox: inboxRoutes(
    'security_inbox',
    'security-inbox',
    ['master'],
    securityInboxRead,
    boxQuery,
  ),
  // A person's news on this browser (SR-074, D-541 rule 2): the Customer app's.
  push: Object.freeze({
    get: defineRoute({
      id: 'notify.push.get',
      method: 'GET',
      path: '/api/v1/notify/push',
      summary:
        "Whether this browser gets the person's news by push, and the key to subscribe with.",
      apps: ['customer'],
      permission: pushManage,
      rateLimit: 'read',
      response: pushSchema,
    }),
    subscribe: defineRoute({
      id: 'notify.push.subscribe',
      method: 'PUT',
      path: '/api/v1/notify/push',
      summary:
        "This browser gets the person's news by push, until they sign out or turn it off (SR-074).",
      apps: ['customer'],
      permission: pushManage,
      rateLimit: 'write',
      body: subscriptionBody,
      response: noBody,
      status: 204,
    }),
    unsubscribe: defineRoute({
      id: 'notify.push.unsubscribe',
      method: 'DELETE',
      path: '/api/v1/notify/push',
      summary: "This browser stops getting the person's news by push.",
      apps: ['customer'],
      permission: pushManage,
      rateLimit: 'write',
      response: noBody,
      status: 204,
    }),
  }),
  alertDevice: Object.freeze({
    get: defineRoute({
      id: 'notify.alert_device.get',
      method: 'GET',
      path: '/api/v1/notify/alert-device',
      summary: "This device's subscription to the owner's alerts, and the key to subscribe with.",
      apps: alertDeviceApps,
      permission: alertDeviceManage,
      rateLimit: 'read',
      response: alertDeviceSchema,
    }),
    subscribe: defineRoute({
      id: 'notify.alert_device.subscribe',
      method: 'PUT',
      path: '/api/v1/notify/alert-device',
      summary: "This device gets the owner's alerts by browser push (SR-101).",
      apps: alertDeviceApps,
      permission: alertDeviceManage,
      rateLimit: 'write',
      body: subscriptionBody,
      response: noBody,
      status: 204,
    }),
    test: defineRoute({
      id: 'notify.alert_device.test',
      method: 'POST',
      path: '/api/v1/notify/alert-device/test',
      summary: 'Sends this device a test push now, and keeps whether it went (D-508).',
      apps: alertDeviceApps,
      permission: alertDeviceManage,
      rateLimit: 'push-test',
      response: alertDeviceSchema,
      errors: { NOTIFY_NO_ALERT_DEVICE: notifyErrors.NOTIFY_NO_ALERT_DEVICE },
    }),
    unsubscribe: defineRoute({
      id: 'notify.alert_device.unsubscribe',
      method: 'DELETE',
      path: '/api/v1/notify/alert-device',
      summary: "This device stops getting the owner's alerts.",
      apps: alertDeviceApps,
      permission: alertDeviceManage,
      rateLimit: 'write',
      response: noBody,
      status: 204,
    }),
    // The devices beside this one (SR-101, D-535): how a lost phone stops getting the alerts.
    others: defineRoute({
      id: 'notify.alert_device.others',
      method: 'GET',
      path: '/api/v1/notify/alert-devices',
      summary: "The account's other devices that get the owner's alerts.",
      apps: alertDeviceApps,
      permission: alertDeviceManage,
      rateLimit: 'read',
      response: otherAlertDevicesSchema,
    }),
    remove: defineRoute({
      id: 'notify.alert_device.remove',
      method: 'DELETE',
      path: '/api/v1/notify/alert-devices/:id',
      summary: "Another device of the account stops getting the owner's alerts.",
      apps: alertDeviceApps,
      permission: alertDeviceRemove,
      rateLimit: 'write',
      params: {
        id: string('id is required.').regex(OBJECT_ID, 'id is an alert device’s id.'),
      },
      response: noBody,
      status: 204,
    }),
  }),
  // The "dead man" check of the alerts (docs/OPERATIONS.md §7 rule 9): whoever reads the ops box.
  alertDays: defineRoute({
    id: 'notify.alert_days.get',
    method: 'GET',
    path: '/api/v1/notify/alert-days',
    summary:
      "The last 7 days of the alerts' own beat: each day's summaries and test pushes (D-526).",
    apps: alertDeviceApps,
    permission: opsInboxRead,
    rateLimit: 'read',
    response: alertDaysSchema,
  }),
});

/** The routes of notify as one list, for the route manifest and the OpenAPI document. */
export const NOTIFY_ROUTES = Object.freeze([
  ...Object.values(notifyRoutes.inbox),
  ...Object.values(notifyRoutes.opsInbox),
  ...Object.values(notifyRoutes.securityInbox),
  ...Object.values(notifyRoutes.push),
  ...Object.values(notifyRoutes.alertDevice),
  notifyRoutes.alertDays,
]);
