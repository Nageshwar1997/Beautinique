import type { AlertBox } from '@beautinique/shared-contracts';

/** How grave an alert is (docs/OPERATIONS.md §7 rule 3): 1 push and email, 2 push, 3 the box only. */
export type Severity = 1 | 2 | 3;

export interface AlertKind {
  readonly box: AlertBox;
  readonly severity: Severity;
  /** What the owner reads: fixed text, never a value of the alert (D-483). */
  readonly title: string;
  /**
   * A note to read, with nothing to put right, like a day's summary (D-510): never among the open
   * alerts, still in its box and its unread count.
   */
  readonly note?: true;
}

/**
 * The alerts that the services may raise, a closed list (D-483): each kind says its box, its
 * severity and its title, so no caller sends free text or a wrong severity. A service adds its
 * kinds here as it joins (audit's chain, logs' errors, identity's refresh reuse...).
 */
export const ALERT_KINDS = Object.freeze({
  'audit.chain.broken': {
    box: 'security',
    severity: 1,
    title: 'The audit chain does not match its days, its chunks or its anchors',
  },
  'audit.chunk.behind': {
    box: 'ops',
    severity: 2,
    title: 'Old audit days are not in chunks yet, and their entries will soon expire',
  },
  'audit.day.summary': {
    box: 'security',
    severity: 3,
    title: 'A day of the audit chain was closed',
    note: true,
  },
  'audit.schema.mismatch': {
    box: 'ops',
    severity: 2,
    title: 'The audit database is not at the schema of this release',
  },
  'audit.write.failed': {
    box: 'security',
    severity: 1,
    title: 'Audit could not write an entry or a security event',
  },
  'events.deadLetter': {
    box: 'ops',
    severity: 2,
    title: 'An event could not be taken and went to the dead letters',
  },
  'events.jobFailed': { box: 'ops', severity: 2, title: 'A background job was given up' },
  'events.timerFailed': { box: 'ops', severity: 2, title: 'A timer failed after its last try' },
  // Master turned a kill switch on: a flow stopped for every user (SR-009, D-521).
  'gateway.killSwitch.on': {
    box: 'security',
    severity: 1,
    title: 'A kill switch was turned on: a flow is paused for every user',
  },
  // Past the limit the heavy jobs and the uploads wait, before Render ends the process at 512 MB
  // (docs/ARCHITECTURE.md §9 rule 4, D-544).
  'gateway.memory.high': {
    box: 'ops',
    severity: 1,
    title: 'The memory of the server is almost used up: heavy jobs and uploads wait',
  },
  'identity.authenticator.reset': {
    box: 'security',
    severity: 1,
    title: 'The authenticator of an account was reset',
  },
  // A role of the staff in a place: a new account's by its invite, or one more place (SR-078, D-545).
  'identity.grant.given': {
    box: 'security',
    severity: 1,
    title: 'A staff account has a new role in a place',
  },
  'identity.grant.ending': {
    box: 'security',
    severity: 2,
    title: 'A staff role ends within 30 days: give it for longer, or let it end',
  },
  'identity.master.ending': {
    box: 'security',
    severity: 1,
    title: 'The Master role ends within 30 days: renew it from the laptop',
  },
  'identity.password.reset': {
    box: 'security',
    severity: 2,
    title: 'The password of an account was reset',
  },
  'identity.recoveryCodes.renewed': {
    box: 'security',
    severity: 2,
    title: 'New recovery codes were made for an account',
  },
  // A refresh token that is no longer in turn came back (SR-028).
  'identity.session.reused': {
    box: 'security',
    severity: 1,
    title: 'A copied sign-in of an account was used, and its session was ended',
  },
  // Master ended every other session (SR-009, D-521).
  'identity.sessions.endedAll': {
    box: 'security',
    severity: 1,
    title: 'Every session was ended from Master, all but its own',
  },
  'identity.signIn.locked': {
    box: 'security',
    severity: 2,
    title: 'Wrong passwords locked an account, or one network out of it',
  },
  'identity.signIn.spray': {
    box: 'security',
    severity: 1,
    title: 'One network tried wrong passwords on many accounts',
  },
  'logs.bandwidth.fast': {
    box: 'ops',
    severity: 1,
    title: "The bytes sent this hour go 3 times faster than the month's bandwidth allows",
  },
  // Someone is told of a place short of staff; the owner only of one that nobody answers for (D-549).
  'logistics.staffShort.noOne': {
    box: 'ops',
    severity: 3,
    title: 'A hub or a main warehouse is short of staff, and nobody answers for it',
  },
  'logs.day.summary': {
    box: 'ops',
    severity: 3,
    title: "A day's summary of the server's measures and errors",
    note: true,
  },
  'logs.error.new': { box: 'ops', severity: 2, title: 'An error with a new fingerprint' },
  'logs.ops.threshold': {
    box: 'ops',
    severity: 2,
    title: 'A measure of the server passed its threshold',
  },
  'logs.schema.mismatch': {
    box: 'ops',
    severity: 2,
    title: 'The logs database is not at the schema of this release',
  },
  'media.match.missing': {
    box: 'ops',
    severity: 1,
    title: 'Files of media records are gone from the provider or the storage',
  },
  'media.match.tooMany': {
    box: 'ops',
    severity: 1,
    title: 'The weekly media match found too many unknown files and deleted none',
  },
  'media.match.unknown': {
    box: 'ops',
    severity: 2,
    title: 'Unknown media files were found; the next weekly match deletes them',
  },
  'notify.emailCap.warning': {
    box: 'ops',
    severity: 2,
    title: "The day's emails passed the warning share of the cap",
  },
  'notify.emailProvider.away': {
    box: 'ops',
    severity: 2,
    title: 'Emails have waited over an hour: the email provider is away',
  },
  'notify.alertPush.lost': {
    box: 'security',
    severity: 1,
    title: "No device gets the owner's alerts by push any more",
  },
} as const satisfies Readonly<Record<string, AlertKind>>);

export type AlertKindName = keyof typeof ALERT_KINDS;

/** The kinds that are notes (D-510): the open alerts leave them out. */
export const NOTE_KINDS: readonly AlertKindName[] = (
  Object.entries(ALERT_KINDS) as [AlertKindName, AlertKind][]
)
  .filter(([, kind]) => kind.note === true)
  .map(([name]) => name);

/** The kinds' names, for the facade's schema. */
export const ALERT_KIND_NAMES = Object.keys(ALERT_KINDS) as [AlertKindName, ...AlertKindName[]];
