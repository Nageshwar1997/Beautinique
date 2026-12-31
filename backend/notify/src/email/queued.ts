import {
  JOB_ATTEMPTS,
  defineJob,
  type JobKind,
  type ServiceJobs,
} from '@beautinique/backend-events';
import { isDuplicateKey, QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { serviceUnavailable } from '@beautinique/backend-server-kit';
import { istDay, nextIstDay, type Clock } from '@beautinique/shared-clock';
import type { App } from '@beautinique/shared-contracts';
import { UnrecoverableError } from 'bullmq';
import { ObjectId, type ClientSession, type Db } from 'mongodb';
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
  readonly params: ZodType<Readonly<Record<string, string | number | undefined>>>;
  /**
   * How many days after it was asked for the email may still go; then it is `late` and never sent.
   * Longer than a day, so an email that waited for the next day's room still goes (D-142), and
   * shorter than its record's own end. The daily digest (D-140, not built yet) is the exception: it
   * ends when the next one is due, at 09:00 IST, and that one takes over what was not sent.
   */
  readonly maxAgeDays: number;
}

/** How long a queued email waits for a provider that is away before the owner hears of it. */
export const PROVIDER_AWAY_ALERT_MS = 60 * 60_000;
/** While it stays away, how long until it is told again (the alert counts, and is pushed again by its own rule). */
export const PROVIDER_AWAY_TELL_MS = 10 * 60_000;

/**
 * Who gets a queued email: identity gives the address at the send (docs/ARCHITECTURE.md §2.3, the
 * resolver), so notify keeps no copy of it. `undefined`: the account is not there any more. The
 * same for a push (SR-074): which of the sessions a browser was turned on in are still live. And for
 * the news of a place (D-549): who answers for each of some places now, in the order asked.
 */
export interface RecipientResolver {
  emailOf(recipient: { accountId: string; app: App }): Promise<string | undefined>;
  liveSessions(sessionIds: readonly string[]): Promise<readonly string[]>;
  areaStaff(places: readonly StaffedPlace[]): Promise<readonly PlaceStaff[]>;
}

/** A place by its codes: a hub's has its sub-district, a main warehouse's is its whole district. */
export interface StaffedPlace {
  stateCode: number;
  districtCode: number;
  subDistrictCode: number | null;
}

/** The accounts that answer for a place, level by level. */
export interface PlaceStaff {
  admins: readonly string[];
  superAdmins: readonly string[];
  stateAdmins: readonly string[];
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

/**
 * The values of an email as they are at its send, or `null` when nothing is left to say. An email waits
 * for the morning, for the next day's room or for the provider, and its news may be over by then.
 */
export type FreshParams = (email: {
  id: string;
  accountId: string;
  app: App;
}) => Promise<QueuedEmail['params'] | null>;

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
  /** For a template whose news may be over by the time its email goes: what it says now. */
  freshParams?: ReadonlyMap<string, FreshParams>;
  keepDays: number;
  logger: NotifyLogger;
  /** The one email that took the day past the warning share (D-142 rule 6). */
  onWarn: (day: string) => void;
  /** Emails have waited `PROVIDER_AWAY_ALERT_MS` because the provider is away; told again while it is. */
  onAway: () => Promise<void>;
  /** The provider takes the emails again; also told by the first email that a process sends. */
  onBack: () => Promise<void>;
}

const DAY_MS = 24 * 60 * 60_000;
// The queue waits by its own steps (D-468); an `AppError` of this code carries a wait.
const AWAY_SECONDS = 60;

/**
 * The queued emails (D-482, AC-NOTIFY-3, AC-NOTIFY-8): a record first, then its job. The job takes
 * a place in its line; with the day full the record waits for the next IST day, which the ticker
 * lets out in line order (the job's `pending`). A 429 or 5xx is tried again only by the queue, for as
 * long as the email's own age allows (`maxAgeDays`), and it holds one place of a day for all its tries.
 */
