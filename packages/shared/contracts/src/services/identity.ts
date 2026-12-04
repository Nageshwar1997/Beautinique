// The identity service's side of the contracts (docs/tasks/08-identity/TASK.md §3.9, D-488): the
// allowlist of the live site's emails (D-133) and its audited actions, and the first public route,
// the code of a staff password reset.
import { array, enum as enumOf, iso, strictObject, string, undefined as nothing } from 'zod';

import { defineAuditActions } from '../audit.ts';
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

const OBJECT_ID = /^[a-f0-9]{24}$/;

/** The identity service's own error codes. */
export const identityErrors = defineErrors('identity', {
  /** Not on the allowlist of the live site (D-133): "This is a demo store." */
  NOT_ALLOWLISTED: 403,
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

const noBody = nothing('The answer has no body.');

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
      body: { email: emailField, app: enumOf(STAFF_APPS, 'app is one of the staff apps.') },
      response: strictObject({ challengeId: string() }),
      errors: { IDENTITY_NOT_ALLOWLISTED: 403 },
    }),
  }),
});

export const IDENTITY_ROUTES = Object.freeze([
  ...Object.values(identityRoutes.allowlist),
  ...Object.values(identityRoutes.passwordReset),
]);
