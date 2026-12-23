import {
  AppError,
  authorize,
  browserOf,
  forbidden,
  notFound,
  type Actor,
  type Grant,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  ALERT_BOXES,
  notifyErrors,
  notifyPermissions,
  notifyRoutes,
  type AlertBox,
  type PermissionDefinition,
} from '@beautinique/shared-contracts';

import type { AlertDays } from './alerts/days.ts';
import type { Inbox, InboxOwner } from './inbox/inbox.ts';
import type { OtherAlertDevices } from './push/other-devices.ts';
import type { PersonDevices } from './push/person-devices.ts';
import type { AlertDevices } from './push/subscriptions.ts';

/** A page's size when the app does not say. */
export const INBOX_PAGE_DEFAULT = 20;

const BOX_PERMISSION: Readonly<Record<AlertBox, PermissionDefinition>> = Object.freeze({
  ops: notifyPermissions.opsInboxRead,
  security: notifyPermissions.securityInboxRead,
});

// A route that is not public always has an actor: the kit turns away a call without one (401).
const actorOf = (actor: Actor | undefined): Actor => actor as Actor;

export interface NotifyRoutesOptions {
  kit: ServerKit;
  inbox: Inbox;
  devices: AlertDevices;
  /** The account's other devices with alerts (SR-101, D-535 rule 4). */
  otherDevices: OtherAlertDevices;
  /** The browsers of a person's own news (SR-074). */
  personDevices: PersonDevices;
  /** The VAPID public key that a browser subscribes with. */
  publicKey: string;
  /** "Send test push" on this device now (D-508): `false` when it gets no alerts. */
  testDevice: (accountId: string, deviceId: string) => Promise<boolean>;
  /** The Ops page's "Last 7 days" (D-526): the security box's summaries only for whoever reads it. */
  alertDays: AlertDays;
  clock: Clock;
}

type InboxRoutes = (typeof notifyRoutes)['inbox' | 'opsInbox' | 'securityInbox'];

/** "Send test push" on a device that gets no alerts (D-508). */
const noAlertDevice = (): AppError =>
  new AppError({
    status: notifyErrors.NOTIFY_NO_ALERT_DEVICE,
    code: 'NOTIFY_NO_ALERT_DEVICE',
    message: 'This device does not get the alerts. Turn them on first.',
  });

/** The four routes of one inbox, for whoever `ownerOf` says it is. */
function inboxRegistrations(
  kit: ServerKit,
  inbox: Inbox,
  own: InboxRoutes,
  ownerOf: (actor: Actor) => InboxOwner,
): Registration[] {
  return [
    kit.route(own.list, async ({ actor, query }) =>
      inbox.page(ownerOf(actorOf(actor)), {
        ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
        limit: query.limit ?? INBOX_PAGE_DEFAULT,
        // Only a box's page may ask for its open alerts (the contract's query, D-508).
        open: 'state' in query && query.state === 'open',
      }),
    ),
    kit.route(own.unreadCount, async ({ actor }) => ({
      unread: await inbox.unreadCount(ownerOf(actorOf(actor))),
    })),
    kit.route(own.markRead, async ({ actor, params }) => {
      // Another person's item is not there for this one (SR-033).
      if (!(await inbox.markRead(ownerOf(actorOf(actor)), params.id))) throw notFound();
    }),
    kit.route(own.markAllRead, async ({ actor }) => {
      await inbox.markAllRead(ownerOf(actorOf(actor)));
    }),
  ];
}

/**
 * The routes of notify (TASK 07 §6, D-482 rule 8, D-483): a person's own inbox in every app, the
 * owner's two boxes, and this device's subscription to the alerts, which is bound to the device the
 * session was signed in on (SR-101), never to an id the client sends. Another device of the same
 * account is turned off by its id, with a fresh code (D-535 rule 4). A person's own news by push is
 * bound to the session itself (SR-074), also never to an id the client sends.
 */
