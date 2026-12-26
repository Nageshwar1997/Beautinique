import type { NextSettings, Settings } from '@beautinique/backend-events';

import { alertSettings } from './alerts/alerts.ts';
import { emailCapSettings, type EmailCaps } from './email/caps.ts';
import { inboxSettings, type InboxDays } from './inbox/inbox.ts';

/**
 * Every setting of notify that Master changes (D-522), in the order of its page: the email day
 * limits, the alerts, then the inbox.
 */
export const NOTIFY_SETTINGS = Object.freeze([
  ...Object.values(emailCapSettings),
  alertSettings.repeatMinutes,
  ...Object.values(inboxSettings),
]);

const CAP_ROOM_KEYS: readonly string[] = [
  emailCapSettings.dayTotal.key,
  emailCapSettings.otpReserved.key,
];

/**
 * The room for codes and grave alerts must leave a place for the other lines (D-142 rule 1): with
 * none left a recall and a money email would wait for ever, day after day.
 */
export function checkNotifySettings(key: string, next: NextSettings): string | undefined {
  if (!CAP_ROOM_KEYS.includes(key)) return undefined;
  return next(emailCapSettings.dayTotal) - next(emailCapSettings.otpReserved) >= 1
    ? undefined
    : 'The room kept for codes must be smaller than the emails in a day.';
}

/** The day's caps now, from the process's copy (D-522). */
export const capsOf = (settings: Settings): EmailCaps => ({
  dayTotal: settings.get(emailCapSettings.dayTotal),
  otpReserved: settings.get(emailCapSettings.otpReserved),
  otherMax: settings.get(emailCapSettings.otherMax),
  alertMax: settings.get(emailCapSettings.alertMax),
  warnPercent: settings.get(emailCapSettings.warnPercent),
});

/** How long inbox items stay now, from the process's copy (D-522). */
export const inboxDaysOf = (settings: Settings): InboxDays => ({
  accountDays: settings.get(inboxSettings.accountDays),
  boxDays: settings.get(inboxSettings.boxDays),
});
