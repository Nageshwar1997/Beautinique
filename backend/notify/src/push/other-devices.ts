import type { Outbox } from '@beautinique/backend-events';
import { QUERY_MAX_TIME_MS, withTransaction } from '@beautinique/backend-mongo';
import { NO_BROWSER } from '@beautinique/backend-server-kit';
import type { Clock } from '@beautinique/shared-clock';
import { auditChanges, notifyAuditActions, type AuditActor } from '@beautinique/shared-contracts';
import { ObjectId, type Db, type MongoClient } from 'mongodb';

import {
  PUSH_SUBSCRIPTIONS,
  type AlertDevices,
  type PushSubscriptionRecord,
} from './subscriptions.ts';

/** Another device of the account that gets the alerts, as Master's card shows it. */
export interface OtherAlertDevice {
  id: string;
  browser: string;
  createdAt: Date;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
}

/** The device that asks, whose own alerts its own card turns off. */
export interface AskingDevice {
  accountId: string;
  deviceId: string;
}

/** Who removes a device, for its audit entry. */
export interface RemovalContext {
  actor: AuditActor;
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}

export interface OtherAlertDevicesOptions {
  client: MongoClient;
  db: Db;
  clock: Clock;
  outbox: Outbox;
  devices: AlertDevices;
}

export interface OtherAlertDevices {
  /** The account's other devices with alerts, the newest first. */
  list(asking: AskingDevice): Promise<OtherAlertDevice[]>;
  /** Turns off another device's alerts, with its audit event; `false` when there is no such one. */
  remove(asking: AskingDevice, id: string, context: RemovalContext): Promise<boolean>;
}

const USER_AGENT_MAX = 512;

const REMOVED = 'notify.alertDevice.removed';

/**
 * The devices beside this one that get the owner's alerts (SR-101, D-535 rule 4): a phone that is
 * lost cannot turn its own off, so another device of the same account does.
 */
export function createOtherAlertDevices(options: OtherAlertDevicesOptions): OtherAlertDevices {
  const { client, db, clock, outbox, devices } = options;
  const subscriptions = db.collection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS);
  const action = notifyAuditActions.actions.get(REMOVED);
  if (action === undefined) throw new Error(`The audited action ${REMOVED} is missing.`);
  const others = ({ accountId, deviceId }: AskingDevice) => ({
    kind: 'alert' as const,
    accountId,
    deviceId: { $ne: deviceId },
  });

  return Object.freeze({
    async list(asking: AskingDevice) {
      // By the account's part of the unique index: a person's own few devices.
      const found = await subscriptions
        .find(others(asking), {
          maxTimeMS: QUERY_MAX_TIME_MS,
          projection: { browser: 1, createdAt: 1, lastTestAt: 1, lastTestOk: 1 },
        })
        .toArray();
      return found
        .map((device) => ({
          id: device._id.toHexString(),
          browser: device.browser ?? NO_BROWSER,
          createdAt: device.createdAt,
          lastTestAt: device.lastTestAt ?? null,
          lastTestOk: device.lastTestOk ?? null,
        }))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    async remove(asking: AskingDevice, id: string, context: RemovalContext) {
      const { actor, requestId, ip, userAgent } = context;
      const removed = await withTransaction(
        client,
        async (session) => {
          const device = await subscriptions.findOneAndDelete(
            { _id: new ObjectId(id), ...others(asking) },
            { session, projection: { browser: 1, boxes: 1 } },
          );
          if (device === null) return undefined;
          await outbox.append(db, session, notifyAuditActions.event, {
            aggregate: { type: 'alertDevice', id, version: 0 },
            actor: { type: 'account', id: actor.accountId },
            correlationId: requestId,
            causationId: requestId,
            data: {
              action: action.id,
              actor,
              target: { type: 'alertDevice', id },
              scope: { type: 'global' },
              changes: auditChanges(action, { browser: device.browser ?? NO_BROWSER }, null),
              reason: null,
              result: 'succeeded',
              ip: ip === '' ? null : ip,
              browser:
                userAgent === null || userAgent === '' ? null : userAgent.slice(0, USER_AGENT_MAX),
              requestId,
            },
          });
          return device;
        },
        { clock },
      );
      if (removed === undefined) return false;
      // The last device of a box is a grave alert, as when it is turned off on the device itself.
      await devices.checkLost(removed.boxes);
      return true;
    },
  });
}
