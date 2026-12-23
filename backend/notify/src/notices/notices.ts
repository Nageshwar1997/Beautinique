// A person's own news that goes beyond the app (TASK 07 §3.4, D-141, D-541 rule 3): it is in their inbox
// at once, in the transaction of the event it came with; its push goes by day, and an email instead
// to whoever has no push. What is owed is on the inbox item, so nothing is lost with a queue.
import { defineJob, JOB_ATTEMPTS, type JobKind } from '@beautinique/backend-events';
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import type { QueuedEmail } from '../email/queued.ts';
import type { Inbox } from '../inbox/inbox.ts';
import { INBOX, type InboxItem } from '../inbox/records.ts';
import type { NotifyLogger } from '../logger.ts';
import type { PersonDevices } from '../push/person-devices.ts';
import { personPush } from '../push/template.ts';
import { PushNotSent, type PushMessage, type PushTransport } from '../push/transport.ts';
import { areaOpenedEmailTemplate } from '../templates/area-opened.ts';
import { isNoticeTime, noticeTtlSeconds } from './hours.ts';

/** The push, or the email, of an owed notice: its job's id is `notify.notice.send.<item id>`. */
export const NOTICE_JOB = 'notify.notice.send';

/** How a notice goes beyond the inbox: its push's words, and its email for whoever has no push. */
interface NoticeKind {
  push(at: Date): PushMessage;
  /** The email's template; its values are the inbox item's. */
  email: Pick<QueuedEmail, 'line' | 'template'>;
}

/** The notices, by their inbox template: one place for each piece of news (TASK 07 §3.4). */
export const NOTICE_KINDS: Readonly<Record<'areaOpened@1', NoticeKind>> = Object.freeze({
  'areaOpened@1': {
    push: (at: Date) =>
      personPush(
        {
          title: 'Beautinique',
          // The pincode is in the app, not on a locked screen.
          body: 'We now deliver to an area you asked about. Open the app to see it.',
          tag: 'areaOpened',
        },
        { ttlSeconds: noticeTtlSeconds(at), urgency: 'normal' },
      ),
    email: { line: 'other', template: areaOpenedEmailTemplate.id },
  },
});
export type NoticeTemplate = keyof typeof NOTICE_KINDS;

export interface NoticesOptions {
  db: Db;
  clock: Clock;
  inbox: Inbox;
  devices: PersonDevices;
  transport: PushTransport;
  queueEmail: (email: QueuedEmail) => Promise<string>;
  logger: NotifyLogger;
}

export function createNotices(options: NoticesOptions) {
  const { db, clock, inbox, devices, transport, queueEmail, logger } = options;
  const items = db.collection<InboxItem>(INBOX);
  const opts = { maxTimeMS: QUERY_MAX_TIME_MS };

  /** Puts a notice in its person's inbox, in the event's transaction; the ticker sends the rest. */
  async function add(
    notice: {
      accountId: string;
      template: NoticeTemplate;
      params: Readonly<Record<string, string | number>>;
    },
    session: ClientSession,
  ): Promise<void> {
    await inbox.addForAccount(
      { ...notice, app: 'customer' },
      { session, notice: { due: true, pushedTo: [], tries: 0 } },
    );
  }

  const finish = (id: ObjectId, sentBy: 'push' | 'email') =>
    items.updateOne(
      { _id: id },
      { $set: { 'notice.due': false, 'notice.sentBy': sentBy, 'notice.sentAt': clock.now() } },
      opts,
    );

  /**
   * Sends an owed notice: a push to each live browser of its person, each once, or an email when
   * none took it. At night it stays owed. A 429 or a 5xx is tried again by the queue; when every
   * try is spent and no browser has it, the email goes.
   */
  async function run(recordId: string): Promise<void> {
    if (!ObjectId.isValid(recordId)) {
      throw new RangeError("A notice's job has an id that is not an item's.");
    }
    const id = new ObjectId(recordId);
    const now = clock.now();
    const item = await items.findOne({ _id: id }, opts);
    if (item?.notice?.due !== true || item.accountId === undefined) return;
    if (!isNoticeTime(now)) return;
    const { notice, accountId } = item;
    const kind = NOTICE_KINDS[item.template as NoticeTemplate];

    const reached = new Set(notice.pushedTo.map((sub) => sub.toHexString()));
    let turnedBack: PushNotSent | undefined;
    for (const sub of await devices.liveOf(accountId)) {
      const subscriptionId = sub._id.toHexString();
      if (reached.has(subscriptionId)) continue;
      try {
        if ((await transport.send(sub, kind.push(now))) === 'gone') {
          await devices.removeGone(sub._id);
          continue;
        }
      } catch (thrown) {
        if (!(thrown instanceof PushNotSent)) throw thrown;
        if (thrown.retryable) turnedBack = thrown;
        else {
          logger.error(
            { status: thrown.status, subscriptionId },
            "A push service refused a person's push.",
          );
        }
        continue;
      }
      reached.add(subscriptionId);
      await items.updateOne({ _id: id }, { $addToSet: { 'notice.pushedTo': sub._id } }, opts);
    }

    if (turnedBack !== undefined && notice.tries + 1 < JOB_ATTEMPTS) {
      await items.updateOne({ _id: id }, { $inc: { 'notice.tries': 1 } }, opts);
      throw turnedBack;
    }
    if (reached.size > 0) {
      await finish(id, 'push');
      return;
    }
    // The email's record has the item's id: a crash between the two never makes it two emails.
    await queueEmail({
      ...kind.email,
      id: recordId,
      app: 'customer',
      recipient: { kind: 'account', accountId },
      params: item.params,
      dayOnly: true,
    });
    await finish(id, 'email');
  }

  const kind: JobKind = defineJob({
    name: NOTICE_JOB,
    queue: 'light',
    async pending(pendingDb, limit) {
      if (!isNoticeTime(clock.now())) return [];
      const owed = await pendingDb
        .collection<InboxItem>(INBOX)
        .find(
          { 'notice.due': true },
          { projection: { _id: 1 }, sort: { _id: 1 }, limit, maxTimeMS: QUERY_MAX_TIME_MS },
        )
        .toArray();
      return owed.map((item) => item._id.toHexString());
    },
    run: (recordId) => run(recordId),
  });

  return { add, run, kind };
}

export type Notices = ReturnType<typeof createNotices>;
