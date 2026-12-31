// The identity service's side of the contracts (docs/tasks/08-identity/TASK.md §3.9 to §3.11,
// D-488, D-489, D-491): the allowlist of the live site's emails (D-133) and its audited actions, a
// staff password reset, the staff sign-in in its two steps, the setup of an authenticator by a
// one-time token, the step-up and the recovery codes, Master's reset of a lost authenticator, a
// session's refresh and sign-out, the signed-in account's own session (D-498), all its live
// sessions, "My devices" (D-533, D-535), the staff with their roles of an area and their invites
// (§3.17, D-545), the sub-roles that Master makes (§3.18, D-546), the sign-up of a seller with the
// list of the sellers' accounts (§3.7, D-551), the policies in their versions with what a person
// agreed to (D-552 rules 6 and 7), and a seller's own staff with the sign-in of those who have no
// authenticator (§3.23, D-554).
import {
  array,
  boolean,
  enum as enumOf,
  int,
  iso,
  literal,
  strictObject,
  string,
  templateLiteral,
  undefined as nothing,
  union,
  type output,
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { APPS } from '../constants/apps.ts';
import { SERVICES } from '../constants/services.ts';
import { defineErrors } from '../error-codes.ts';
import { defineEvent } from '../event.ts';
import { defineKillSwitch } from '../kill-switch.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';
import { AREA_LEVELS, LGD_CODE, type AreaLevel } from './areas.ts';

/** How an allowlist entry matches: the email only, or the email and its `+` aliases (D-405). */
export const ALLOWLIST_KINDS = ['exact', 'aliases'] as const;
export type AllowlistKind = (typeof ALLOWLIST_KINDS)[number];

/** The apps of the staff, whose accounts come from an invite (D-488, D-545). */
export const STAFF_APPS = [
  'admin',
  'finance',
  'growth-studio',
  'logistics-ops',
  'master',
  'super-admin',
  'support-desk',
] as const;

type StaffApp = (typeof STAFF_APPS)[number];

/** The apps whose people make their own account, at `/sign-up` (D-551 rule 2). */
export const SIGN_UP_APPS = ['seller'] as const;

/**
 * The apps that sign in with a password and then the authenticator (D-021, D-184, D-551): each has
 * the password reset, the step-up, the recovery codes and the setup of a new authenticator too.
 */
export const PASSWORD_APPS = [...STAFF_APPS, ...SIGN_UP_APPS] as const;
export type PasswordApp = (typeof PASSWORD_APPS)[number];

/**
 * The version of the Data notice that each app's sign-up shows now (D-255, D-551 rule 4). A sign-up
 * names the one it showed, and its consent is kept with it: the notice's text and this change
 * together.
 */
export const DATA_NOTICE_VERSIONS: Readonly<Record<(typeof SIGN_UP_APPS)[number], string>> =
  Object.freeze({ seller: 'v1.0.2' });

/**
 * The version of the notice that a seller agrees to before their business's details and documents
 * are taken (D-255, D-552 rule 7): the notice's text in the app and this change together.
 */
export const SELLER_NOTICE_VERSION = 'v1.0.1';

/**
 * The texts that are kept in versions, as data (D-150, D-552 rule 6): the seller agreement is the
 * first; the pages of the shop join with it.
 */
export const POLICIES = ['sellerAgreement'] as const;
export type Policy = (typeof POLICIES)[number];

/** How long a sign-up whose email is confirmed waits for its password and its authenticator. */
export const SIGN_UP_FINISH_MINUTES = 30;

/** The roles of an area (D-426, D-545), the highest first: each is of one place of its level. */
export const AREA_ROLES = ['stateAdmin', 'superAdmin', 'admin'] as const;
export type AreaRole = (typeof AREA_ROLES)[number];
/** The level of the place that each role of an area is given for (D-015). */
export const AREA_ROLE_LEVELS: Readonly<Record<AreaRole, AreaLevel>> = Object.freeze({
  stateAdmin: 'state',
  superAdmin: 'district',
  admin: 'subDistrict',
});

/**
 * The roles that an Account Owner gives in their own store (D-554 rule 4), in the order of the forms.
 * Each account has one of them, in one store; the owner's own role comes with the approval (D-553).
 */
export const STORE_ROLES = [
  'catalogManager',
  'dispatchInventory',
  'sellerFinance',
  'complianceQuality',
  'sellerGrievanceOfficer',
] as const;
export type StoreRole = (typeof STORE_ROLES)[number];
/** Their names, on every page and in the news of the app. */
export const STORE_ROLE_NAMES: Readonly<Record<StoreRole, string>> = Object.freeze({
  catalogManager: 'Catalog Manager',
  dispatchInventory: 'Dispatch & Inventory',
  sellerFinance: 'Finance',
  complianceQuality: 'Compliance & Quality',
  sellerGrievanceOfficer: 'Grievance Officer',
});
const STORE: ReadonlySet<string> = new Set(STORE_ROLES);
export const isStoreRole = (role: string): role is StoreRole => STORE.has(role);
/**
 * Those that never sign in without an authenticator (D-184): the goods that leave, and the money. The
 * others may add one; until then a new browser asks for a code by email (D-554 rule 7).
 */
const WITH_AUTHENTICATOR: ReadonlySet<StoreRole> = new Set(['dispatchInventory', 'sellerFinance']);
export const needsAuthenticator = (role: StoreRole): boolean => WITH_AUTHENTICATOR.has(role);
/**
 * An account whose role in a store ended stays this long, for its owner to give it a role again; then
 * it is deleted (D-554 rule 9).
 */
export const STORE_STAFF_KEPT_DAYS = 30;

/**
 * The roles of one team for all of India (D-553 rule 1), the highest first: a role of none of the
 * areas, so it is given with no place. Support Desk's join with their module.
 */
export const NATIONAL_ROLES = ['sellerOpsLead', 'sellerOpsExecutive'] as const;
export type NationalRole = (typeof NATIONAL_ROLES)[number];
const NATIONAL: ReadonlySet<string> = new Set(NATIONAL_ROLES);
/** Whether it is a role for all of India; an account that has no role yet (`null`) has none. */
export const isNationalRole = (role: string | null): role is NationalRole =>
  NATIONAL.has(String(role));

/** The roles that an invite gives: Master's own is the laptop's (D-488). */
export const APPOINTED_ROLES = [...AREA_ROLES, ...NATIONAL_ROLES] as const;
export type AppointedRole = (typeof APPOINTED_ROLES)[number];

/** The staff's roles now; each later one joins with its module (D-017). */
export const STAFF_ACCOUNT_ROLES = ['master', ...APPOINTED_ROLES] as const;
export type StaffAccountRole = (typeof STAFF_ACCOUNT_ROLES)[number];
/** The apps a role opens (D-545 rule 5), its own first: an invite's code works in that one. */
export const STAFF_ROLE_APPS: Readonly<
  Record<StaffAccountRole, readonly [StaffApp, ...StaffApp[]]>
> = Object.freeze({
  master: ['master', 'super-admin', 'admin', 'support-desk'],
  stateAdmin: ['super-admin'],
  superAdmin: ['super-admin'],
  admin: ['admin'],
  sellerOpsLead: ['admin'],
  sellerOpsExecutive: ['admin'],
});

/**
 * A sub-role's id (D-546): the role of an area that it is under, and 24 hex digits. So the id alone
 * says which app opens for it and at which level its places are, and no such id is a role's own name.
 */
const SUB_ROLE_DIGITS = 24;
const SUB_ROLE_ID = new RegExp(`^(?:${AREA_ROLES.join('|')})[a-f0-9]{${String(SUB_ROLE_DIGITS)}}$`);
const subRoleId = (message?: string) =>
  string(message).regex(SUB_ROLE_ID, message).brand<'SubRoleId'>();
export type SubRoleId = output<ReturnType<typeof subRoleId>>;
/** Whether it is a sub-role's; an account that has no role yet (`null`) has none. */
export const isSubRoleId = (role: string | null): role is SubRoleId =>
  SUB_ROLE_ID.test(String(role));
/** The role itself, or the one of an area that a sub-role is under. */
export function baseRoleOf(role: AreaRole | SubRoleId): AreaRole;
export function baseRoleOf(role: AppointedRole | SubRoleId): AppointedRole;
export function baseRoleOf(role: AppointedRole | SubRoleId): AppointedRole {
  return isSubRoleId(role) ? (role.slice(0, -SUB_ROLE_DIGITS) as AreaRole) : role;
}
/** Text that a mail app would make a link of: no email and no alert carries one (SR-099). */
export const LINK_LIKE = /:\/\/|www\./i;
/** A sub-role's name, as the staff lists show it. */
export const SUB_ROLE_NAME = Object.freeze({ min: 2, max: 40 });

/** A role is given for a year at most, and for a year when no other day is chosen (D-545 rule 4). */
export const GRANT_DAYS_MAX = 365;
/** The staff member and Master are told this many days before a role ends (D-545 rule 4). */
export const GRANT_ENDING_DAYS = 30;
/** How long an invite's code works (SR-025). */
export const INVITE_HOURS = 72;
/** A person's name, for the lists of the staff (D-545 rule 6) and of the sellers (D-551 rule 5). */
export const PERSON_NAME = Object.freeze({ min: 2, max: 80, letters: /^\P{C}*$/u });
/** What the lists of the staff and of the sellers look for: a part of a name or of an email. */
export const STAFF_FIND_MAX = 80;

/** An entry's note: who the email is, for the owner (a tester's name). */
export const ALLOWLIST_NOTE_MAX = 120;
/** An email as the apps send it: the service checks it and makes its one form (SR-092). */
export const EMAIL_MAX = 254;
/** A password as the apps send it: the service checks its length in characters (SR-013). */
export const PASSWORD_INPUT_MAX = 512;
/** A password's length in characters (Unicode code points), and no other rule (SR-013, DS-10.4). */
export const PASSWORD_LENGTH = Object.freeze({ min: 12, max: 128 });

/**
 * The cookies of a session (SR-027, D-489): the access token's on every path, the refresh token's
 * on the session's routes only, and the browser's device for a year. All `HttpOnly` and `Secure`.
 */
export const SESSION_COOKIES = Object.freeze({
  access: '__Host-bq_access',
  refresh: '__Secure-bq_refresh',
  device: '__Host-bq_device',
});

/** The recovery codes an authenticator comes with (SR-022, D-200): each works once. */
export const RECOVERY_CODE_COUNT = 10;

/** How long an email's code works (SR-015): the reset's screen shows when it ends (D-504). */
export const EMAIL_CODE_VALID_MINUTES = 10;

/** How long a setup token works: 72 hours (D-488, D-491). */
export const SETUP_TOKEN_HOURS = 72;

/** Where the refresh cookie goes: the refresh and sign-out routes only (SR-027). */
export const SESSION_COOKIE_PATH = '/api/v1/identity/session';

const OBJECT_ID = /^[a-f0-9]{24}$/;
/** A version of a text, like the docs' own. */
const POLICY_VERSION = /^v\d+\.\d+\.\d+$/;

/** The identity service's own error codes. */
export const identityErrors = defineErrors('identity', {
  /** Not on the allowlist of the live site (D-133): "This is a demo store." */
  NOT_ALLOWLISTED: 403,
  /** The one answer to a sign-in that fails, for any reason (SR-019, D-489). */
  SIGN_IN_FAILED: 401,
  /** The password is right but has turned up in a leak: it must be reset (SR-013, D-489). */
  PASSWORD_RESET_REQUIRED: 403,
  /**
   * The authenticator's code, a recovery code or the email's code is not right (D-491). A 400, not a
   * 401: a signed-in step-up with a wrong code keeps its session.
   */
  CODE_WRONG: 400,
  /** The sign-in's ticket or the reset's code is used, too old or out of tries: start again (D-491). */
  CHALLENGE_EXPIRED: 400,
  /** The setup token is wrong, used, too old or out of tries (D-491). */
  SETUP_INVALID: 400,
  /** The entry is the only one that lets the signed-in account in: removing it locks it out (D-521). */
  ALLOWLIST_SELF: 409,
  /** The email is on the allowlist already: adding it again changes nothing (D-521). */
  ALREADY_ALLOWLISTED: 409,
  /** The refresh's own session was signed out from another device's "My devices" (D-535). */
  SIGNED_OUT_ELSEWHERE: 401,
  /** The password and the code are right, but no role of the account opens this app (D-545 rule 5). */
  NO_ROLE_HERE: 403,
  /** An invite's email is not on the allowlist: it is let in first (SR-018, SR-025). */
  INVITE_NOT_ALLOWLISTED: 422,
  /** The invite's email has a staff account already: that account gets the place instead. */
  STAFF_EXISTS: 409,
  /** The email has an invite already: it is sent again or cancelled, never made twice. */
  INVITE_EXISTS: 409,
  /** The invite's code is of another app's role: it works in that app only (SR-025). */
  INVITE_OTHER_APP: 400,
  /** No such place of the role's level, or one that the location master no longer has. */
  PLACE_NOT_FOUND: 422,
  /** The account has its role in this place already. */
  GRANT_EXISTS: 409,
  /** A role has this name already, one of the system's or another sub-role (D-546). */
  SUB_ROLE_EXISTS: 409,
  /** Someone has the sub-role in a place now, or an invite to it waits: it is not deleted (D-546). */
  SUB_ROLE_IN_USE: 409,
  /** No such sub-role now: it was deleted meanwhile. */
  SUB_ROLE_NOT_FOUND: 422,
  /** The owner's kill switch of sign-ups is on (SR-009, D-551): no new account is made. */
  SIGN_UPS_PAUSED: 503,
  /** The text was agreed to in a version that is not the one of now: it is read again (D-552). */
  POLICY_CHANGED: 409,
  /** An email that a store cannot invite: the answer never says why (D-554 rule 3). */
  EMAIL_NOT_INVITABLE: 409,
  /** The store has as many people as it may have, with the invites that wait (D-554 rule 5). */
  STORE_FULL: 409,
  /** The store has sent all its invites of the day (D-554 rule 5). */
  STORE_INVITES_USED_UP: 409,
  /** The account has an authenticator already: a lost one is Master's to take away (D-200). */
  AUTHENTICATOR_EXISTS: 409,
});

/** Identity's kill switches (SR-009, D-521): sign-ups, in every app that has one. */
export const identityKillSwitches = Object.freeze({
  signUps: defineKillSwitch({
    key: 'identity.signUps',
    title: 'Sign-ups',
    message: 'New sign-ups are paused.',
    description:
      'Nobody makes a new account at a sign-up page, and no store invites its staff. Sign-ins, password resets and our own staff’s invites go on.',
    code: 'IDENTITY_SIGN_UPS_PAUSED',
  }),
});

/** Reading the allowlist: the owner's, with the authenticator and a fresh step-up (D-185). */
const allowlistRead = definePermission({
  name: 'identity.allowlist.read',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Adding and removing an entry, as reading it. */
const allowlistChange = definePermission({
  name: 'identity.allowlist.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * Ending every session but the caller's, in every app (SR-009, D-521): Master's, with the
 * authenticator and a fresh step-up.
 */
const sessionsEndAll = definePermission({
  name: 'identity.sessions.end_all',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * A staff member's own authenticator: the step-up, and new recovery codes (D-185, D-491). Every
 * staff role holds it; its scope is the account itself.
 */
const authenticatorUse = definePermission({
  name: 'identity.authenticator.use',
  scope: 'self',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * Adding an authenticator to one's own account by choice (D-554 rule 7): a store's staff whose role
 * asks for none. The password is asked again first.
 */
const authenticatorAdd = definePermission({
  name: 'identity.authenticator.add',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: false,
});

/** Taking away the lost authenticator of another staff account, or of a seller: Master's (D-200, D-491, D-551). */
const authenticatorReset = definePermission({
  name: 'identity.authenticator.reset',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * The signed-in account's own session (D-498): who it is, its permissions in the app and its
 * session's ends. Every role holds it; its scope is the account itself, with no authenticator.
 */
const sessionRead = definePermission({
  name: 'identity.session.read',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * Signing out the account's own other sessions, "My devices" (D-533): every role holds it, and it
 * asks no code again, so a lost device is signed out at once.
 */
const sessionManage = definePermission({
  name: 'identity.session.manage',
  scope: 'self',
  authenticator: false,
  stepUp: false,
  subRoleAllowed: true,
});

/**
 * Changing identity's settings from Master (SR-043, D-522): the sign-in lock and the codes' limits.
 * With a fresh step-up, never a sub-role's.
 */
const settingsChange = definePermission({
  name: 'identity.settings.change',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * Reading the staff, their roles and the open invites, with their names and emails: Master's for
 * everyone, a State Admin's and a Super Admin's for those they may appoint, inside their own area
 * (D-547 rule 1). Never a sub-role's.
 */
const staffRead = definePermission({
  name: 'identity.staff.read',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * Giving, changing and taking away a role, and its invites (SR-037, D-545 rule 2, D-553 rule 2):
 * Master's for each of them, a State Admin's and a Super Admin's for the next one below, inside
 * their own area. With a fresh code (D-185), and never a sub-role's.
 */
const staffAppoint = definePermission({
  name: 'identity.staff.appoint',
  scope: 'subDistrict',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/**
 * Making, changing and deleting a sub-role (D-017, D-546): Master's alone, with a fresh code, and
 * never a sub-role's (SR-037). To give one is `staffAppoint`.
 */
const subRoleManage = definePermission({
  name: 'identity.sub_role.manage',
  scope: 'global',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Reading the sellers' accounts, with their names and emails: Master's (D-551 rule 5). */
const sellerRead = definePermission({
  name: 'identity.seller.read',
  scope: 'global',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/** Reading the people and the invites of one's own store (SR-024, SR-034): the Account Owner's. */
const storeStaffRead = definePermission({
  name: 'identity.store_staff.read',
  scope: 'seller',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

/**
 * Giving, changing and taking away the roles of one's own store, and its invites (SR-024, D-554): the
 * Account Owner's alone, with a fresh code as every role is given (D-185).
 */
const storeStaffManage = definePermission({
  name: 'identity.store_staff.manage',
  scope: 'seller',
  authenticator: true,
  stepUp: true,
  subRoleAllowed: false,
});

/** Agreeing to a policy or a notice, for oneself (D-552 rules 6 and 7). */
const consentGive = definePermission({
  name: 'identity.consent.give',
  scope: 'self',
  authenticator: true,
  stepUp: false,
  subRoleAllowed: false,
});

export const identityPermissions = Object.freeze({
  consentGive,
  allowlistRead,
  allowlistChange,
  authenticatorUse,
  authenticatorAdd,
  authenticatorReset,
  sessionRead,
  sessionManage,
  sessionsEndAll,
  settingsChange,
  staffRead,
  staffAppoint,
  subRoleManage,
  sellerRead,
  storeStaffRead,
  storeStaffManage,
});

/** The actions of identity that audit keeps (D-486 rule 4): the email and the note stay hidden. */
export const identityAuditActions = defineAuditActions('identity', {
  'allowlist.added': {
    description: 'An email was added to the allowlist of the live site.',
    shown: ['kind'],
  },
  'allowlist.removed': {
    description: 'An email was taken off the allowlist of the live site.',
    shown: ['kind'],
  },
  'authenticator.enrolled': {
    description: 'An authenticator and new recovery codes were set up for an account.',
    shown: ['purpose'],
  },
  'authenticator.reset': {
    description: 'Master took away an account’s authenticator and ended its sessions.',
    shown: [],
  },
  'recoveryCodes.renewed': {
    description: 'An account made new recovery codes; the old ones no longer work.',
    shown: [],
  },
  'password.reset': {
    description: 'A password was reset with the email’s code and the authenticator.',
    shown: ['proof'],
  },
  'master.setUp': {
    description: 'The laptop’s command set up the first Master account and its setup token.',
    shown: ['validUntil'],
  },
  'master.renewed': {
    description: 'The laptop’s command moved the end of the Master grant one year on.',
    shown: ['validUntil'],
  },
  'master.reset': {
    description: 'The laptop’s break-glass command took away Master’s authenticator.',
    shown: [],
  },
  'session.ended': {
    description: 'An account signed out one of its other sessions from My devices.',
    shown: ['app', 'browser'],
  },
  'sessions.endedOthers': {
    description: 'An account signed out all of its other sessions from My devices.',
    shown: ['count'],
  },
  'sessions.endedAll': {
    description: 'Master ended every session in every app, all but its own.',
    shown: ['count'],
  },
  'setting.changed': {
    description: 'A setting of identity was changed from Master, with the reason.',
    shown: ['value', 'usesDefault'],
  },
  'killSwitch.changed': {
    description: 'A kill switch of identity was turned on or off from Master.',
    shown: ['on'],
  },
  // The app and the version of its Data notice; never the name or the email (D-551).
  'signUp.finished': {
    description:
      'A person made their own account: with their consent, a password and an authenticator.',
    shown: ['app', 'notice'],
  },
  // The staff (D-545): the role, the place by its code and the last day; never a name or an email.
  'invite.created': {
    description: 'A person was invited to a role of the staff, or of a store.',
    shown: ['role', 'place', 'lastDay'],
  },
  'invite.sentAgain': {
    description: 'An invite was sent again with a new code; the one before no longer works.',
    shown: ['role', 'place'],
  },
  'invite.cancelled': {
    description: 'An invite was cancelled: its code no longer works.',
    shown: ['role', 'place'],
  },
  'invite.accepted': {
    description: 'An invited person set up their account: the role is theirs from now.',
    shown: ['role', 'place', 'lastDay'],
  },
  'grant.given': {
    description:
      'An account was given its role: in a place, for all of India, or in the store of its approved seller.',
    shown: ['role', 'place', 'lastDay'],
  },
  'grant.changed': {
    description: 'The last day of an account’s role was changed, or its role in a store.',
    shown: ['role', 'place', 'lastDay'],
  },
  'grant.removed': {
    description: 'An account’s role in a place or in a store was taken away.',
    shown: ['role', 'place', 'lastDay'],
  },
  // An account that is gone for good (D-554 rule 12): why, and never the email or the name.
  'account.closed': {
    description:
      'An account was closed: its data went from the app, and a sealed copy stays for the legal hold.',
    shown: ['why'],
  },
  // The sub-roles (D-546): the name, the role it is under, and its permissions by their names.
  'subRole.created': {
    description: 'Master made a sub-role.',
    shown: ['name', 'base', 'permissions'],
  },
  'subRole.changed': {
    description: 'Master changed a sub-role: everyone who has it does so from their next step.',
    shown: ['name', 'permissions'],
  },
  'subRole.deleted': {
    description: 'Master deleted a sub-role that nobody had.',
    shown: ['name', 'base', 'permissions'],
  },
});

const emailField = string('email is required.')
  .min(3, 'email is too short.')
  .max(EMAIL_MAX, `email is ${String(EMAIL_MAX)} characters or less.`);

/** One entry of the allowlist. */
export const allowlistEntrySchema = strictObject({
  id: string().regex(OBJECT_ID),
  email: string(),
  kind: enumOf(ALLOWLIST_KINDS),
  note: string().nullable(),
  addedAt: iso.datetime(),
  /** The only entry that lets the signed-in account in: it cannot be removed (D-521). */
  keepsYouIn: boolean(),
});

export const allowlistSchema = strictObject({ entries: array(allowlistEntrySchema) });

/**
 * What a sign-in asks for after the password: the authenticator's code (D-489); or, of an account that
 * has none and needs none, the code that went to its email, in a browser it never signed in from
 * (D-554 rule 7). In one that it did, the session is open at once: `done`.
 */
export const SIGN_IN_STEPS = ['authenticator', 'emailCode', 'done'] as const;
/**
 * A sign-in's first step, passed: the ticket's id for the next one, and which that is. A server of
 * before the stores' staff leaves it out: then it is the authenticator.
 */
export const signInTicketSchema = strictObject({
  challengeId: string(),
  next: enumOf(SIGN_IN_STEPS).optional(),
});

const noBody = nothing('The answer has no body.');
const adultField = literal(true, 'adult is true: an account is for a person of 18 or older.');
const noticeVersionField = string('noticeVersion is required.').max(
  20,
  'noticeVersion is 20 characters or less.',
);
const passwordApp = enumOf(PASSWORD_APPS, 'app is one of the apps with a password.');
const signUpApp = enumOf(SIGN_UP_APPS, 'app is one of the apps with a sign-up.');
const passwordField = string('password is required.').max(
  PASSWORD_INPUT_MAX,
  `password is ${String(PASSWORD_INPUT_MAX)} characters or less.`,
);
// What the page that asked holds: a challenge's id (16 random bytes) or a setup token (32).
const challengeField = string('challengeId is required.').max(
  64,
  'challengeId is 64 characters or less.',
);
const tokenField = string('token is required.').max(64, 'token is 64 characters or less.');
const codeField = string('code is required.').regex(
  /^\d{6}$/,
  'code is the 6 digits of the authenticator app.',
);
const emailCodeField = string('emailCode is required.').regex(
  /^\d{6}$/,
  'emailCode is the 6 digits of the email.',
);
// Typed as the app shows it (XXXXX-XXXXX), any case: the service takes its one form.
const recoveryCodeField = string('recoveryCode is text.').max(
  32,
  'recoveryCode is 32 characters or less.',
);
/** The authenticator's code, or one recovery code (D-200): the service asks for one of the two. */
const proofFields = { code: codeField.optional(), recoveryCode: recoveryCodeField.optional() };
const recoveryCodesSchema = strictObject({ recoveryCodes: array(string()) });
/** A new authenticator before its first code: its secret, and the link that its QR code holds. */
const newAuthenticatorSchema = strictObject({
  email: string(),
  secret: string(),
  otpauthUri: string(),
});

/**
 * What a setup's first step shows. An invite to a role that needs no authenticator has no secret, and
 * an invite of a store says so: its last step asks for the two consents (D-554 rule 6).
 */
const setupStartSchema = strictObject({
  email: string(),
  secret: string().nullable(),
  otpauthUri: string().nullable(),
  /**
   * `null` for a setup token and for an invite of the platform's staff. A server of before the
   * stores' staff leaves it out.
   */
  store: strictObject({ role: enumOf(STORE_ROLES) })
    .nullable()
    .optional(),
});

/** A permission's name as the session gives it: `<service>.<resource>.<action>`. */
const permissionName = templateLiteral([enumOf(SERVICES), '.', string(), '.', string()]);

/**
 * The signed-in account's session (D-498): the account, its email, the app of the token, the
 * account's permissions that this app's routes ask for (each name once), until when the last
 * authenticator code counts as fresh, and when the session ends with no act and at the latest.
 */
export const currentSessionSchema = strictObject({
  accountId: string().regex(OBJECT_ID),
  email: string(),
  app: enumOf(APPS),
  permissions: array(permissionName),
  stepUpUntil: iso.datetime().nullable(),
  /** The end with no act of the user, or the last moment, whichever is first. */
  idleExpiresAt: iso.datetime(),
  /** The session's last moment, whatever the user does (D-181). */
  endsAt: iso.datetime(),
  /**
   * The role of one of a store's own staff, and its last day, for their Home (D-554 rule 4). It says
   * nothing of what they may do: `permissions` does. Left out for every other account.
   */
  storeRole: strictObject({ role: enumOf(STORE_ROLES), lastDay: iso.date() }).optional(),
});
/**
 * One live session of the account (D-533): the app, the browser and system in a few words, and its
 * times. Never an IP or a place.
 */
export const deviceSessionSchema = strictObject({
  id: string().regex(OBJECT_ID),
  app: enumOf(APPS),
  /** "Chrome on Windows", or "A browser" when nothing more is known. */
  browser: string(),
  /** The session that asks: "This device" (D-535 rule 2). */
  current: boolean(),
  signedInAt: iso.datetime(),
  /** The last act of the user, to the minute. */
  lastActiveAt: iso.datetime(),
  /** The session's last moment, whatever the user does. */
  endsAt: iso.datetime(),
});

/** Every live session of the account, in every app: the one that asks first, then the last used. */
export const deviceSessionsSchema = strictObject({ sessions: array(deviceSessionSchema) });

/** The place of a role: its level, its LGD code, its name, and where it is ("Pune, Maharashtra"). */
const staffPlaceSchema = strictObject({
  level: enumOf(AREA_LEVELS),
  code: int().min(1),
  name: string(),
  /** Empty for a state. */
  within: string(),
});

/** A role that a staff account has now, in one place, and its last day (in IST). */
export const staffGrantSchema = strictObject({
  id: string().regex(OBJECT_ID),
  /** `null` for a role of no one place: Master's, and one for all of India (D-553 rule 1). */
  place: staffPlaceSchema.nullable(),
  since: iso.datetime(),
  lastDay: iso.date(),
  /** It ends within `GRANT_ENDING_DAYS`. */
  endsSoon: boolean(),
});

/** The sub-role of an account or of an invite: its name now, and the role it is under. */
const subRoleOfSchema = strictObject({
  id: subRoleId(),
  name: string(),
  base: enumOf(AREA_ROLES),
  /** It was deleted: an account that had it keeps it (D-017), and gets no other place. */
  deleted: boolean(),
});

/** One staff account with its places: an account has one role, in as many places as it is given (D-017). */
export const staffMemberSchema = strictObject({
  accountId: string().regex(OBJECT_ID),
  /** `null` for an account from before names were asked for. */
  name: string().nullable(),
  email: string(),
  /** `null` for an account that was never given a role, and for one with a sub-role. */
  role: enumOf(STAFF_ACCOUNT_ROLES).nullable(),
  /** The account's sub-role (D-546). A server of before the sub-roles leaves it out. */
  subRole: subRoleOfSchema.nullable().optional(),
  /** The signed-in account itself, which never changes its own roles (SR-037). */
  you: boolean(),
  joinedAt: iso.datetime(),
  /** The places in force now that the reader sees: none when the last one ended or was taken away. */
  grants: array(staffGrantSchema),
  /**
   * It has a place outside the reader's own area too, which is never named (D-547 rule 1). A server
   * of before the State Admins' and Super Admins' own list leaves it out.
   */
  elsewhere: boolean().optional(),
});

/** A page of the staff, the newest first; `next` is the cursor of the page after it. */
export const staffPageSchema = strictObject({
  staff: array(staffMemberSchema),
  next: string().nullable(),
});

/** A seller's account, on the "Sellers" part of Master's Staff page (D-551 rule 5). */
export const sellerAccountSchema = strictObject({
  accountId: string().regex(OBJECT_ID),
  name: string().nullable(),
  email: string(),
  joinedAt: iso.datetime(),
  /**
   * Its role in a store it is staff of (D-554), also once that role has ended and the account waits
   * to be closed; `null` for a seller's own account. A server of before the stores' staff leaves
   * these two out.
   */
  storeRole: enumOf(STORE_ROLES).nullable().optional(),
  /** Whether there is an authenticator to take away: a store's staff may have none. */
  authenticator: boolean().optional(),
});

/** A page of the sellers' accounts, the newest first; `next` is the cursor of the page after it. */
export const sellerAccountsSchema = strictObject({
  sellers: array(sellerAccountSchema),
  next: string().nullable(),
});

/** An invite that is not accepted yet; once its code has ended it can be sent again or cancelled. */
export const staffInviteSchema = strictObject({
  id: string().regex(OBJECT_ID),
  name: string(),
  email: string(),
  /** `null` for an invite to a sub-role. */
  role: enumOf(APPOINTED_ROLES).nullable(),
  /** The sub-role it is to (D-546). A server of before the sub-roles leaves it out. */
  subRole: subRoleOfSchema.nullable().optional(),
  /** `null` for a role for all of India (D-553 rule 1). */
  place: staffPlaceSchema.nullable(),
  /** The role's last day, once it is accepted. */
  lastDay: iso.date(),
  /** `null` while its email has not gone: it is sent again. */
  sentAt: iso.datetime().nullable(),
  /** When its code stops working. */
  expiresAt: iso.datetime(),
  expired: boolean(),
  /**
   * Whoever sent it may not give this role any more, so its code opens nothing until someone who may
   * sends it again (D-547 rule 4). A server of before that check leaves it out.
   */
  stopped: boolean().optional(),
});
export const staffInvitesSchema = strictObject({
  /** Those to a role of the system: an app of before the sub-roles reads these alone. */
  invites: array(staffInviteSchema),
  /** Those to a sub-role (D-546). A server of before the sub-roles leaves them out. */
  subRoleInvites: array(staffInviteSchema).optional(),
});

/**
 * The roles that the signed-in account may give (SR-037): of an area or for all of India (D-553), and
 * the sub-roles under those of an area (D-546), by their names. What the Staff page's filter and its forms offer.
 */
export const givenRolesSchema = strictObject({
  roles: array(enumOf(APPOINTED_ROLES)),
  subRoles: array(strictObject({ id: subRoleId(), name: string(), base: enumOf(AREA_ROLES) })),
});

/** Who answers for a place now, on the page of the area it is in: a name, and never an email. */
export const placeStaffSchema = strictObject({
  /** The LGD code of the place, of the level of the role. */
  placeCode: int().min(1),
  name: string().nullable(),
  since: iso.datetime(),
  lastDay: iso.date(),
  endsSoon: boolean(),
});

/** What an escalation about the staff of a state is of (D-547 rule 3). */
export const STAFF_ESCALATIONS = ['noSuperAdmin', 'noAdmin', 'endsSoon'] as const;
export type StaffEscalation = (typeof STAFF_ESCALATIONS)[number];

/**
 * One thing of a state's staff to put right, worked out from the roles as they are: it goes by
 * itself once it is.
 */
export const staffEscalationSchema = strictObject({
  kind: enumOf(STAFF_ESCALATIONS),
  /** The role that nobody has there, or that ends soon. */
  role: enumOf(['superAdmin', 'admin']),
  district: strictObject({ code: int().min(1), name: string() }),
  /** `null` for a Super Admin's. */
  subDistrict: strictObject({ code: int().min(1), name: string() }).nullable(),
  /** Whose role ends; `null` where nobody has it. */
  name: string().nullable(),
  lastDay: iso.date().nullable(),
});

/** The Super Admins of a state's districts, and what of its staff is to be put right. */
export const stateStaffSchema = strictObject({
  superAdmins: array(placeStaffSchema),
  escalations: array(staffEscalationSchema),
});
/** The Admins of a district's sub-districts. */
export const districtStaffSchema = strictObject({ admins: array(placeStaffSchema) });

/** A sub-role with who has it (D-546): what the Staff page's list and its dialogs show. */
export const subRoleSchema = strictObject({
  id: subRoleId(),
  name: string(),
  base: enumOf(AREA_ROLES),
  /** What Master chose, of the `choices` of its base: what every sub-role has is not here. */
  permissions: array(string()),
  /** The accounts that have it in a place now: a change is theirs from their next step. */
  people: int().min(0),
  /** The accounts that had it and have no place now: it stays the one role they can have (D-017). */
  peopleBefore: int().min(0),
  /** The invites to it that are not accepted, those whose code has ended too. */
  invites: int().min(0),
  /** Its last change, which the next one names (`seen`). */
  updatedAt: iso.datetime(),
});

const choicesOf = array(string());
export const subRolesSchema = strictObject({
  subRoles: array(subRoleSchema),
  /** The permissions that a sub-role under each role may have; nothing else is taken (SR-037). */
  choices: strictObject({ stateAdmin: choicesOf, superAdmin: choicesOf, admin: choicesOf }),
});

/** One of the people of a store (D-554): its owner sees them, and nobody of another store. */
export const storeMemberSchema = strictObject({
  accountId: string().regex(OBJECT_ID),
  name: string(),
  email: string(),
  role: enumOf(STORE_ROLES),
  since: iso.datetime(),
  /** The role's last day; of one that ended, the day it did. */
  lastDay: iso.date(),
  /** It ends within `GRANT_ENDING_DAYS`. */
  endsSoon: boolean(),
  /** An authenticator is on the account: without one, a role that needs it asks for it at the next sign-in. */
  authenticator: boolean(),
  /** The role was taken away, or its last day has passed: the last day to give one again. `null` while it is there. */
  keptUntil: iso.date().nullable(),
  /** The last change, which the next one names (`seen`). */
  updatedAt: iso.datetime(),
});

/** An invite of a store that is not accepted yet; once its code has ended it is sent again or cancelled. */
export const storeInviteSchema = strictObject({
  id: string().regex(OBJECT_ID),
  name: string(),
  email: string(),
  role: enumOf(STORE_ROLES),
  lastDay: iso.date(),
  /** `null` while its email has not gone: it is sent again. */
  sentAt: iso.datetime().nullable(),
  expiresAt: iso.datetime(),
  expired: boolean(),
});

/** A store's people and its invites, each the newest first, with how many more it may have. */
export const storeStaffSchema = strictObject({
  people: array(storeMemberSchema),
  invites: array(storeInviteSchema),
  limits: strictObject({
    /** The most people a store may have, with the invites that wait. */
    people: int().min(1),
    /** The invites that may still be sent today, in India's day. */
    invitesLeft: int().min(0),
  }),
});

const nameField = string('name is required.')
  .trim()
  .min(PERSON_NAME.min, `name is ${String(PERSON_NAME.min)} characters or more.`)
  .max(PERSON_NAME.max, `name is ${String(PERSON_NAME.max)} characters or less.`)
  .regex(PERSON_NAME.letters, 'name has letters, spaces and marks only.');
const subRoleParams = { subRoleId: subRoleId('subRoleId is a sub-role’s id.') };
const subRoleFields = {
  name: string('name is required.')
    .trim()
    .min(SUB_ROLE_NAME.min, `name is ${String(SUB_ROLE_NAME.min)} characters or more.`)
    .max(SUB_ROLE_NAME.max, `name is ${String(SUB_ROLE_NAME.max)} characters or less.`)
    .regex(PERSON_NAME.letters, 'name has letters, spaces and marks only.')
    .regex(/[\p{L}\p{N}]/u, 'name has a letter or a number.')
    // The owner's alerts say it, and no alert carries a link.
    .refine((name) => !LINK_LIKE.test(name), 'name is not a link.'),
  // Which ones are allowed is the service's to say: the choices of the base.
  permissions: array(
    string('permissions[] is a permission.').max(100),
    'permissions is a list.',
  ).max(50, 'permissions has at most 50 permissions.'),
};
/** A page of accounts: a part of a name or of an email, and the page before's `next`. */
const pageFields = {
  find: string('find is text.')
    .trim()
    .min(1, 'find must not be empty.')
    .max(STAFF_FIND_MAX, `find is ${String(STAFF_FIND_MAX)} characters or less.`)
    .optional(),
  cursor: string('cursor is text.')
    .regex(OBJECT_ID, 'cursor is the next of the page before.')
    .optional(),
};
const placeCodeField = int('placeCode is an LGD code, a whole number.')
  .min(1, 'placeCode is an LGD code of 1 or more.')
  .max(999_999, 'placeCode is an LGD code of at most 6 digits.')
  // A role for all of India has no place (D-553 rule 1); the service asks for one of an area.
  .nullable();
const areaCodeParam = (key: string) =>
  string(`${key} is text.`).regex(LGD_CODE, `${key} is an LGD code.`);
const lastDayField = iso.date('lastDay is a day, YYYY-MM-DD.');
const accountParam = string('accountId is required.').regex(
  OBJECT_ID,
  'accountId is an account’s id.',
);
const inviteParams = {
  inviteId: string('inviteId is required.').regex(OBJECT_ID, 'inviteId is an invite’s id.'),
};
const grantParams = {
  accountId: accountParam,
  grantId: string('grantId is required.').regex(OBJECT_ID, 'grantId is a role’s id.'),
};

const storeRoleField = enumOf(STORE_ROLES, 'role is a role of a store.');
const seenField = iso.datetime('seen is an ISO date and time in UTC.');
const accountParams = { accountId: accountParam };

const codesLeft = int().min(0).max(RECOVERY_CODE_COUNT);

/** A policy as its page shows it, in the version of now (D-552 rule 6). */
export const policySchema = strictObject({
  policy: enumOf(POLICIES),
  version: string().regex(POLICY_VERSION),
  title: string(),
  publishedAt: iso.datetime('publishedAt is an ISO date and time in UTC.'),
  /** No licensed lawyer has read it: the page says DUMMY. */
  dummy: boolean(),
  sections: array(strictObject({ title: string(), paragraphs: array(string()) })),
  /** What the second tick says, line by line; none for a policy with no undertaking. */
  undertaking: array(string()),
});
const policyParams = { policy: enumOf(POLICIES, 'policy is a policy of the list.') };
const versionField = string('version is required.').max(20, 'version is 20 characters or less.');

export const identityRoutes = Object.freeze({
  allowlist: Object.freeze({
    list: defineRoute({
      id: 'identity.allowlist.list',
      method: 'GET',
      path: '/api/v1/identity/allowlist',
      summary: 'Every email of the allowlist of the live site, the newest first.',
      apps: ['master'],
      permission: allowlistRead,
      rateLimit: 'read',
      response: allowlistSchema,
    }),
    add: defineRoute({
      id: 'identity.allowlist.add',
      method: 'POST',
      path: '/api/v1/identity/allowlist',
      summary: 'Adds one email to the allowlist: that email only, never its + aliases.',
      apps: ['master'],
      permission: allowlistChange,
      rateLimit: 'write',
      body: {
        email: emailField,
        note: string('note is text.')
          .trim()
          .min(1, 'note must not be empty.')
          .max(ALLOWLIST_NOTE_MAX, `note is ${String(ALLOWLIST_NOTE_MAX)} characters or less.`)
          .optional(),
      },
      response: allowlistEntrySchema,
      status: 201,
      errors: { IDENTITY_ALREADY_ALLOWLISTED: 409 },
    }),
    remove: defineRoute({
      id: 'identity.allowlist.remove',
      method: 'DELETE',
      path: '/api/v1/identity/allowlist/:entryId',
      summary: 'Takes one email off the allowlist.',
      apps: ['master'],
      permission: allowlistChange,
      rateLimit: 'write',
      params: {
        entryId: string('entryId is required.').regex(OBJECT_ID, 'entryId is an entry’s id.'),
      },
      response: noBody,
      status: 204,
      errors: { IDENTITY_ALLOWLIST_SELF: 409 },
    }),
  }),
  passwordReset: Object.freeze({
    code: defineRoute({
      id: 'identity.password_reset.code',
      method: 'POST',
      path: '/api/v1/identity/password-reset/code',
      summary:
        'Emails a code to reset the password, when the email has an account of the app; the answer is the same either way.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'code',
      // The app the person is in: the email names it.
      body: { email: emailField, app: passwordApp },
      response: strictObject({ challengeId: string() }),
      errors: { IDENTITY_NOT_ALLOWLISTED: 403 },
    }),
    finish: defineRoute({
      id: 'identity.password_reset.finish',
      method: 'POST',
      path: '/api/v1/identity/password-reset',
      summary:
        'Sets a new password with the email’s code and, of an account that has an authenticator, its code or a recovery code; every session of the account ends.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: {
        challengeId: challengeField,
        emailCode: emailCodeField,
        password: passwordField,
        app: passwordApp,
        ...proofFields,
      },
      response: noBody,
      status: 204,
      errors: { IDENTITY_CODE_WRONG: 400, IDENTITY_CHALLENGE_EXPIRED: 400 },
    }),
  }),
  signIn: Object.freeze({
    password: defineRoute({
      id: 'identity.sign_in.password',
      method: 'POST',
      path: '/api/v1/identity/sign-in',
      summary:
        'The first step of a sign-in: the right email and password give a ticket for the next step, or the session itself in a known browser of an account with no authenticator.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      // The app the person signs in to: its session's token is for that app only (SR-031).
      body: { email: emailField, password: passwordField, app: passwordApp },
      response: signInTicketSchema,
      errors: {
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_PASSWORD_RESET_REQUIRED: 403,
        IDENTITY_NO_ROLE_HERE: 403,
      },
    }),
    authenticator: defineRoute({
      id: 'identity.sign_in.authenticator',
      method: 'POST',
      path: '/api/v1/identity/sign-in/authenticator',
      summary:
        'The second step of a sign-in: the ticket and the authenticator’s code, or a recovery code, open the session in cookies.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, app: passwordApp, ...proofFields },
      response: strictObject({ recoveryCodesLeft: codesLeft }),
      errors: {
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_NO_ROLE_HERE: 403,
      },
    }),
    // The accounts with no authenticator: a store's staff whose role needs none (D-554 rule 7).
    email: defineRoute({
      id: 'identity.sign_in.email',
      method: 'POST',
      path: '/api/v1/identity/sign-in/email',
      summary:
        'The second step of a sign-in with no authenticator: the email’s code opens the session in cookies, or, once a role needs one, gives a new authenticator to set up first.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, emailCode: emailCodeField, app: signUpApp },
      /** The new authenticator, before its first code; `null` when the session is open. */
      response: strictObject({ authenticator: newAuthenticatorSchema.nullable() }),
      errors: {
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_NO_ROLE_HERE: 403,
      },
    }),
    sendCode: defineRoute({
      id: 'identity.sign_in.send_code',
      method: 'POST',
      path: '/api/v1/identity/sign-in/email/send',
      summary: 'Emails a new code for a sign-in under way; the one before stops working.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'code',
      body: { challengeId: challengeField, app: signUpApp },
      response: noBody,
      status: 204,
      errors: { IDENTITY_CHALLENGE_EXPIRED: 400 },
    }),
    enroll: defineRoute({
      id: 'identity.sign_in.enroll',
      method: 'POST',
      path: '/api/v1/identity/sign-in/new-authenticator',
      summary:
        'The last step of a sign-in whose role now needs an authenticator: its first code sets it up and opens the session in cookies; answers the recovery codes, once.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, code: codeField, app: signUpApp },
      response: recoveryCodesSchema,
      errors: {
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_NO_ROLE_HERE: 403,
      },
    }),
  }),
  // A person makes their own account at one go (D-551 rule 2): the email, its code, then the password
  // with the authenticator. The account is there only after the last step.
  signUp: Object.freeze({
    state: defineRoute({
      id: 'identity.sign_up.state',
      method: 'GET',
      path: '/api/v1/identity/sign-up',
      summary:
        'Whether new sign-ups are paused now, with the words for it: the page asks as it opens.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'read',
      response: strictObject({ paused: string().nullable() }),
    }),
    code: defineRoute({
      id: 'identity.sign_up.code',
      method: 'POST',
      path: '/api/v1/identity/sign-up/code',
      summary:
        'Starts a sign-up: a code goes to the email, or the news that it has an account already; the answer is the same either way.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'code',
      body: {
        name: nameField,
        email: emailField,
        app: signUpApp,
        /** "I am 18 or older" (D-038, CL-102). */
        adult: adultField,
        /** The version of the Data notice that the page showed and the person agreed to (D-255). */
        noticeVersion: noticeVersionField,
      },
      response: strictObject({ challengeId: string() }),
      errors: { IDENTITY_NOT_ALLOWLISTED: 403, IDENTITY_SIGN_UPS_PAUSED: 503 },
    }),
    email: defineRoute({
      id: 'identity.sign_up.email',
      method: 'POST',
      path: '/api/v1/identity/sign-up/email',
      summary:
        'Confirms the email of a sign-up with its code, in the browser that asked for it: a new authenticator secret and its QR code’s link.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, emailCode: emailCodeField, app: signUpApp },
      response: newAuthenticatorSchema,
      errors: {
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
    finish: defineRoute({
      id: 'identity.sign_up.finish',
      method: 'POST',
      path: '/api/v1/identity/sign-up/finish',
      summary:
        'Makes the account of a confirmed email with its password and the authenticator’s first code; answers the recovery codes, once.',
      apps: SIGN_UP_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: {
        challengeId: challengeField,
        password: passwordField,
        code: codeField,
        app: signUpApp,
      },
      response: recoveryCodesSchema,
      errors: {
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
  }),
  setup: Object.freeze({
    authenticator: defineRoute({
      id: 'identity.setup.authenticator',
      method: 'POST',
      path: '/api/v1/identity/setup/authenticator',
      summary:
        'For a setup token or an invite’s code: a new authenticator secret and its QR code’s link, for the setup’s last step; an invite to a store’s role that needs none has no secret.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      // The app the person is in: an invite of another app says so before anything is typed.
      body: { token: tokenField, app: passwordApp },
      response: setupStartSchema,
      errors: {
        IDENTITY_SETUP_INVALID: 400,
        IDENTITY_INVITE_OTHER_APP: 400,
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
    finish: defineRoute({
      id: 'identity.setup.finish',
      method: 'POST',
      path: '/api/v1/identity/setup/finish',
      summary:
        'Sets the password and the authenticator of a setup token, with its first code, or accepts an invite with them; answers the recovery codes, once, and none for an account with no authenticator.',
      apps: PASSWORD_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: {
        token: tokenField,
        password: passwordField,
        /** The authenticator's first code; none where the first step gave no secret. */
        code: codeField.optional(),
        app: passwordApp,
        /** The two consents of an invite of a store (D-554 rule 6), as a sign-up's. */
        adult: adultField.optional(),
        noticeVersion: noticeVersionField.optional(),
      },
      response: recoveryCodesSchema,
      errors: {
        IDENTITY_SETUP_INVALID: 400,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_INVITE_OTHER_APP: 400,
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
  }),
  authenticator: Object.freeze({
    // Not under the session's path: the refresh cookie goes to refresh and sign-out only (SR-027).
    stepUp: defineRoute({
      id: 'identity.authenticator.step_up',
      method: 'POST',
      path: '/api/v1/identity/step-up',
      summary:
        'A fresh authenticator code (or a recovery code) for the session: the step-up’s 5 minutes (D-185).',
      apps: PASSWORD_APPS,
      permission: authenticatorUse,
      rateLimit: 'sign-in',
      body: proofFields,
      response: strictObject({ stepUpUntil: iso.datetime(), recoveryCodesLeft: codesLeft }),
      errors: { IDENTITY_CODE_WRONG: 400 },
    }),
    recoveryCodes: defineRoute({
      id: 'identity.authenticator.recovery_codes',
      method: 'POST',
      path: '/api/v1/identity/authenticator/recovery-codes',
      summary:
        'New recovery codes for the account, with a code of its own (D-185); the old ones stop working.',
      apps: PASSWORD_APPS,
      permission: authenticatorUse,
      rateLimit: 'sign-in',
      body: { code: codeField },
      response: recoveryCodesSchema,
      errors: { IDENTITY_CODE_WRONG: 400 },
    }),
    // By one's own choice, from the Security page (D-554 rule 7).
    start: defineRoute({
      id: 'identity.authenticator.start',
      method: 'POST',
      path: '/api/v1/identity/authenticator/new',
      summary:
        'A new authenticator secret and its QR code’s link for an account that has none, with its password asked again.',
      apps: SIGN_UP_APPS,
      permission: authenticatorAdd,
      rateLimit: 'sign-in',
      body: { password: passwordField },
      response: newAuthenticatorSchema.extend({ challengeId: string() }),
      errors: { IDENTITY_AUTHENTICATOR_EXISTS: 409 },
    }),
    add: defineRoute({
      id: 'identity.authenticator.add',
      method: 'POST',
      path: '/api/v1/identity/authenticator',
      summary:
        'Sets the new authenticator up with its first code; answers the recovery codes, once, and ends the account’s other sessions.',
      apps: SIGN_UP_APPS,
      permission: authenticatorAdd,
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, code: codeField },
      response: recoveryCodesSchema,
      errors: {
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
        IDENTITY_AUTHENTICATOR_EXISTS: 409,
      },
    }),
    reset: defineRoute({
      id: 'identity.authenticator.reset',
      method: 'POST',
      path: '/api/v1/identity/accounts/:accountId/authenticator/reset',
      summary:
        'Takes away the authenticator of another staff account, or of a seller, and ends its sessions; answers its setup token, once.',
      apps: ['master'],
      permission: authenticatorReset,
      rateLimit: 'write',
      params: { accountId: accountParam },
      response: strictObject({ setupToken: string(), expiresAt: iso.datetime() }),
    }),
  }),
  session: Object.freeze({
    // Public and with no input: the client calls it by itself on a 401 (D-477), with the cookie.
    refresh: defineRoute({
      id: 'identity.session.refresh',
      method: 'POST',
      path: '/api/v1/identity/session/refresh',
      summary:
        'Gives a new access token and a new refresh token for the refresh cookie, in cookies.',
      apps: APPS,
      permission: 'public',
      rateLimit: 'write',
      response: noBody,
      status: 204,
      errors: { IDENTITY_SIGNED_OUT_ELSEWHERE: 401 },
    }),
    // Not under the session's path, so the refresh cookie does not go with it (SR-027, D-498).
    current: defineRoute({
      id: 'identity.session.current',
      method: 'GET',
      path: '/api/v1/identity/me',
      summary:
        'The signed-in account and its session: its email, its permissions in this app, its step-up and the ends of the session.',
      apps: APPS,
      permission: sessionRead,
      rateLimit: 'read',
      response: currentSessionSchema,
    }),
    signOut: defineRoute({
      id: 'identity.session.sign_out',
      method: 'POST',
      path: '/api/v1/identity/session/sign-out',
      summary: 'Ends the session of the refresh cookie and clears its cookies.',
      apps: APPS,
      permission: 'public',
      rateLimit: 'write',
      response: noBody,
      status: 204,
    }),
  }),
  sessions: Object.freeze({
    // Not under the session's path: the refresh cookie stays with its own routes (SR-027).
    list: defineRoute({
      id: 'identity.sessions.list',
      method: 'GET',
      path: '/api/v1/identity/sessions',
      summary: 'The live sessions of the signed-in account in every app: "My devices".',
      apps: APPS,
      permission: sessionRead,
      rateLimit: 'read',
      response: deviceSessionsSchema,
    }),
    end: defineRoute({
      id: 'identity.sessions.end',
      method: 'DELETE',
      path: '/api/v1/identity/sessions/:sessionId',
      summary: 'Signs out another session of the signed-in account; its own is a 404.',
      apps: APPS,
      permission: sessionManage,
      rateLimit: 'write',
      params: {
        sessionId: string('sessionId is required.').regex(
          OBJECT_ID,
          'sessionId is a session’s id.',
        ),
      },
      response: noBody,
      status: 204,
    }),
    endOthers: defineRoute({
      id: 'identity.sessions.end_others',
      method: 'POST',
      path: '/api/v1/identity/sessions/end-others',
      summary:
        'Signs out every session of the signed-in account but its own, in every app; answers how many ended.',
      apps: APPS,
      permission: sessionManage,
      rateLimit: 'write',
      response: strictObject({ ended: int().min(0) }),
    }),
    endAll: defineRoute({
      id: 'identity.sessions.end_all',
      method: 'POST',
      path: '/api/v1/identity/sessions/end-all',
      summary:
        'Ends every session in every app but the caller’s own (SR-009); answers how many ended.',
      apps: ['master'],
      permission: sessionsEndAll,
      rateLimit: 'write',
      response: strictObject({ ended: int().min(0) }),
    }),
  }),
  staff: Object.freeze({
    list: defineRoute({
      id: 'identity.staff.list',
      method: 'GET',
      path: '/api/v1/identity/staff',
      summary:
        'The staff accounts with their roles and places, the newest first, a page at a time: those of the caller’s own area, or everyone for Master.',
      apps: ['super-admin', 'master'],
      permission: staffRead,
      rateLimit: 'read',
      query: {
        role: union(
          [enumOf(STAFF_ACCOUNT_ROLES), subRoleId('role is a role of the staff.')],
          'role is a role of the staff.',
        ).optional(),
        ...pageFields,
      },
      response: staffPageSchema,
    }),
    roles: defineRoute({
      id: 'identity.staff.roles',
      method: 'GET',
      path: '/api/v1/identity/staff/roles',
      summary:
        'The roles that the signed-in account may give: of an area or for all of India, and the sub-roles.',
      apps: ['super-admin', 'master'],
      permission: staffRead,
      rateLimit: 'read',
      response: givenRolesSchema,
    }),
    ofState: defineRoute({
      id: 'identity.staff.of_state',
      method: 'GET',
      path: '/api/v1/identity/staff/states/:stateCode',
      summary:
        'The Super Admins of a state’s districts by name, and what of its staff is to be put right.',
      apps: ['super-admin'],
      permission: staffRead,
      rateLimit: 'read',
      params: { stateCode: areaCodeParam('stateCode') },
      response: stateStaffSchema,
    }),
    ofDistrict: defineRoute({
      id: 'identity.staff.of_district',
      method: 'GET',
      path: '/api/v1/identity/staff/districts/:districtCode',
      summary: 'The Admins of a district’s sub-districts by name.',
      apps: ['super-admin'],
      permission: staffRead,
      rateLimit: 'read',
      params: { districtCode: areaCodeParam('districtCode') },
      response: districtStaffSchema,
    }),
    giveRole: defineRoute({
      id: 'identity.staff.give_role',
      method: 'POST',
      path: '/api/v1/identity/staff/:accountId/grants',
      summary:
        'Gives a staff account its role in one more place, or one for all of India again, until a day.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      params: { accountId: accountParam },
      body: { placeCode: placeCodeField, lastDay: lastDayField },
      response: staffGrantSchema,
      status: 201,
      errors: {
        IDENTITY_PLACE_NOT_FOUND: 422,
        IDENTITY_GRANT_EXISTS: 409,
        // The account's role was a sub-role, and it was deleted (D-546).
        IDENTITY_SUB_ROLE_NOT_FOUND: 422,
      },
    }),
    changeRole: defineRoute({
      id: 'identity.staff.change_role',
      method: 'PUT',
      path: '/api/v1/identity/staff/:accountId/grants/:grantId',
      summary: 'Changes the last day of a staff account’s role in a place.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      params: grantParams,
      body: { lastDay: lastDayField },
      response: staffGrantSchema,
    }),
    removeRole: defineRoute({
      id: 'identity.staff.remove_role',
      method: 'DELETE',
      path: '/api/v1/identity/staff/:accountId/grants/:grantId',
      summary:
        'Takes a staff account’s role in a place away, at once; with its last place its sessions end too.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      params: grantParams,
      response: noBody,
      status: 204,
    }),
  }),
  invites: Object.freeze({
    list: defineRoute({
      id: 'identity.invites.list',
      method: 'GET',
      path: '/api/v1/identity/invites',
      summary:
        'The staff invites that are not accepted yet, the newest first: those of the caller’s own area, or all for Master.',
      apps: ['super-admin', 'master'],
      permission: staffRead,
      rateLimit: 'read',
      response: staffInvitesSchema,
    }),
    create: defineRoute({
      id: 'identity.invites.create',
      method: 'POST',
      path: '/api/v1/identity/invites',
      summary:
        'Invites a person of the allowlist to a role, in a place or for all of India: a one-time code goes to their email.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      body: {
        name: nameField,
        email: emailField,
        role: union(
          [enumOf(APPOINTED_ROLES), subRoleId('role is a role that an invite gives.')],
          'role is a role that an invite gives.',
        ),
        placeCode: placeCodeField,
        lastDay: lastDayField,
      },
      response: staffInviteSchema,
      status: 201,
      errors: {
        IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
        IDENTITY_STAFF_EXISTS: 409,
        IDENTITY_INVITE_EXISTS: 409,
        IDENTITY_PLACE_NOT_FOUND: 422,
        IDENTITY_SUB_ROLE_NOT_FOUND: 422,
      },
    }),
    sendAgain: defineRoute({
      id: 'identity.invites.send_again',
      method: 'POST',
      path: '/api/v1/identity/invites/:inviteId/send',
      summary: 'Emails an invite’s new code; the one before stops working.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      params: inviteParams,
      response: staffInviteSchema,
      errors: { IDENTITY_INVITE_NOT_ALLOWLISTED: 422, IDENTITY_PLACE_NOT_FOUND: 422 },
    }),
    cancel: defineRoute({
      id: 'identity.invites.cancel',
      method: 'DELETE',
      path: '/api/v1/identity/invites/:inviteId',
      summary: 'Cancels an invite: its code stops working.',
      apps: ['super-admin', 'master'],
      permission: staffAppoint,
      rateLimit: 'write',
      params: inviteParams,
      response: noBody,
      status: 204,
    }),
  }),
  subRoles: Object.freeze({
    list: defineRoute({
      id: 'identity.sub_roles.list',
      method: 'GET',
      path: '/api/v1/identity/sub-roles',
      summary: 'The sub-roles with how many have each, and what a sub-role of each role may do.',
      apps: ['master'],
      permission: staffRead,
      rateLimit: 'read',
      response: subRolesSchema,
    }),
    create: defineRoute({
      id: 'identity.sub_roles.create',
      method: 'POST',
      path: '/api/v1/identity/sub-roles',
      summary: 'Makes a sub-role under a role of an area, with a part of what that role may do.',
      apps: ['master'],
      permission: subRoleManage,
      rateLimit: 'write',
      body: { ...subRoleFields, base: enumOf(AREA_ROLES, 'base is a role of an area.') },
      response: subRoleSchema,
      status: 201,
      errors: { IDENTITY_SUB_ROLE_EXISTS: 409 },
    }),
    change: defineRoute({
      id: 'identity.sub_roles.change',
      method: 'PUT',
      path: '/api/v1/identity/sub-roles/:subRoleId',
      summary: 'Changes a sub-role’s name and permissions, for everyone who has it, at once.',
      apps: ['master'],
      permission: subRoleManage,
      rateLimit: 'write',
      params: subRoleParams,
      // `seen`: the last change that the form was opened with; a 409 `CONFLICT` when it has another.
      body: { ...subRoleFields, seen: iso.datetime('seen is an ISO date and time in UTC.') },
      response: subRoleSchema,
      errors: { IDENTITY_SUB_ROLE_EXISTS: 409 },
    }),
    remove: defineRoute({
      id: 'identity.sub_roles.remove',
      method: 'DELETE',
      path: '/api/v1/identity/sub-roles/:subRoleId',
      summary: 'Deletes a sub-role that nobody has in a place and no invite is to.',
      apps: ['master'],
      permission: subRoleManage,
      rateLimit: 'write',
      params: subRoleParams,
      response: noBody,
      status: 204,
      errors: { IDENTITY_SUB_ROLE_IN_USE: 409 },
    }),
  }),
  sellers: Object.freeze({
    list: defineRoute({
      id: 'identity.sellers.list',
      method: 'GET',
      path: '/api/v1/identity/sellers',
      summary:
        'The sellers’ accounts, the newest first, a page at a time: found by a part of the name or the email.',
      apps: ['master'],
      permission: sellerRead,
      rateLimit: 'read',
      query: pageFields,
      response: sellerAccountsSchema,
    }),
  }),
  // A seller's own staff (D-554). No route names a store: it is always that of the grant that lets the
  // call in (SR-034).
  storeStaff: Object.freeze({
    list: defineRoute({
      id: 'identity.store_staff.list',
      method: 'GET',
      path: '/api/v1/identity/store/staff',
      summary: 'The people of the caller’s own store with their roles, and its invites.',
      apps: ['seller'],
      permission: storeStaffRead,
      rateLimit: 'read',
      response: storeStaffSchema,
    }),
    change: defineRoute({
      id: 'identity.store_staff.change',
      method: 'PUT',
      path: '/api/v1/identity/store/staff/:accountId',
      summary:
        'Changes the role of one of the store’s people, or its last day; with another role their sessions end.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      params: accountParams,
      // `seen`: the last change that the form was opened with; a 409 `CONFLICT` when it has another.
      body: { role: storeRoleField, lastDay: lastDayField, seen: seenField },
      response: storeMemberSchema,
    }),
    remove: defineRoute({
      id: 'identity.store_staff.remove',
      method: 'DELETE',
      path: '/api/v1/identity/store/staff/:accountId',
      summary:
        'Takes the role of one of the store’s people away, and ends their sessions, at once.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      params: accountParams,
      response: noBody,
      status: 204,
    }),
    giveAgain: defineRoute({
      id: 'identity.store_staff.give_again',
      method: 'POST',
      path: '/api/v1/identity/store/staff/:accountId/role',
      summary: 'Gives a role again to one of the store’s people whose role has ended.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      params: accountParams,
      body: { role: storeRoleField, lastDay: lastDayField },
      response: storeMemberSchema,
      status: 201,
      errors: { IDENTITY_STORE_FULL: 409 },
    }),
    invite: defineRoute({
      id: 'identity.store_staff.invite',
      method: 'POST',
      path: '/api/v1/identity/store/invites',
      summary:
        'Invites a person of the allowlist to a role of the caller’s own store: a one-time code goes to their email.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      body: { name: nameField, email: emailField, role: storeRoleField, lastDay: lastDayField },
      response: storeInviteSchema,
      status: 201,
      errors: {
        IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
        IDENTITY_EMAIL_NOT_INVITABLE: 409,
        IDENTITY_INVITE_EXISTS: 409,
        IDENTITY_STORE_FULL: 409,
        IDENTITY_STORE_INVITES_USED_UP: 409,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
    sendAgain: defineRoute({
      id: 'identity.store_staff.send_again',
      method: 'POST',
      path: '/api/v1/identity/store/invites/:inviteId/send',
      summary: 'Emails a new code of one of the store’s invites; the one before stops working.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      params: inviteParams,
      response: storeInviteSchema,
      errors: {
        IDENTITY_INVITE_NOT_ALLOWLISTED: 422,
        IDENTITY_STORE_INVITES_USED_UP: 409,
        IDENTITY_SIGN_UPS_PAUSED: 503,
      },
    }),
    cancel: defineRoute({
      id: 'identity.store_staff.cancel',
      method: 'DELETE',
      path: '/api/v1/identity/store/invites/:inviteId',
      summary: 'Cancels one of the store’s invites: its code stops working.',
      apps: ['seller'],
      permission: storeStaffManage,
      rateLimit: 'write',
      params: inviteParams,
      response: noBody,
      status: 204,
    }),
  }),
  policies: Object.freeze({
    get: defineRoute({
      id: 'identity.policy.get',
      method: 'GET',
      path: '/api/v1/identity/policies/:policy',
      summary: 'A policy in its version of now: the seller agreement, with its undertaking.',
      apps: ['seller'],
      permission: 'public',
      rateLimit: 'read',
      params: policyParams,
      response: policySchema,
    }),
    agree: defineRoute({
      id: 'identity.policy.agree',
      method: 'POST',
      path: '/api/v1/identity/policies/:policy/agree',
      summary:
        'Keeps that the asker agrees to the version they read, and gives its undertaking; once a version.',
      apps: ['seller'],
      permission: consentGive,
      rateLimit: 'write',
      params: policyParams,
      body: {
        version: versionField,
        agreed: literal(true, 'agreed is true: the text is agreed to.'),
        /** A tick of its own (D-240): the content, the goods and the photos are the seller's to answer for. */
        undertaking: literal(true, 'undertaking is true: it is given.'),
      },
      response: noBody,
      status: 204,
      errors: { IDENTITY_POLICY_CHANGED: 409 },
    }),
    sellerNotice: defineRoute({
      id: 'identity.seller_notice.agree',
      method: 'POST',
      path: '/api/v1/identity/seller-notice/agree',
      summary:
        'Keeps that a seller agrees to the notice about their business’s details, before any is taken.',
      apps: ['seller'],
      permission: consentGive,
      rateLimit: 'write',
      body: {
        version: versionField,
        agreed: literal(true, 'agreed is true: the notice is agreed to.'),
      },
      response: noBody,
      status: 204,
      errors: { IDENTITY_POLICY_CHANGED: 409 },
    }),
  }),
});

/**
 * The role of one of a store's people ends soon (D-554 rule 8): notify tells the owner in the app, and
 * the person has an email of their own. Never a name: the owner's Staff page has it.
 */
export const storeRoleEndingEvent = defineEvent({
  type: 'identity.storeRole.ending',
  version: 1,
  description: 'A role that an Account Owner gave in their store ends within 30 days.',
  data: {
    sellerId: string('sellerId is text.').regex(OBJECT_ID, 'sellerId is an id.'),
    /** The Account Owner, whom it is told to. */
    ownerId: string('ownerId is text.').regex(OBJECT_ID, 'ownerId is an id.'),
    role: enumOf(STORE_ROLES, 'role is a role of a store.'),
    lastDay: iso.date('lastDay is a day, YYYY-MM-DD.'),
  },
});

/**
 * Why an account was closed (D-554 rules 9, 12 and 13): the laptop's command asked for it; its store
 * closed; or its role in a store ended 30 days ago.
 */
export const CLOSED_WHYS = ['asked', 'storeClosed', 'roleEnded'] as const;
export type ClosedWhy = (typeof CLOSED_WHYS)[number];

/**
 * An account is gone for good (docs/ARCHITECTURE.md §10.3 rule 10, SR-066): every service deletes
 * what it has of the account, with a sealed copy where the law asks for one. Only the id: the email
 * is in no event.
 */
export const accountErasedEvent = defineEvent({
  type: 'identity.account.erased',
  version: 1,
  description: 'An account was closed and its data is to go from every service.',
  data: {
    accountId: string('accountId is text.').regex(OBJECT_ID, 'accountId is an id.'),
    /** The app that the account signed in to: its last email is from it. */
    app: enumOf(APPS, 'app is one of the apps.'),
    why: enumOf(CLOSED_WHYS, 'why is one of the reasons.'),
  },
});

export const IDENTITY_ROUTES = Object.freeze([
  ...Object.values(identityRoutes.allowlist),
  ...Object.values(identityRoutes.passwordReset),
  ...Object.values(identityRoutes.signIn),
  ...Object.values(identityRoutes.signUp),
  ...Object.values(identityRoutes.setup),
  ...Object.values(identityRoutes.authenticator),
  ...Object.values(identityRoutes.session),
  ...Object.values(identityRoutes.sessions),
  ...Object.values(identityRoutes.staff),
  ...Object.values(identityRoutes.invites),
  ...Object.values(identityRoutes.subRoles),
  ...Object.values(identityRoutes.sellers),
  ...Object.values(identityRoutes.storeStaff),
  ...Object.values(identityRoutes.policies),
]);