export function notifyRegistrations({
  kit,
  inbox,
  devices,
  otherDevices,
  personDevices,
  publicKey,
  testDevice,
  alertDays,
  clock,
}: NotifyRoutesOptions): Registration[] {
  const { alertDevice, push } = notifyRoutes;
  async function deviceOf(accountId: string, deviceId: string) {
    const device = await devices.get(accountId, deviceId);
    return {
      publicKey,
      device:
        device === undefined
          ? null
          : {
              boxes: device.boxes,
              createdAt: device.createdAt.toISOString(),
              lastTestAt: device.lastTestAt?.toISOString() ?? null,
              lastTestOk: device.lastTestOk ?? null,
            },
    };
  }
  return [
    ...inboxRegistrations(kit, inbox, notifyRoutes.inbox, (actor) => ({
      kind: 'account',
      accountId: actor.accountId,
    })),
    ...inboxRegistrations(kit, inbox, notifyRoutes.opsInbox, (actor) => ({
      kind: 'box',
      box: 'ops',
      accountId: actor.accountId,
    })),
    ...inboxRegistrations(kit, inbox, notifyRoutes.securityInbox, (actor) => ({
      kind: 'box',
      box: 'security',
      accountId: actor.accountId,
    })),
    kit.route(push.get, async ({ actor }) => ({
      publicKey,
      on: await personDevices.isOn(actorOf(actor)),
    })),
    kit.route(push.subscribe, async ({ actor, body }) => {
      const { accountId, deviceId, sessionId } = actorOf(actor);
      await personDevices.subscribe(
        { accountId, deviceId, sessionId },
        { endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth },
      );
    }),
    kit.route(push.unsubscribe, async ({ actor }) => {
      await personDevices.unsubscribe(actorOf(actor));
    }),
    kit.route(alertDevice.get, async ({ actor }) => {
      const { accountId, deviceId } = actorOf(actor);
      return deviceOf(accountId, deviceId);
    }),
    kit.route(alertDevice.subscribe, async ({ actor, body, userAgent }) => {
      const who = actorOf(actor);
      // The device gets the alerts of the boxes its account reads now.
      const boxes = ALERT_BOXES.filter(
        (box) => authorize(who, BOX_PERMISSION[box], undefined, clock.now()).allowed,
      );
      if (boxes.length === 0) throw forbidden();
      await devices.subscribe({
        accountId: who.accountId,
        deviceId: who.deviceId,
        browser: browserOf(userAgent),
        boxes,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
      });
    }),
    // The push goes now; the answer says whether it went, as the daily one does.
    kit.route(alertDevice.test, async ({ actor }) => {
      const { accountId, deviceId } = actorOf(actor);
      if (!(await testDevice(accountId, deviceId))) throw noAlertDevice();
      return deviceOf(accountId, deviceId);
    }),
    kit.route(alertDevice.unsubscribe, async ({ actor }) => {
      const { accountId, deviceId } = actorOf(actor);
      await devices.unsubscribe(accountId, deviceId);
    }),
    kit.route(alertDevice.others, async ({ actor }) => {
      const found = await otherDevices.list(actorOf(actor));
      return {
        devices: found.map((device) => ({
          ...device,
          createdAt: device.createdAt.toISOString(),
          lastTestAt: device.lastTestAt?.toISOString() ?? null,
        })),
      };
    }),
    kit.route(alertDevice.remove, async (ctx) => {
      const who = actorOf(ctx.actor);
      const removed = await otherDevices.remove(who, ctx.params.id, {
        actor: {
          accountId: who.accountId,
          personId: who.personId,
          role: (ctx.grants[0] as Grant).role,
          app: who.app,
          sessionId: who.sessionId,
        },
        requestId: ctx.requestId,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      });
      // Another account's device is not there for this one (SR-033), and neither is this device.
      if (!removed) throw notFound();
    }),
    // Whoever reads the ops box; the security box's summary is only for whoever reads that too.
    kit.route(notifyRoutes.alertDays, async ({ actor }) => {
      const security = authorize(
        actorOf(actor),
        notifyPermissions.securityInboxRead,
        undefined,
        clock.now(),
      ).allowed;
      return { days: await alertDays(security) };
    }),
  ];
}
