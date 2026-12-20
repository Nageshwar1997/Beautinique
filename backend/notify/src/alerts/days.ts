import { QUERY_MAX_TIME_MS } from '@beautinique/backend-mongo';
import { addIstDays, istDay, type Clock } from '@beautinique/shared-clock';
import { ALERT_DAYS } from '@beautinique/shared-contracts';
import type { Db } from 'mongodb';

import { INBOX, type InboxItem } from '../inbox/records.ts';
import type { AlertDevices } from '../push/subscriptions.ts';
import { fingerprintOf, type AlertWho } from './alerts.ts';

/** The day summaries the card looks for: each is raised the next morning, keyed by its own day. */
const LOGS_SUMMARY = { kind: 'logs.day.summary', service: 'logs' } as const satisfies AlertWho;
const AUDIT_SUMMARY = { kind: 'audit.day.summary', service: 'audit' } as const satisfies AlertWho;

/** One day of the Ops page's "Last 7 days" (D-526), as `alertDaysSchema` carries it. */
export interface AlertDay {
  day: string;
  logsSummary: boolean;
  /** `null` for an account that does not read the security box. */
  auditSummary: boolean | null;
  /** The alert devices the day's test push was owed to. */
  devices: number;
  /** Of them, the ones the push service took it for. */
  pushed: number;
}

export interface AlertDaysOptions {
  db: Db;
  clock: Clock;
  devices: AlertDevices;
}

/**
 * The alerts' own beat (docs/OPERATIONS.md §7 rule 9, D-526): for each of the last 7 whole IST days,
 * the newest first, whether its summaries reached their boxes and how many alert devices the push
 * service took its daily test push for. A device counts from the day after it subscribed, or from a
 * day it has a test push of; a missed day is one with no push at all, which nothing else shows.
 */
export function createAlertDays({ db, clock, devices }: AlertDaysOptions) {
  const items = db.collection<InboxItem>(INBOX);

  return async function alertDays(security: boolean): Promise<AlertDay[]> {
    const today = istDay(clock.now());
    const days = Array.from({ length: ALERT_DAYS }, (_, back) => addIstDays(today, -(back + 1)));
    const wanted = days.flatMap((day) => [
      fingerprintOf({ ...LOGS_SUMMARY, key: day }),
      ...(security ? [fingerprintOf({ ...AUDIT_SUMMARY, key: day })] : []),
    ]);
    // At most 14 fingerprints, on the box's fingerprint index; only the fingerprint comes back.
    const found = await items
      .find(
        { 'alert.fingerprint': { $in: wanted } },
        { projection: { _id: 0, 'alert.fingerprint': 1 }, maxTimeMS: QUERY_MAX_TIME_MS },
      )
      .toArray();
    const seen = new Set(found.map((item) => item.alert?.fingerprint));
    // A few devices at most (the owner's and the Head of Operations'); a day's later push wins.
    const pushes = (await devices.all()).map((sub) => ({
      since: istDay(sub.updatedAt),
      tests: new Map((sub.testDays ?? []).map((test) => [test.day, test.ok])),
    }));
    return days.map((day) => {
      const owed = pushes.filter(({ since, tests }) => tests.has(day) || since < day);
      return {
        day,
        logsSummary: seen.has(fingerprintOf({ ...LOGS_SUMMARY, key: day })),
        auditSummary: security ? seen.has(fingerprintOf({ ...AUDIT_SUMMARY, key: day })) : null,
        devices: owed.length,
        pushed: owed.filter(({ tests }) => tests.get(day) === true).length,
      };
    });
  };
}

export type AlertDays = ReturnType<typeof createAlertDays>;
