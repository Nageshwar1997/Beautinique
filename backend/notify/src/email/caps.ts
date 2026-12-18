import { istDay, istDayStart } from '@beautinique/shared-clock';
import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { defineSetting, notifyPermissions } from '@beautinique/shared-contracts';
import type { Db, Filter, MongoServerError } from 'mongodb';
import { int } from 'zod';

export const EMAIL_DAY_COUNTS = 'email_day_counts';

/**
 * The lines of the emails, in the order they get a place (D-142, D-240, SR-078, D-482): codes,
 * the owner's grave alert, a recall, money, and the rest.
 */
export const EMAIL_LINES = ['otp', 'alert', 'recall', 'money', 'other'] as const;
export type EmailLine = (typeof EMAIL_LINES)[number];

/** A line's place in the order: the lower goes first when the next day's line is let out. */
export const LINE_RANK: Readonly<Record<EmailLine, number>> = Object.freeze({
  otp: 0,
  alert: 1,
  recall: 2,
  money: 3,
  other: 4,
});

// The lines that take the codes' set-aside room: the rest share what is left of the day.
const RESERVED_LINES: ReadonlySet<EmailLine> = new Set(['otp', 'alert']);

const count = (key: string, max: number) =>
  int(`${key} is a whole number.`)
    .min(1, `${key} is 1 or more.`)
    .max(max, `${key} is ${String(max)} or less.`);

/** The day's caps, settings of notify (D-142's numbers are examples; the owner changes them). */
export const emailCapSettings = {
  dayTotal: defineSetting({
    key: 'notify.email.dayTotal',
    title: 'Emails in a day',
    group: 'Email day limits',
    unit: 'count',
    change: notifyPermissions.settingsChange,
    schema: count('notify.email.dayTotal', 100_000),
    defaultValue: 300,
    description: "All emails of an IST day: the provider's day limit (Brevo's free plan, D-028).",
  }),
  otpReserved: defineSetting({
    key: 'notify.email.otpReserved',
    title: 'Room kept for codes and grave alerts',
    group: 'Email day limits',
    unit: 'count',
    change: notifyPermissions.settingsChange,
    schema: count('notify.email.otpReserved', 100_000),
    defaultValue: 60,
    description:
      'The room of the day that only codes (and the owner’s grave alerts) take (D-142 rule 1).',
  }),
  otherMax: defineSetting({
    key: 'notify.email.otherMax',
    title: 'Other emails in a day',
    group: 'Email day limits',
    unit: 'count',
    change: notifyPermissions.settingsChange,
    schema: count('notify.email.otherMax', 100_000),
    defaultValue: 120,
    description: 'The most emails of the "other" line in a day (D-142 rule 2).',
  }),
  alertMax: defineSetting({
    key: 'notify.email.alertMax',
    title: 'Grave alert emails in a day',
    group: 'Email day limits',
    unit: 'count',
    change: notifyPermissions.settingsChange,
    schema: count('notify.email.alertMax', 1_000),
    defaultValue: 5,
    description: "The most of the owner's grave alert emails in a day (SR-078).",
  }),
  warnPercent: defineSetting({
    key: 'notify.email.warnPercent',
    title: 'Warning at this share of the day',
    group: 'Email day limits',
    unit: 'percent',
    change: notifyPermissions.settingsChange,
    schema: count('notify.email.warnPercent', 100),
    defaultValue: 80,
    description:
      'At this share of the day the owner and the Head of Operations are warned (D-142 rule 6).',
  }),
} as const;

export interface EmailCaps {
  readonly dayTotal: number;
  readonly otpReserved: number;
  readonly otherMax: number;
  readonly alertMax: number;
  readonly warnPercent: number;
}

/** The caps at their defaults (D-482): what they are until the owner changes them from Master (D-522). */
export const DEFAULT_CAPS: EmailCaps = Object.freeze({
  dayTotal: emailCapSettings.dayTotal.defaultValue,
  otpReserved: emailCapSettings.otpReserved.defaultValue,
  otherMax: emailCapSettings.otherMax.defaultValue,
  alertMax: emailCapSettings.alertMax.defaultValue,
  warnPercent: emailCapSettings.warnPercent.defaultValue,
});

// The day of the cap turns at IST midnight (D-482): shared-clock's IST days.
const DAY_MS = 24 * 60 * 60_000;

