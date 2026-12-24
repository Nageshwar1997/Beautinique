import {
  JOB_ATTEMPTS,
  defineJob,
  type JobKind,
  type ServiceJobs,
} from '@beautinique/backend-events';
import { isDuplicateKey, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { istDay, nextIstDay, type Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import { ObjectId, type Db } from 'mongodb';
import type { ZodType } from 'zod';

import type { NotifyLogger } from '../logger.ts';
import { isNoticeTime } from '../notices/hours.ts';
import { APP_NAMES, type EmailTemplate } from '../templates/template.ts';
import { LINE_RANK, type DayCaps, type EmailCaps, type EmailLine } from './caps.ts';
import { EMAIL_JOBS, type EmailRecord, type FailReason } from './records.ts';
import { EmailNotSent, type EmailTransport } from './transport.ts';

/** The job that sends one queued email: its id is `notify.email.send.<record id>` (D-468 rule 9). */
export const SEND_EMAIL_JOB = 'notify.email.send';

/** A template that a queued email may use, with the shape of its values (no personal data). */
export interface QueuedTemplate {
  readonly template: EmailTemplate<never>;
  readonly params: ZodType<Readonly<Record<string, string | number>>>;
}

/**
 * Who gets a queued email: identity gives the address at the send (docs/ARCHITECTURE.md §2.3, the
 * resolver), so notify keeps no copy of it. `undefined`: the account is not there any more. The
 * same for a push (SR-074): which of the sessions a browser was turned on in are still live.
 */
export interface RecipientResolver {
  emailOf(recipient: { accountId: string; app: App }): Promise<string | undefined>;
  liveSessions(sessionIds: readonly string[]): Promise<readonly string[]>;
}

/**
 * Who a queued email goes to: an account, whose address identity gives at the send, or the owner's
 * address of the grave alerts (`NOTIFY_ALERT_EMAIL`, D-483), which works even when identity does not.
 */
export type EmailRecipient = { kind: 'account'; accountId: string } | { kind: 'alerts' };

/** What a queued email is asked with. */
export interface QueuedEmail {
  line: Exclude<EmailLine, 'otp'>;
  /** A template's id, like `alert@1`. */
  template: string;
  app: App;
  recipient: EmailRecipient;
  params: Readonly<Record<string, string | number>>;
  /** Its record's id, of what it is for: asked again with the same id, it is still one email. */
  id?: string;
  /** Only from 9:00 am to 9:00 pm IST; later, the next morning (D-541 rule 3). */
  dayOnly?: boolean;
}

export interface QueuedEmailsOptions {
  db: Db;
  clock: Clock;
  caps: DayCaps;
  capsNow: () => EmailCaps;
  transport: EmailTransport;
  recipients: Pick<RecipientResolver, 'emailOf'>;
  /** The owner's address of the grave alerts (D-483). */
  alertEmail: string;
  templates: ReadonlyMap<string, QueuedTemplate>;
  keepDays: number;
  logger: NotifyLogger;
  /** The one email that took the day past the warning share (D-142 rule 6). */
  onWarn: (day: string) => void;
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * The queued emails (D-482, AC-NOTIFY-3, AC-NOTIFY-8): a record first, then its job. The job takes
 * a place in its line; with the day full the record waits for the next IST day, which the ticker
 * lets out in line order (the job's `pending`). A 429 or 5xx is tried again only by the queue.
 */
export function createQueuedEmails(options: QueuedEmailsOptions) {
  const { db, clock, caps, capsNow, transport, recipients, templates, keepDays, logger, onWarn } =
    options;
  const records = db.collection<EmailRecord>(EMAIL_JOBS);
  let jobs: ServiceJobs | undefined;
  const addressOf = (recipient: NonNullable<EmailRecord['recipient']>, app: App) =>
    'alerts' in recipient
      ? Promise.resolve(options.alertEmail)
      : recipients.emailOf({ accountId: recipient.accountId, app });

  const finish = async (id: ObjectId, set: Partial<EmailRecord>): Promise<void> => {
    await records.updateOne(
      { _id: id, status: 'pending' },
      { $set: { ...set, updatedAt: clock.now() } },
      { maxTimeMS: QUERY_MAX_TIME_MS },
    );
  };
  const fail = (id: ObjectId, failure: FailReason) => finish(id, { status: 'failed', failure });
  const waitFor = (id: ObjectId, sendDay: string) => finish(id, { sendDay });

  async function run(recordId: string): Promise<void> {
    if (!ObjectId.isValid(recordId))
      throw new RangeError('A send job has a record id that is not one.');
    const id = new ObjectId(recordId);
    const record = await records.findOne({ _id: id }, { maxTimeMS: QUERY_MAX_TIME_MS });
    if (record?.status !== 'pending') return;
    const now = clock.now();
    const today = istDay(now);
    if (record.sendDay > today) return;
    // It stays pending: the ticker lets it out in the morning.
    if (record.dayOnly === true && !isNoticeTime(now)) return;

    const queued = templates.get(record.template);
    if (queued === undefined || record.recipient === undefined) {
      logger.error(
        { recordId, template: record.template },
        'A queued email has no template it can use.',
      );
      await fail(id, 'refused');
      return;
    }
    // Before the cap: a template that cannot take its params costs no place of the day.
    const content = queued.template.render(queued.params.parse(record.params ?? {}) as never);
    const place = await caps.reserve(record.line, now, capsNow());
    if (!place.reserved) {
      await waitFor(id, nextIstDay(today));
      return;
    }
    if (place.warn) onWarn(place.day);

    let to: string | undefined;
    try {
      to = await addressOf(record.recipient, record.app);
    } catch (thrown) {
      // Nothing reached the provider, so the place goes back before the queue tries again (TASK 07 §3 rule 7).
      await caps.release(record.line, place.day);
      throw thrown;
    }
    if (to === undefined) {
      await caps.release(record.line, place.day);
      await fail(id, 'gone');
      return;
    }
    try {
      const sent = await transport.send({
        to,
        fromName: APP_NAMES[record.app],
        ...content,
        tags: [record.template],
      });
      await finish(id, { status: 'sent', providerMessageId: sent.messageId, sentAt: clock.now() });
    } catch (thrown) {
      if (!(thrown instanceof EmailNotSent)) throw thrown;
      if (thrown.refused) await caps.release(record.line, place.day);
      if (thrown.reason === 'noCredit') {
        // The provider's own day is spent: the next IST day, in line, like a full cap.
        await waitFor(id, nextIstDay(today));
        return;
      }
      if (!thrown.retryable) {
        logger.error({ recordId, status: thrown.status }, 'The provider refused a queued email.');
        await fail(id, thrown.reason);
        return;
      }
      const tries = record.tries + 1;
      if (tries >= JOB_ATTEMPTS) await fail(id, thrown.reason);
      else await finish(id, { tries });
      // The queue tries again after its wait; the last throw raises the job's alert.
      throw thrown;
    }
  }

  const sendKind: JobKind = defineJob({
    name: SEND_EMAIL_JOB,
    queue: 'light',
    async pending(pendingDb, limit) {
      const now = clock.now();
      const found = await pendingDb
        .collection<EmailRecord>(EMAIL_JOBS)
        .find(
          {
            status: 'pending',
            sendDay: { $lte: istDay(now) },
            ...(isNoticeTime(now) ? {} : { dayOnly: { $ne: true } }),
          },
          {
            projection: { _id: 1 },
            sort: { rank: 1, createdAt: 1 },
            limit,
            maxTimeMS: QUERY_MAX_TIME_MS,
          },
        )
        .toArray();
      return found.map((record) => record._id.toHexString());
    },
    run: (recordId) => run(recordId),
  });

  return {
    kind: sendKind,
    /** Called once the service's jobs are given to the process's queues (at start). */
    attach(serviceJobs: ServiceJobs): void {
      jobs = serviceJobs;
    },
    /** Records a queued email and puts its job on the queue. Its address is looked up at the send. */
    async queue(email: QueuedEmail): Promise<string> {
      const queued = templates.get(email.template);
      if (queued === undefined)
        throw new RangeError(`No queued email uses the template ${email.template}.`);
      const params = queued.params.parse(email.params);
      const now = clock.now();
      const record: EmailRecord = {
        _id: new ObjectId(email.id),
        kind: 'queued',
        line: email.line,
        rank: LINE_RANK[email.line],
        template: email.template,
        app: email.app,
        status: 'pending',
        sendDay: istDay(now),
        ...(email.dayOnly === true ? { dayOnly: true as const } : {}),
        recipient:
          email.recipient.kind === 'alerts'
            ? { alerts: true }
            : { accountId: email.recipient.accountId },
        params,
        tries: 0,
        createdAt: now,
        updatedAt: now,
        expireAt: new Date(now.getTime() + keepDays * DAY_MS),
      };
      const recordId = record._id.toHexString();
      try {
        await records.insertOne(record, { maxTimeMS: QUERY_MAX_TIME_MS });
      } catch (thrown) {
        // Asked before with this id: it is on its line already.
        if (email.id === undefined || !isDuplicateKey(thrown)) throw thrown;
      }
      // A job lost here is not an email lost: the ticker puts back what is pending (R-010).
      if (jobs === undefined) {
        logger.warn(
          { recordId },
          'A queued email waits for the ticker: the service has not started.',
        );
        return recordId;
      }
      await jobs.enqueue(sendKind, recordId).catch((error: unknown) => {
        logger.warn(
          { err: error, recordId },
          'A send job was not queued; the ticker will queue it.',
        );
      });
      return recordId;
    },
    run,
  };
}

export type QueuedEmails = ReturnType<typeof createQueuedEmails>;
