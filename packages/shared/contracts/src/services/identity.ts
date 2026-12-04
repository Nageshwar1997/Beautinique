// The identity service's side of the contracts (docs/tasks/08-identity/TASK.md §3.9 and §3.10,
// D-488, D-489): the allowlist of the live site's emails (D-133) and its audited actions, the code
// of a staff password reset, the first step of a staff sign-in, and a session's refresh and sign-out.
import {
  array,
  enum as enumOf,
  iso,
  literal,
  strictObject,
  string,
  undefined as nothing,
} from 'zod';

import { defineAuditActions } from '../audit.ts';
import { APPS } from '../constants/apps.ts';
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

/**
 * The cookies of a session (SR-027, D-489): the access token's on every path, the refresh token's
 * on the session's routes only, and the browser's device for a year. All `HttpOnly` and `Secure`.
 */
export const SESSION_COOKIES = Object.freeze({
  access: '__Host-bq_access',
  refresh: '__Secure-bq_refresh',
  device: '__Host-bq_device',
});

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

export const identityPermissions = Object.freeze({ allowlistRead, allowlistChange });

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
      body: {
        email: emailField,
        password: string('password is required.').max(
          PASSWORD_INPUT_MAX,
          `password is ${String(PASSWORD_INPUT_MAX)} characters or less.`,
        ),
        app: staffApp,
      },
      response: signInTicketSchema,
      errors: {
        IDENTITY_NOT_ALLOWLISTED: 403,
        IDENTITY_SIGN_IN_FAILED: 401,
        IDENTITY_PASSWORD_RESET_REQUIRED: 403,
      },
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
});

export const IDENTITY_ROUTES = Object.freeze([
  ...Object.values(identityRoutes.allowlist),
  ...Object.values(identityRoutes.passwordReset),
  ...Object.values(identityRoutes.signIn),
  ...Object.values(identityRoutes.session),
]);
