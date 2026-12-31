// A person's own news that goes beyond the app (TASK 07 §3.4, D-141, D-541 rule 3, D-553 rule 8): it is
// in their inbox at once, in the transaction of the event it came with; its push goes by day, and an
// email instead to whoever has no push, or to everyone when the app has none. What is owed is on the inbox item, so nothing is lost with a queue.
import { defineJob, JOB_ATTEMPTS, type JobKind } from '@beautinique/backend-events';
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import type { Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import { ObjectId, type ClientSession, type Db } from 'mongodb';

import type { QueuedEmail } from '../email/queued.ts';
import type { Inbox } from '../inbox/inbox.ts';
import { INBOX, type InboxItem } from '../inbox/records.ts';
import type { NotifyLogger } from '../logger.ts';
import type { PersonDevices } from '../push/person-devices.ts';
import { personPush } from '../push/template.ts';
import { PushNotSent, type PushMessage, type PushTransport } from '../push/transport.ts';
import { areaOpenedEmailTemplate } from '../templates/area-opened.ts';
import {
  sellerAppealKeptEmailTemplate,
  sellerApprovedEmailTemplate,
  sellerSentBackEmailTemplate,
  storeStateAnsweredEmailTemplate,
} from '../templates/seller.ts';
import { isNoticeTime, noticeTtlSeconds } from './hours.ts';

/** The push, or the email, of an owed notice: its job's id is `notify.notice.send.<item id>`. */
export const NOTICE_JOB = 'notify.notice.send';

/** How a notice goes beyond the inbox: its push's words, and its email for whoever has no push. */
interface NoticeKind {
  /** The app whose news it is. */
  app: App;
  /** None in an app without a push of its own: its news goes by email (the Seller app, D-553 rule 9). */
  push?: (at: Date) => PushMessage;
  /** The email's template; its values are the inbox item's. */
  email: Pick<QueuedEmail, 'line' | 'template'>;
}

export type NoticeTemplate =
  | 'areaOpened@1'
  | 'sellerApproved@1'
  | 'sellerSentBack@1'
  | 'sellerAppealKept@1'
  | 'storeStateAnswered@1';

/** A seller's news: an email of its own by day, on the line of all the others (D-553 rule 8). */
const toSeller = (template: { id: string }): NoticeKind => ({
  app: 'seller',
  email: { line: 'other', template: template.id },
});

/** The notices, by their inbox template: one place for each piece of news (TASK 07 §3.4). */
export const NOTICE_KINDS: Readonly<Record<NoticeTemplate, NoticeKind>> = Object.freeze({
  'areaOpened@1': {
    app: 'customer',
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
  'sellerApproved@1': toSeller(sellerApprovedEmailTemplate),
  'sellerSentBack@1': toSeller(sellerSentBackEmailTemplate),
  'sellerAppealKept@1': toSeller(sellerAppealKeptEmailTemplate),
  'storeStateAnswered@1': toSeller(storeStateAnsweredEmailTemplate),
});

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
      { ...notice, app: NOTICE_KINDS[notice.template].app },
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
    const words = kind.push?.(now);
    const owed =
      words === undefined
        ? []
        : (await devices.liveOf(accountId)).map((sub) => ({ sub, message: words }));
    for (const { sub, message } of owed) {
      const subscriptionId = sub._id.toHexString();
      if (reached.has(subscriptionId)) continue;
      try {
        if ((await transport.send(sub, message)) === 'gone') {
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
      app: kind.app,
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