/** One IST day's counts: all, each line, and the lines outside the codes' room. */
export interface DayCount {
  _id: string;
  total: number;
  nonOtp: number;
  otp: number;
  alert: number;
  recall: number;
  money: number;
  other: number;
  /** When the day passed the warning share; set once. */
  warnedAt?: Date;
  /** The record goes by TTL after this. */
  expireAt: Date;
}

/** Whether a place was taken, and whether this place took the day past the warning share. */
export interface Reservation {
  reserved: boolean;
  day: string;
  /** True for the one email that took the day past the warning share (D-142 rule 6). */
  warn: boolean;
}

/** The filter of a day's count that has room for one more email of `line`. */
export function roomFilter(day: string, line: EmailLine, caps: EmailCaps): Filter<DayCount> {
  const filter: Filter<DayCount> = { _id: day, total: { $lt: caps.dayTotal } };
  if (line === 'alert') filter.alert = { $lt: caps.alertMax };
  if (!RESERVED_LINES.has(line)) filter.nonOtp = { $lt: caps.dayTotal - caps.otpReserved };
  if (line === 'other') filter.other = { $lt: caps.otherMax };
  return filter;
}

type CountField = 'total' | 'nonOtp' | EmailLine;

function incrementOf(line: EmailLine, by: 1 | -1): Partial<Record<CountField, number>> {
  return RESERVED_LINES.has(line)
    ? { total: by, [line]: by }
    : { total: by, nonOtp: by, [line]: by };
}

const DUPLICATE_KEY = 11000;
const isDuplicate = (error: unknown) => (error as Partial<MongoServerError>).code === DUPLICATE_KEY;

/**
 * The cap of the day (docs/ARCHITECTURE.md §10.7 rule 3): one document a day, and a place is one
 * conditional `$inc`, so emails sent at once never take the count past its cap (AC-NOTIFY-3).
 */
export function createDayCaps(db: Db, { keepDays }: { keepDays: number }) {
  const counts = db.collection<DayCount>(EMAIL_DAY_COUNTS);

  async function ensureDay(day: string): Promise<void> {
    const zero = { total: 0, nonOtp: 0, otp: 0, alert: 0, recall: 0, money: 0, other: 0 };
    const expireAt = new Date(istDayStart(day).getTime() + (keepDays + 1) * DAY_MS);
    try {
      await counts.updateOne(
        { _id: day },
        { $setOnInsert: { ...zero, expireAt } },
        { upsert: true, maxTimeMS: QUERY_MAX_TIME_MS },
      );
    } catch (error) {
      // Two first emails of a day at once: the other one made the document.
      if (!isDuplicate(error)) throw error;
    }
  }

  return {
    /** Takes a place of `line` in the IST day of `now`, if the day has room. */
    async reserve(line: EmailLine, now: Date, caps: EmailCaps): Promise<Reservation> {
      const day = istDay(now);
      await ensureDay(day);
      const after = await counts.findOneAndUpdate(
        roomFilter(day, line, caps),
        { $inc: incrementOf(line, 1) },
        { returnDocument: 'after', maxTimeMS: QUERY_MAX_TIME_MS },
      );
      if (after === null) return { reserved: false, day, warn: false };
      const warnAt = Math.ceil((caps.dayTotal * caps.warnPercent) / 100);
      if (after.total < warnAt || after.warnedAt !== undefined)
        return { reserved: true, day, warn: false };
      const marked = await counts.updateOne(
        { _id: day, warnedAt: { $exists: false } },
        { $set: { warnedAt: now } },
        { maxTimeMS: QUERY_MAX_TIME_MS },
      );
      return { reserved: true, day, warn: marked.modifiedCount === 1 };
    },
    /** Gives a place back: the provider surely did not take the email (D-482). */
    async release(line: EmailLine, day: string): Promise<void> {
      await counts.updateOne(
        { _id: day, total: { $gt: 0 }, [line]: { $gt: 0 } },
        { $inc: incrementOf(line, -1) },
        { maxTimeMS: QUERY_MAX_TIME_MS },
      );
    },
    /** A day's counts, or `undefined` before its first email. */
    async countOf(day: string): Promise<DayCount | undefined> {
      return (await counts.findOne({ _id: day }, { maxTimeMS: QUERY_MAX_TIME_MS })) ?? undefined;
    },
  };
}

export type DayCaps = ReturnType<typeof createDayCaps>;
