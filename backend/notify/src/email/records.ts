import { defineCollection } from '@beautinique/backend-mongo';
import type { App } from '@beautinique/shared-contracts';
import type { ObjectId } from 'mongodb';

import { EMAIL_DAY_COUNTS, EMAIL_LINES, type EmailLine } from './caps.ts';
import type { NotSentReason } from './transport.ts';

export const EMAIL_JOBS = 'email_jobs';

export const EMAIL_STATUSES = ['pending', 'sent', 'failed'] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

/**
 * Why a record was not sent, for good: what the provider said, that the person is not there any more,
 * that it could not go while it was still worth sending (`late`), or that what it says is over (`over`).
 */
export type FailReason = NotSentReason | 'gone' | 'late' | 'over';

/**
 * One email's record (TASK 07 §5, D-482): never its code and never its address. A code's email is
 * `direct` (sent in the call, recorded after); every other email is `queued`, sent by its job, whose
 * id is this record's id (§10.7 rule 3), to its recipient as identity gives them at the send.
 */
export interface EmailRecord {
  _id: ObjectId;
  kind: 'direct' | 'queued';
  line: EmailLine;
  /** `LINE_RANK` of the line: the next day's line is let out in this order. */
  rank: number;
  /** The template's id, like `code@1`. */
  template: string;
  app: App;
  status: EmailStatus;
  /** The IST day on which a pending email may go: today, or a later day when a cap was full. */
  sendDay: string;
  /** Queued only: news that can wait goes only from 9:00 am to 9:00 pm IST (D-541 rule 3). */
  dayOnly?: true;
  /** Queued only: whose email it is, by account, or the owner's address of the grave alerts. */
  recipient?: { accountId: string } | { alerts: true };
  /** Queued only: the template's values, with no personal data (order number, status). */
  params?: Readonly<Record<string, string | number | undefined>>;
  /** A code's purpose, for a direct email. */
  purpose?: string;
  /** The tries of its job, of `JOB_ATTEMPTS`; a try while the provider is away is none (`awayAt`). */
  tries: number;
  /** Queued only: when the provider first turned it back for now (429, 5xx, no answer). */
  awayAt?: Date;
  /** Queued only: the IST day whose cap it has a place of, for a try that may have gone. */
  placeDay?: string;
  providerMessageId?: string;
  failure?: FailReason;
  createdAt: Date;
  updatedAt: Date;
  sentAt?: Date;
  expireAt: Date;
}

const DAY = { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };

/** The emails' records: what was sent and what waits, with no code and no address. */
export const emailJobsCollection = defineCollection({
  name: EMAIL_JOBS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: [
      'kind',
      'line',
      'rank',
      'template',
      'app',
      'status',
      'sendDay',
      'tries',
      'createdAt',
      'expireAt',
    ],
    properties: {
      kind: { enum: ['direct', 'queued'] },
      line: { enum: [...EMAIL_LINES] },
      rank: { bsonType: 'int', minimum: 0 },
      template: { bsonType: 'string' },
      status: { enum: [...EMAIL_STATUSES] },
      sendDay: DAY,
      dayOnly: { bsonType: 'bool' },
      tries: { bsonType: 'int', minimum: 0 },
      awayAt: { bsonType: 'date' },
      placeDay: DAY,
      createdAt: { bsonType: 'date' },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [
    {
      // The next day's line: pending records, by line and age, that may go by today.
      name: 'status_rank_createdAt_sendDay',
      key: { status: 1, rank: 1, createdAt: 1, sendDay: 1 },
    },
    {
      // An account's delete takes its queued emails (TASK 07 §4 rule 4).
      name: 'recipientAccountId',
      key: { 'recipient.accountId': 1 },
      partialFilterExpression: { 'recipient.accountId': { $exists: true } },
    },
    { name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 },
  ],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: {
    run: async ({ db, session, accountId }) => {
      await db
        .collection(EMAIL_JOBS)
        .deleteMany({ 'recipient.accountId': accountId.toHexString() }, { session });
    },
  },
});

/** The IST days' counts of the caps (D-142): no personal data. */
export const emailDayCountsCollection = defineCollection({
  name: EMAIL_DAY_COUNTS,
  retention: 'tech',
  schema: {
    bsonType: 'object',
    required: ['total', 'nonOtp', 'otp', 'alert', 'recall', 'money', 'other', 'expireAt'],
    properties: {
      _id: DAY,
      total: { bsonType: 'int', minimum: 0 },
      nonOtp: { bsonType: 'int', minimum: 0 },
      expireAt: { bsonType: 'date' },
    },
  },
  indexes: [{ name: 'expireAt_ttl', key: { expireAt: 1 }, expireAfterSeconds: 0 }],
  expiry: { ttlIndex: 'expireAt_ttl' },
  accountDelete: { none: 'Only counts of a day, with no account in them.' },
});
