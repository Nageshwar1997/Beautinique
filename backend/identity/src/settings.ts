import { defineSetting } from '@beautinique/shared-contracts';
import { int } from 'zod';

const count = (key: string, max: number) =>
  int(`${key} is a whole number.`)
    .min(1, `${key} is 1 or more.`)
    .max(max, `${key} is ${String(max)} or less.`);

/**
 * The numbers of the sign-in lock (D-182, SR-014): the settings' defaults until their store is
 * there, like notify's.
 */
export const lockSettings = Object.freeze({
  networkFailures: defineSetting({
    key: 'identity.signIn.lock.networkFailures',
    schema: count('networkFailures', 1_000),
    defaultValue: 10,
    description:
      'Wrong passwords from one network (an IPv6 /64) on one account that lock it there.',
  }),
  networkLockMinutes: defineSetting({
    key: 'identity.signIn.lock.networkLockMinutes',
    schema: count('networkLockMinutes', 1_440),
    defaultValue: 60,
    description: 'How long one network stays locked out of one account.',
  }),
  accountFailures: defineSetting({
    key: 'identity.signIn.lock.accountFailures',
    schema: count('accountFailures', 10_000),
    defaultValue: 50,
    description: 'Wrong passwords on one account, from every network, that lock the whole account.',
  }),
  accountLockMinutes: defineSetting({
    key: 'identity.signIn.lock.accountLockMinutes',
    schema: count('accountLockMinutes', 1_440),
    defaultValue: 15,
    description: 'How long a whole account stays locked.',
  }),
  windowMinutes: defineSetting({
    key: 'identity.signIn.lock.windowMinutes',
    schema: count('windowMinutes', 1_440),
    defaultValue: 15,
    description: 'The window in which the wrong passwords are counted.',
  }),
  sprayAccounts: defineSetting({
    key: 'identity.signIn.spray.accounts',
    schema: count('sprayAccounts', 1_000),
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

/** The limits of the emailed codes (D-187, SR-020, SR-092), per hour. */
export const codeSettings = Object.freeze({
  perEmail: defineSetting({
    key: 'identity.codes.perEmailHour',
    schema: count('perEmail', 100),
    defaultValue: 5,
    description: 'Codes one email may be sent in an hour.',
  }),
  perEmailNetwork: defineSetting({
    key: 'identity.codes.perEmailNetworkHour',
    schema: count('perEmailNetwork', 100),
    defaultValue: 3,
    description: 'Codes one email may be sent in an hour, asked from one network.',
  }),
  perMailbox: defineSetting({
    key: 'identity.codes.perMailboxHour',
    schema: count('perMailbox', 100),
    defaultValue: 5,
    description: 'Codes one mailbox (the email without its + part) may be sent in an hour.',
  }),
  all: defineSetting({
    key: 'identity.codes.allHour',
    schema: count('all', 10_000),
    defaultValue: 30,
    description: 'Codes of every email together in an hour.',
  }),
});

export interface CodeLimits {
  perEmail: number;
  perEmailNetwork: number;
  perMailbox: number;
  all: number;
}

export const DEFAULT_CODE_LIMITS: Readonly<CodeLimits> = Object.freeze({
  perEmail: codeSettings.perEmail.defaultValue,
  perEmailNetwork: codeSettings.perEmailNetwork.defaultValue,
  perMailbox: codeSettings.perMailbox.defaultValue,
  all: codeSettings.all.defaultValue,
});
