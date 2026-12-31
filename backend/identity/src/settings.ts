import type { Settings } from '@beautinique/backend-events';
import {
  defineSetting,
  identityPermissions,
  type SettingUnit,
} from '@beautinique/shared-contracts';
import { int } from 'zod';

// Each changes from Master's Settings page, with a fresh code and a reason, and goes to audit
// (SR-043, D-522); its owner is `identity.settings.change`.
const number = (key: string, unit: SettingUnit, max: number) => ({
  unit,
  schema: int(`${key} is a whole number.`)
    .min(1, `${key} is 1 or more.`)
    .max(max, `${key} is ${String(max)} or less.`),
  change: identityPermissions.settingsChange,
});

const LOCK = 'Sign-in lock';
const CODES = 'Emailed codes';
const STORES = 'Staff of the stores';

/** The numbers of the sign-in lock (D-182, SR-014). */
export const lockSettings = Object.freeze({
  networkFailures: defineSetting({
    key: 'identity.signIn.lock.networkFailures',
    title: 'Wrong passwords from one network',
    group: LOCK,
    ...number('networkFailures', 'count', 1_000),
    defaultValue: 10,
    description:
      'Wrong passwords from one network (an IPv6 /64) on one account that lock it there.',
  }),
  networkLockMinutes: defineSetting({
    key: 'identity.signIn.lock.networkLockMinutes',
    title: 'Lock of one network',
    group: LOCK,
    ...number('networkLockMinutes', 'minutes', 1_440),
    defaultValue: 60,
    description: 'How long one network stays locked out of one account.',
  }),
  accountFailures: defineSetting({
    key: 'identity.signIn.lock.accountFailures',
    title: 'Wrong passwords on one account',
    group: LOCK,
    ...number('accountFailures', 'count', 10_000),
    defaultValue: 50,
    description: 'Wrong passwords on one account, from every network, that lock the whole account.',
  }),
  accountLockMinutes: defineSetting({
    key: 'identity.signIn.lock.accountLockMinutes',
    title: 'Lock of a whole account',
    group: LOCK,
    ...number('accountLockMinutes', 'minutes', 1_440),
    defaultValue: 15,
    description: 'How long a whole account stays locked.',
  }),
  windowMinutes: defineSetting({
    key: 'identity.signIn.lock.windowMinutes',
    title: 'Window of the count',
    group: LOCK,
    ...number('windowMinutes', 'minutes', 1_440),
    defaultValue: 15,
    description: 'The window in which the wrong passwords are counted.',
  }),
  sprayAccounts: defineSetting({
    key: 'identity.signIn.spray.accounts',
    title: 'Accounts that raise the spray alert',
    group: LOCK,
    ...number('sprayAccounts', 'count', 1_000),
    defaultValue: 10,
    description:
      'Accounts with a wrong password from one network within the window that alert the owner.',
  }),
});

export interface LockRules {
  networkFailures: number;
  networkLockMinutes: number;
  accountFailures: number;
  accountLockMinutes: number;
  windowMinutes: number;
  sprayAccounts: number;
}

export const DEFAULT_LOCK_RULES: Readonly<LockRules> = Object.freeze({
  networkFailures: lockSettings.networkFailures.defaultValue,
  networkLockMinutes: lockSettings.networkLockMinutes.defaultValue,
  accountFailures: lockSettings.accountFailures.defaultValue,
  accountLockMinutes: lockSettings.accountLockMinutes.defaultValue,
  windowMinutes: lockSettings.windowMinutes.defaultValue,
  sprayAccounts: lockSettings.sprayAccounts.defaultValue,
});

/**
 * The limits of the emailed codes (D-187, SR-020, SR-092): per hour, and a sign-up's per IST day in
 * counts of their own, so a reset's codes go on when the day's sign-ups are used up (D-551 rule 2).
 */
