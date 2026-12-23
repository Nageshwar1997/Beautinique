import { istDay, istDayStart, istHour } from '@beautinique/shared-clock';

/** The hours of a person's news that can wait (D-541 rule 3): 9:00 am to 9:00 pm IST. */
export const NOTICE_FROM_HOUR = 9;
export const NOTICE_TO_HOUR = 21;

const HOUR_MS = 3_600_000;

/** Whether such news may go now, by push or by email. */
export function isNoticeTime(at: Date): boolean {
  const hour = istHour(at);
  return hour >= NOTICE_FROM_HOUR && hour < NOTICE_TO_HOUR;
}

/**
 * How long a push service keeps such a push for a phone that is off: until 9:00 pm, so it does not
 * ring at night, and an hour at the least.
 */
export function noticeTtlSeconds(at: Date): number {
  const end = istDayStart(istDay(at)).getTime() + NOTICE_TO_HOUR * HOUR_MS;
  return Math.max(3_600, Math.floor((end - at.getTime()) / 1_000));
}
