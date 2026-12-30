// The gateway's own routes (docs/tasks/20-app-master/TASK.md §3 rules 2, 5 and 6, D-508, D-521,
// D-522): the owner's ops page, made of every service's part, and the work done on it; the kill
// switches and the settings, each kept by its owner service. The gateway joins the services, so it is the one place that may
// ask each of them (docs/ARCHITECTURE.md §2.4 rule 8).
import {
  array,
  boolean,
  discriminatedUnion,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  undefined as nothing,
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { SERVICES, type Service } from '../constants/services.ts';
import { COMMON_ERRORS, defineErrors } from '../error-codes.ts';
import type { KillSwitch } from '../kill-switch.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';
import { SETTING_UNITS } from '../setting.ts';
import { AUDIT_REASON_MAX, AUDIT_REASON_MIN } from './audit.ts';
import { catalogPermissions } from './catalog-access.ts';
import { identityKillSwitches, identityPermissions } from './identity.ts';
import { mediaKillSwitches, mediaPermissions } from './media.ts';
import { notifyPermissions } from './notify.ts';

/** The ops page (D-508): the owner and the Head of Operations. */
const opsStatusRead = definePermission({
  name: 'gateway.ops_status.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** A dead letter or a failed timer tried again, one at a time (D-508): the same two. */
const deadLetterRetry = definePermission({
  name: 'gateway.dead_letter.retry',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The day of the last backup, written by hand (D-508, docs/OPERATIONS.md §7 rule 6): the owner. */
const backupRecord = definePermission({
  name: 'gateway.backup.record',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** The kill switches and their state (SR-009, D-521): the owner's. */
const killSwitchRead = definePermission({
  name: 'gateway.kill_switch.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Turning a kill switch on or off: the owner's, with a fresh step-up (D-185). */
const killSwitchChange = definePermission({
  name: 'gateway.kill_switch.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * The settings and their values (SR-043, D-522): the owner's, with no code. Changing one is its
 * own service's permission, which the service checks (`<service>.settings.change`).
 */
const settingsRead = definePermission({
  name: 'gateway.settings.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

export const gatewayPermissions = Object.freeze({
  opsStatusRead,
  deadLetterRetry,
  backupRecord,
  killSwitchRead,
  killSwitchChange,
  settingsRead,
});

/**
 * Every kill switch, in the order of Master's page (SR-009, D-521). A switch joins with its flow, in
 * that flow's change: the customer sign-in with identity's, checkout with orders', payouts with
 * finance's.
 */
export const KILL_SWITCHES: readonly KillSwitch[] = Object.freeze([
  ...Object.values(identityKillSwitches),
  ...Object.values(mediaKillSwitches),
]);

/**
 * The services whose settings Master changes, in the order of its page's tabs (D-522): each keeps
 * them in its own `settings`. A service joins with its first setting.
 */
export const SETTINGS_SERVICES: readonly Service[] = Object.freeze([
  'identity',
  'notify',
  'media',
  'catalog',
]);

/** The permission that changes each one's settings, which the service checks itself (SR-071). */
export const SETTINGS_CHANGE_PERMISSIONS = Object.freeze({
  identity: identityPermissions.settingsChange,
  notify: notifyPermissions.settingsChange,
  media: mediaPermissions.settingsChange,
  catalog: catalogPermissions.settingsChange,
});

/**
 * The work of the ops page that audit keeps (D-508): who tried what again, and the backup's day.
 * The gateway writes each entry itself, before the work (D-486 rule 5); a backup's note stays hidden.
 */
export const gatewayAuditActions = defineAuditActions('gateway', {
  'deadLetter.retried': {
    description: 'A dead letter was tried again from the ops page: its producer delivers it now.',
    shown: ['subscriber', 'status'],
  },
  'failedTimer.retried': {
    description: 'A failed timer was tried again from the ops page, and its chain goes on.',
    shown: ['ref', 'status'],
  },
  'backup.recorded': {
    description: 'The day of the last backup was written by hand on the ops page.',
    shown: ['day'],
  },
});

/** The most dead letters, and failed timers, of one service that the page shows. */
export const OPS_ITEMS_MAX = 20;
/** The most daily jobs of one service. */
export const DAILY_JOBS_MAX = 50;
/** The wakes the page shows: those of the last day. */
export const WAKES_WINDOW_HOURS = 24;
/** The most wakes of that day: the window wakes the server 14 times (docs/OPERATIONS.md §5 rule 4). */
export const WAKES_MAX = 48;
/** A backup's note, at most. */
export const BACKUP_NOTE_MAX = 120;
/** A backup older than this many days is red (D-323). */
export const BACKUP_STALE_DAYS = 8;

const OBJECT_ID = /^[a-f0-9]{24}$/;
const IST_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** `<service>.<thing>.<work>`, like a timer's kind in `backend-events`. */
const TIMER_KIND = /^[a-z]+(\.[a-z][A-Za-z0-9]*){2}$/;
/** `<service>` or `<service>.<name>`, like a subscriber in `backend-events`. */
const SUBSCRIBER = /^[a-z]+(\.[a-z][A-Za-z0-9]{0,63})?$/;

const time = (name: string) => iso.datetime(`${name} is an ISO date and time in UTC.`);
const istDay = (name: string) =>
  string(`${name} is required.`).regex(IST_DAY, `${name} is an IST day, YYYY-MM-DD.`);
const service = (name: string) => enumOf(SERVICES, `${name} is a service of the list.`);
const eventId = string('eventId is required.').regex(OBJECT_ID, 'eventId is an event’s id.');
const subscriber = string('subscriber is required.').regex(
  SUBSCRIBER,
  'subscriber is <service> or <service>.<name>.',
);
const timerKind = string('kind is required.')
  .max(64, 'kind is 64 characters or less.')
  .regex(TIMER_KIND, 'kind is <service>.<thing>.<work>.');
const timerRef = string('ref is required.')
  .min(1, 'ref is 1 to 128 characters.')
  .max(128, 'ref is 1 to 128 characters.');

/** An event that a subscriber could not take after its last try, not dealt with yet. */
export const deadLetterItemSchema = strictObject({
  eventId,
  subscriber,
  producer: service('producer'),
  type: string(),
  /** The handler's error: its type and code, never its message (the values may be in it). */
  error: strictObject({ type: string(), code: string().nullable() }),
  attempts: int().min(1),
  failedAt: time('failedAt'),
});

/** A timer that failed after its last try: its chain waits for it (a daily job's next day too). */
export const failedTimerItemSchema = strictObject({
  kind: timerKind,
  ref: timerRef,
  attempts: int().min(0),
  dueAt: time('dueAt'),
});

/** The states of a daily job: its chain goes on, it stopped at a failed day, or it has not begun. */
export const DAILY_JOB_STATES = ['running', 'failed', 'not_started'] as const;

/** A daily job and its last whole IST day (docs/OPERATIONS.md §5 rule 7). */
export const dailyJobSchema = strictObject({
  kind: timerKind,
  lastDoneDay: istDay('lastDoneDay').nullable(),
  state: enumOf(DAILY_JOB_STATES),
});

/** One service's part of the ops page, as its facade gives it (D-508). */
export const serviceOpsSchema = strictObject({
  /** The end of its ticker's last whole pass in this process; `null` before the first. */
  lastSweepAt: time('lastSweepAt').nullable(),
  dailyJobs: array(dailyJobSchema).max(DAILY_JOBS_MAX),
  deadLetters: strictObject({
    open: int().min(0),
    items: array(deadLetterItemSchema).max(OPS_ITEMS_MAX),
  }),
  failedTimers: array(failedTimerItemSchema).max(OPS_ITEMS_MAX),
});

/** A wake of the server: when the process began, and when its services' first pass was done. */
export const wakeSchema = strictObject({
  bootedAt: time('bootedAt'),
  sweptAt: time('sweptAt').nullable(),
  version: string().max(40),
});

/** The day of the last backup, as the owner wrote it. */
export const backupSchema = strictObject({
  day: istDay('day'),
  note: string().max(BACKUP_NOTE_MAX),
  recordedAt: time('recordedAt'),
});

/** What logs keeps for the page: the wakes of the last day, the newest first, and the last backup. */
export const opsRecordsSchema = strictObject({
  wakes: array(wakeSchema).max(WAKES_MAX),
  backup: backupSchema.nullable(),
});

const notAnswering = literal('not_answering');

/** The ops page (D-508): each service's part, or that it did not answer; one that fails leaves the rest. */
export const opsStatusSchema = strictObject({
  at: time('at'),
  records: discriminatedUnion('state', [
    strictObject({ state: literal('answered'), ...opsRecordsSchema.shape }),
    strictObject({ state: notAnswering }),
  ]),
  services: array(
    discriminatedUnion('state', [
      strictObject({
        service: service('service'),
        state: literal('answered'),
        ops: serviceOpsSchema,
      }),
      strictObject({ service: service('service'), state: notAnswering }),
    ]),
  ).max(SERVICES.length),
});

/** A kill switch's key: `<service>.<name>` (D-521). */
const KILL_SWITCH_KEY = /^[a-z]+\.[a-z][A-Za-z0-9]{0,63}$/;
const killSwitchKey = string('key is required.').regex(
  KILL_SWITCH_KEY,
  'key is a kill switch’s <service>.<name>.',
);
const accountId = string().regex(OBJECT_ID);

/** A kill switch as its owner service keeps it: off, with no change, until the owner turns it on. */
export const killSwitchStateSchema = strictObject({
  key: killSwitchKey,
  on: boolean(),
  /** The last change; `null` while it has never been changed. */
  changedAt: time('changedAt').nullable(),
  /** The account of the last change. */
  changedBy: accountId.nullable(),
});

const killSwitchWords = {
  key: killSwitchKey,
  service: service('service'),
  title: string(),
  message: string(),
  description: string(),
};

/** Master's page of kill switches (D-521): each with its state, or that its service did not answer. */
export const killSwitchesSchema = strictObject({
  at: time('at'),
  switches: array(
    discriminatedUnion('state', [
      strictObject({
        ...killSwitchWords,
        state: literal('answered'),
        on: boolean(),
        changedAt: time('changedAt').nullable(),
        changedBy: accountId.nullable(),
      }),
      strictObject({ ...killSwitchWords, state: literal('not_answering') }),
    ]),
  ),
});

/** A setting's key: `<service>.<name>`, with more names after a dot (D-522). */
const SETTING_KEY = /^[a-z]+(\.[a-z][A-Za-z0-9]{0,39}){1,5}$/;
const settingKey = string('key is required.')
  .max(120, 'key is 120 characters or less.')
  .regex(SETTING_KEY, 'key is a setting’s <service>.<name>.');

/** Where a setting's value comes from (D-522). */
export const SETTING_SOURCES = [
  /** Never changed, or sent back to it. */
  'default',
  /** The owner's value. */
  'set',
  /** A kept value that no longer fits the setting: its default is used, and the page says so. */
  'fallback',
] as const;

/** One setting as its owner service gives it: its words, its bounds and its value now (D-522). */
export const settingStateSchema = strictObject({
  key: settingKey,
  group: string(),
  title: string(),
  description: string(),
  unit: enumOf(SETTING_UNITS),
  min: int(),
  max: int(),
  value: int(),
  defaultValue: int(),
  source: enumOf(SETTING_SOURCES),
  /** The last change; `null` while it has never been changed. */
  changedAt: time('changedAt').nullable(),
  /** The account of the last change. */
  changedBy: accountId.nullable(),
});

/** A setting that changes only with a release (the gateway's, D-522): its value, line by line. */
export const releaseSettingSchema = strictObject({
  key: settingKey,
  group: string(),
  title: string(),
  description: string(),
  lines: array(strictObject({ label: string(), value: string() })).max(40),
});

/**
 * Master's page of settings (D-522): each service's, or that it did not answer, in the order of
 * `SETTINGS_SERVICES`; and the gateway's, which change only with a release.
 */
export const settingsPageSchema = strictObject({
  at: time('at'),
  services: array(
    discriminatedUnion('state', [
      strictObject({
        service: service('service'),
        state: literal('answered'),
        settings: array(settingStateSchema).max(200),
      }),
      strictObject({ service: service('service'), state: notAnswering }),
    ]),
  ).max(SERVICES.length),
  release: array(releaseSettingSchema).max(40),
});

/** The gateway's own answers (D-508). */
export const gatewayErrors = defineErrors('gateway', {
  /** The dead letter or the failed timer is not there to try: dealt with, or never stuck. */
  NOTHING_TO_RETRY: 409,
  /** A backup's day after today (IST). */
  BACKUP_DAY_AHEAD: 422,
});

const noBody = nothing('The answer has no body.');
const NOTHING_TO_RETRY = { GATEWAY_NOTHING_TO_RETRY: gatewayErrors.GATEWAY_NOTHING_TO_RETRY };

/** Every route of the gateway's own (D-508): only the Master app's. */
export const gatewayRoutes = Object.freeze({
  opsStatus: defineRoute({
    id: 'gateway.ops_status.read',
    method: 'GET',
    path: '/api/v1/gateway/ops-status',
    summary:
      "The ops page: the wakes, each service's sweeps, daily jobs and stuck work, the backup.",
    apps: ['master'],
    permission: opsStatusRead,
    rateLimit: 'read',
    response: opsStatusSchema,
  }),
  retryDeadLetter: defineRoute({
    id: 'gateway.dead_letter.retry',
    method: 'POST',
    path: '/api/v1/gateway/dead-letters/retry',
    summary: 'Tries one dead letter again: its producer delivers it now, and the try is audited.',
    apps: ['master'],
    permission: deadLetterRetry,
    rateLimit: 'write',
    body: { producer: service('producer'), eventId, subscriber },
    response: noBody,
    status: 204,
    errors: NOTHING_TO_RETRY,
  }),
  retryFailedTimer: defineRoute({
    id: 'gateway.failed_timer.retry',
    method: 'POST',
    path: '/api/v1/gateway/failed-timers/retry',
    summary: 'Tries one failed timer again now, and its chain goes on; the try is audited.',
    apps: ['master'],
    permission: deadLetterRetry,
    rateLimit: 'write',
    body: { service: service('service'), kind: timerKind, ref: timerRef },
    response: noBody,
    status: 204,
    errors: NOTHING_TO_RETRY,
  }),
  recordBackup: defineRoute({
    id: 'gateway.backup.record',
    method: 'PUT',
    path: '/api/v1/gateway/backup',
    summary: 'Writes the day of the last backup, by hand (docs/OPERATIONS.md §7 rule 6).',
    apps: ['master'],
    permission: backupRecord,
    rateLimit: 'write',
    body: {
      day: istDay('day'),
      note: string('note is text.')
        .trim()
        .max(BACKUP_NOTE_MAX, `note is ${String(BACKUP_NOTE_MAX)} characters or less.`),
    },
    response: noBody,
    status: 204,
    errors: { GATEWAY_BACKUP_DAY_AHEAD: gatewayErrors.GATEWAY_BACKUP_DAY_AHEAD },
  }),
  killSwitches: defineRoute({
    id: 'gateway.kill_switch.read',
    method: 'GET',
    path: '/api/v1/gateway/kill-switches',
    summary: 'Every kill switch, with its state from its owner service (SR-009).',
    apps: ['master'],
    permission: killSwitchRead,
    rateLimit: 'read',
    response: killSwitchesSchema,
  }),
  setKillSwitch: defineRoute({
    id: 'gateway.kill_switch.change',
    method: 'PUT',
    path: '/api/v1/gateway/kill-switches/:key',
    summary:
      'Turns one kill switch on or off in its owner service, with its audit entry; on raises an alert.',
    apps: ['master'],
    permission: killSwitchChange,
    rateLimit: 'write',
    params: { key: killSwitchKey },
    body: { on: boolean('on is true or false.') },
    response: killSwitchStateSchema,
  }),
  settings: defineRoute({
    id: 'gateway.settings.read',
    method: 'GET',
    path: '/api/v1/gateway/settings',
    summary:
      'Every setting with its value, from its owner service, and the ones of a release (D-522).',
    apps: ['master'],
    permission: settingsRead,
    rateLimit: 'read',
    response: settingsPageSchema,
  }),
  setSetting: defineRoute({
    id: 'gateway.settings.change',
    method: 'PUT',
    path: '/api/v1/gateway/settings/:key',
    summary:
      'Changes one setting in its owner service, which checks its own permission and a fresh code, with its audit entry and the reason; null sends it back to its default.',
    apps: ['master'],
    permission: settingsRead,
    // The key's service checks its own; Master's session carries them, for its "Change".
    ownerChecks: Object.values(SETTINGS_CHANGE_PERMISSIONS),
    rateLimit: 'write',
    params: { key: settingKey },
    body: {
      value: int('value is a whole number.').nullable(),
      reason: string('reason is required.')
        .trim()
        .min(AUDIT_REASON_MIN, `reason is ${String(AUDIT_REASON_MIN)} characters or more.`)
        .max(AUDIT_REASON_MAX, `reason is ${String(AUDIT_REASON_MAX)} characters or less.`),
    },
    response: settingStateSchema,
    // A number that does not go together with another setting of its service.
    errors: { UNPROCESSABLE: COMMON_ERRORS.UNPROCESSABLE },
  }),
});

/** The routes of the gateway as one list, for the route manifest and the OpenAPI document. */
export const GATEWAY_ROUTES = Object.freeze(Object.values(gatewayRoutes));