export function createQueuedEmails(options: QueuedEmailsOptions) {
  const { db, clock, caps, capsNow, transport, recipients, templates, keepDays, logger, onWarn } =
    options;
  const records = db.collection<EmailRecord>(EMAIL_JOBS);
  let jobs: ServiceJobs | undefined;
  // What this process has seen of the provider: when it last took an email, and whether the alert that
  // it is away may be open (at first it may: another process may have raised it).
  let lastSentAt = 0;
  let awayMayBeOpen = true;
  let awayToldAt = 0;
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

  /** The provider took an email: the alert that it is away is put right. */
  async function providerBack(record: EmailRecord): Promise<void> {
    lastSentAt = clock.now().getTime();
    if (!awayMayBeOpen && record.awayAt === undefined) return;
    awayMayBeOpen = true;
    try {
      await options.onBack();
      awayMayBeOpen = false;
      awayToldAt = 0;
    } catch (error) {
      logger.error({ err: error }, 'The alert of the email provider could not be put right.');
    }
  }

  /** The provider turned an email away for now: over an hour of it is an alert, told while it lasts. */
  async function providerAway(awayAt: Date): Promise<void> {
    const now = clock.now().getTime();
    if (now - Math.max(awayAt.getTime(), lastSentAt) < PROVIDER_AWAY_ALERT_MS) return;
    // Many emails may wait at once: one of them tells it for all.
    if (now - awayToldAt < PROVIDER_AWAY_TELL_MS) return;
    awayMayBeOpen = true;
    try {
      await options.onAway();
      awayToldAt = now;
    } catch (error) {
      logger.error({ err: error }, 'The alert of the email provider could not be raised.');
    }
  }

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
    if (now.getTime() - record.createdAt.getTime() > queued.maxAgeDays * DAY_MS) {
      logger.warn(
        { recordId, template: record.template },
        'A queued email is too old and is not sent.',
      );
      await fail(id, 'late');
      // The job ends here for good, so the owner hears of it like of any job that failed.
      throw new UnrecoverableError('A queued email was not sent in its time.');
    }
    // Before the cap: news that is over, or a template that cannot take its params, costs no place of
    // the day.
    const fresh = options.freshParams?.get(record.template);
    const params =
      fresh === undefined || !('accountId' in record.recipient)
        ? (record.params ?? {})
        : await fresh({ id: recordId, accountId: record.recipient.accountId, app: record.app });
    if (params === null) {
      await fail(id, 'over');
      return;
    }
    const content = queued.template.render(queued.params.parse(params) as never);
    // A try before this one that may have gone keeps its place, and this one is the same email.
    const held = record.placeDay === today;
    if (!held) {
      const place = await caps.reserve(record.line, now, capsNow());
      if (!place.reserved) {
        await waitFor(id, nextIstDay(today));
        return;
      }
      if (place.warn) onWarn(place.day);
    }
    const giveBack = async (): Promise<void> => {
      if (!held) await caps.release(record.line, today);
    };

    let to: string | undefined;
    try {
      to = await addressOf(record.recipient, record.app);
    } catch (thrown) {
      // Nothing reached the provider, so the place goes back before the queue tries again (TASK 07 §3 rule 7).
      await giveBack();
      throw thrown;
    }
    if (to === undefined) {
      await giveBack();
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
      if (thrown.refused) await giveBack();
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
      const place = thrown.refused ? {} : { placeDay: today };
      if (thrown.away) {
        logger.warn(
          { recordId, reason: thrown.reason, status: thrown.status },
          'A queued email waits: the provider is away.',
        );
        const awayAt = record.awayAt ?? now;
        await finish(id, { awayAt, ...place });
        await providerAway(awayAt);
        // Not one of the job's tries: the queue waits and tries again until the email is too old.
        throw serviceUnavailable(AWAY_SECONDS);
      }
      const tries = record.tries + 1;
      if (tries >= JOB_ATTEMPTS) await fail(id, thrown.reason);
      else await finish(id, { tries, ...place });
      // The queue tries again after its wait; the last throw raises the job's alert.
      throw thrown;
    }
    await providerBack(record);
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

  /** The record of a queued email, its template and values checked. */
  function recordOf(email: QueuedEmail): EmailRecord {
    const queued = templates.get(email.template);
    if (queued === undefined)
      throw new RangeError(`No queued email uses the template ${email.template}.`);
    const params = queued.params.parse(email.params);
    const now = clock.now();
    return {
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
  }

  return {
    kind: sendKind,
    /** Called once the service's jobs are given to the process's queues (at start). */
    attach(serviceJobs: ServiceJobs): void {
      jobs = serviceJobs;
    },
    /** Records a queued email and puts its job on the queue. Its address is looked up at the send. */
    async queue(email: QueuedEmail): Promise<string> {
      const record = recordOf(email);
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
    /**
     * Records a queued email in a transaction of its caller, so that it is there only with what it
     * tells of. The ticker puts its job on the queue: one put here could run before the commit.
     */
    async add(email: Omit<QueuedEmail, 'id'>, session: ClientSession): Promise<void> {
      await records.insertOne(recordOf(email), { session });
    },
    run,
  };
}

export type QueuedEmails = ReturnType<typeof createQueuedEmails>;