export const codeSettings = Object.freeze({
  perEmail: defineSetting({
    key: 'identity.codes.perEmailHour',
    title: 'Codes to one email in an hour',
    group: CODES,
    ...number('perEmail', 'count', 100),
    defaultValue: 5,
    description: 'Codes one email may be sent in an hour.',
  }),
  perEmailNetwork: defineSetting({
    key: 'identity.codes.perEmailNetworkHour',
    title: 'Codes to one email from one network',
    group: CODES,
    ...number('perEmailNetwork', 'count', 100),
    defaultValue: 3,
    description: 'Codes one email may be sent in an hour, asked from one network.',
  }),
  perMailbox: defineSetting({
    key: 'identity.codes.perMailboxHour',
    title: 'Codes to one mailbox in an hour',
    group: CODES,
    ...number('perMailbox', 'count', 100),
    defaultValue: 5,
    description: 'Codes one mailbox (the email without its + part) may be sent in an hour.',
  }),
  all: defineSetting({
    key: 'identity.codes.allHour',
    title: 'Codes to every email in an hour',
    group: CODES,
    ...number('all', 'count', 10_000),
    defaultValue: 30,
    description: 'Codes of every email together in an hour.',
  }),
  signUpPerMailboxDay: defineSetting({
    key: 'identity.codes.signUpPerMailboxDay',
    title: 'Sign-up codes to one mailbox in a day',
    group: CODES,
    ...number('signUpPerMailboxDay', 'count', 100),
    defaultValue: 3,
    description:
      'Sign-up codes one mailbox (the email without its + part) may be sent in a day, from midnight to midnight in India.',
  }),
  signUpAllDay: defineSetting({
    key: 'identity.codes.signUpAllDay',
    title: 'Sign-up codes to every email in a day',
    group: CODES,
    ...number('signUpAllDay', 'count', 10_000),
    defaultValue: 20,
    description:
      'Sign-up codes of every email together in a day. The codes of password resets do not count here.',
  }),
});

export interface CodeLimits {
  perEmail: number;
  perEmailNetwork: number;
  perMailbox: number;
  all: number;
  signUpPerMailboxDay: number;
  signUpAllDay: number;
}

export const DEFAULT_CODE_LIMITS: Readonly<CodeLimits> = Object.freeze({
  perEmail: codeSettings.perEmail.defaultValue,
  perEmailNetwork: codeSettings.perEmailNetwork.defaultValue,
  perMailbox: codeSettings.perMailbox.defaultValue,
  all: codeSettings.all.defaultValue,
  signUpPerMailboxDay: codeSettings.signUpPerMailboxDay.defaultValue,
  signUpAllDay: codeSettings.signUpAllDay.defaultValue,
});

/** What a store may have and send of its own staff (D-554 rule 5): the same for every store. */
export const storeStaffSettings = Object.freeze({
  people: defineSetting({
    key: 'identity.storeStaff.people',
    title: 'People of one store',
    group: STORES,
    ...number('people', 'count', 200),
    defaultValue: 10,
    description:
      'People a seller may have in their store, with the invites that wait; the Account Owner does not count.',
  }),
  invitesPerDay: defineSetting({
    key: 'identity.storeStaff.invitesPerDay',
    title: 'Invites of one store in a day',
    group: STORES,
    ...number('invitesPerDay', 'count', 200),
    defaultValue: 10,
    description:
      'Emails with an invite that one store may send in a day, from midnight to midnight in India. An invite sent again counts too.',
  }),
});

export interface StoreStaffLimits {
  people: number;
  invitesPerDay: number;
}

/** A store's limits now, from the process's copy (D-522). */
export const storeStaffLimitsOf = (settings: Settings): StoreStaffLimits => ({
  people: settings.get(storeStaffSettings.people),
  invitesPerDay: settings.get(storeStaffSettings.invitesPerDay),
});

/** Every setting of identity, in the order of Master's page: the lock, the codes, then the stores. */
export const IDENTITY_SETTINGS = Object.freeze([
  ...Object.values(lockSettings),
  ...Object.values(codeSettings),
  ...Object.values(storeStaffSettings),
]);

/** The lock's numbers now, from the process's copy (D-522). */
export const lockRulesOf = (settings: Settings): LockRules => ({
  networkFailures: settings.get(lockSettings.networkFailures),
  networkLockMinutes: settings.get(lockSettings.networkLockMinutes),
  accountFailures: settings.get(lockSettings.accountFailures),
  accountLockMinutes: settings.get(lockSettings.accountLockMinutes),
  windowMinutes: settings.get(lockSettings.windowMinutes),
  sprayAccounts: settings.get(lockSettings.sprayAccounts),
});

/** The codes' limits now, from the process's copy (D-522). */
export const codeLimitsOf = (settings: Settings): CodeLimits => ({
  perEmail: settings.get(codeSettings.perEmail),
  perEmailNetwork: settings.get(codeSettings.perEmailNetwork),
  perMailbox: settings.get(codeSettings.perMailbox),
  all: settings.get(codeSettings.all),
  signUpPerMailboxDay: settings.get(codeSettings.signUpPerMailboxDay),
  signUpAllDay: settings.get(codeSettings.signUpAllDay),
});
