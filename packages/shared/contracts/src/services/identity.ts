// The identity service's side of the contracts (docs/tasks/08-identity/TASK.md §3.9 to §3.11,
// D-488, D-489, D-491): the allowlist of the live site's emails (D-133) and its audited actions, a
// staff password reset, the staff sign-in in its two steps, the setup of an authenticator by a
// one-time token, the step-up and the recovery codes, Master's reset of a lost authenticator, a
// session's refresh and sign-out, the signed-in account's own session (D-498), and all its live
// sessions, "My devices" (D-533, D-535).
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
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { APPS } from '../constants/apps.ts';
import { SERVICES } from '../constants/services.ts';
import { defineErrors } from '../error-codes.ts';
import { definePermission } from '../permission.ts';
import { defineRoute } from '../route.ts';

/** How an allowlist entry matches: the email only, or the email and its `+` aliases (D-405). */
export const ALLOWLIST_KINDS = ['exact', 'aliases'] as const;
export type AllowlistKind = (typeof ALLOWLIST_KINDS)[number];

/** The apps of the staff, whose password is reset with an email code and the authenticator (D-488). */
export const STAFF_APPS = [
  'admin',
  'finance',
  'growth-studio',
  'logistics-ops',
  'master',
  'super-admin',
  'support-desk',
] as const;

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

/** Taking away another staff account's lost authenticator: Master's (D-200, D-491). */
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

export const identityPermissions = Object.freeze({
  allowlistRead,
  allowlistChange,
  authenticatorUse,
  authenticatorReset,
  sessionRead,
  sessionManage,
  sessionsEndAll,
  settingsChange,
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
    description: 'An authenticator and new recovery codes were set up with a setup token.',
    shown: ['purpose'],
  },
  'authenticator.reset': {
    description: 'Master took away a staff account’s authenticator and ended its sessions.',
    shown: [],
  },
  'recoveryCodes.renewed': {
    description: 'An account made new recovery codes; the old ones no longer work.',
    shown: [],
  },
  'password.reset': {
    description: 'A staff password was reset with the email’s code and the authenticator.',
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
 * A sign-in's first step, passed (D-489): the ticket's id for the next step, the authenticator's,
 * which gives the session (ST-4).
 */
export const signInTicketSchema = strictObject({
  challengeId: string(),
  next: literal('authenticator'),
});

const noBody = nothing('The answer has no body.');
const staffApp = enumOf(STAFF_APPS, 'app is one of the staff apps.');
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

const codesLeft = int().min(0).max(RECOVERY_CODE_COUNT);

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
        'Emails a code to reset the password, when the email has a staff account; the answer is the same either way.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'code',
      // The app the person is in: the email names it.
      body: { email: emailField, app: staffApp },
      response: strictObject({ challengeId: string() }),
      errors: { IDENTITY_NOT_ALLOWLISTED: 403 },
    }),
    finish: defineRoute({
      id: 'identity.password_reset.finish',
      method: 'POST',
      path: '/api/v1/identity/password-reset',
      summary:
        'Sets a new staff password with the email’s code and the authenticator’s code (or a recovery code); every session of the account ends.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: {
        challengeId: challengeField,
        emailCode: emailCodeField,
        password: passwordField,
        app: staffApp,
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
        'The first step of a staff sign-in: the right email and password give a ticket for the authenticator step.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      // The app the person signs in to: its session's token is for that app only (SR-031).
      body: { email: emailField, password: passwordField, app: staffApp },
      response: signInTicketSchema,
      errors: {
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_PASSWORD_RESET_REQUIRED: 403,
      },
    }),
    authenticator: defineRoute({
      id: 'identity.sign_in.authenticator',
      method: 'POST',
      path: '/api/v1/identity/sign-in/authenticator',
      summary:
        'The second step of a staff sign-in: the ticket and the authenticator’s code, or a recovery code, open the session in cookies.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { challengeId: challengeField, app: staffApp, ...proofFields },
      response: strictObject({ recoveryCodesLeft: codesLeft }),
      errors: {
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_CODE_WRONG: 400,
        IDENTITY_CHALLENGE_EXPIRED: 400,
      },
    }),
  }),
  setup: Object.freeze({
    authenticator: defineRoute({
      id: 'identity.setup.authenticator',
      method: 'POST',
      path: '/api/v1/identity/setup/authenticator',
      summary:
        'For a setup token: a new authenticator secret and its QR code’s link, for the setup’s last step.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { token: tokenField },
      response: strictObject({ email: string(), secret: string(), otpauthUri: string() }),
      errors: { IDENTITY_SETUP_INVALID: 400 },
    }),
    finish: defineRoute({
      id: 'identity.setup.finish',
      method: 'POST',
      path: '/api/v1/identity/setup/finish',
      summary:
        'Sets the password and the authenticator of a setup token, with its first code; answers the recovery codes, once.',
      apps: STAFF_APPS,
      permission: 'public',
      rateLimit: 'sign-in',
      body: { token: tokenField, password: passwordField, code: codeField, app: staffApp },
      response: recoveryCodesSchema,
      errors: { IDENTITY_SETUP_INVALID: 400, IDENTITY_CODE_WRONG: 400 },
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
      apps: STAFF_APPS,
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
      apps: STAFF_APPS,
      permission: authenticatorUse,
      rateLimit: 'sign-in',
      body: { code: codeField },
      response: recoveryCodesSchema,
      errors: { IDENTITY_CODE_WRONG: 400 },
    }),
    reset: defineRoute({
      id: 'identity.authenticator.reset',
      method: 'POST',
      path: '/api/v1/identity/accounts/:accountId/authenticator/reset',
      summary:
        'Takes away another staff account’s authenticator and ends its sessions; answers its setup token, once.',
      apps: ['master'],
      permission: authenticatorReset,
      rateLimit: 'write',
      params: {
        accountId: string('accountId is required.').regex(
          OBJECT_ID,
          'accountId is an account’s id.',
        ),
      },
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
});

export const IDENTITY_ROUTES = Object.freeze([
  ...Object.values(identityRoutes.allowlist),
  ...Object.values(identityRoutes.passwordReset),
  ...Object.values(identityRoutes.signIn),
  ...Object.values(identityRoutes.setup),
  ...Object.values(identityRoutes.authenticator),
  ...Object.values(identityRoutes.session),
  ...Object.values(identityRoutes.sessions),
]);
