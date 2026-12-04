import {
  authorize,
  forbidden,
  notFound,
  type Actor,
  type Registration,
  type ServerKit,
} from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import {
  ALERT_BOXES,
  notifyPermissions,
  notifyRoutes,
  type AlertBox,
  type PermissionDefinition,
} from '@beautinique/shared-contracts';

import type { Inbox, InboxOwner } from './inbox/inbox.ts';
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
  /** The VAPID public key that a browser subscribes with. */
  publicKey: string;
  clock: Clock;
}

type InboxRoutes = (typeof notifyRoutes)['inbox'];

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
 * session was signed in on (SR-101), never to an id the client sends.
 */
export function notifyRegistrations({
  kit,
  inbox,
  devices,
  publicKey,
  clock,
}: NotifyRoutesOptions): Registration[] {
  const { alertDevice } = notifyRoutes;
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
    kit.route(alertDevice.get, async ({ actor }) => {
      const { accountId, deviceId } = actorOf(actor);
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
    }),
    kit.route(alertDevice.subscribe, async ({ actor, body }) => {
      const who = actorOf(actor);
      // The device gets the alerts of the boxes its account reads now.
      const boxes = ALERT_BOXES.filter(
        (box) => authorize(who, BOX_PERMISSION[box], undefined, clock.now()).allowed,
      );
      if (boxes.length === 0) throw forbidden();
      await devices.subscribe({
        accountId: who.accountId,
        deviceId: who.deviceId,
        boxes,
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
      });
    }),
    kit.route(alertDevice.unsubscribe, async ({ actor }) => {
      const { accountId, deviceId } = actorOf(actor);
      await devices.unsubscribe(accountId, deviceId);
    }),
  ];
}
