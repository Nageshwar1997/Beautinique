// The one part of the notify service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { APPS, SERVICES } from '@beautinique/shared-contracts';
import {
  email,
  enum as enumOf,
  int,
  iso,
  null as nullOf,
  record,
  string,
  strictObject,
  union,
} from 'zod';

import { ALERT_KIND_NAMES } from './alerts/kinds.ts';
import { CODE_PURPOSES } from './purposes.ts';
import { BROWSER, fitsKind, PLACE_MAX, SECURITY_KINDS } from './security-kinds.ts';

export {
  ALERT_KINDS,
  ALERT_KIND_NAMES,
  type AlertKindName,
  type Severity,
} from './alerts/kinds.ts';
export { CODE_PURPOSES, type CodePurpose } from './purposes.ts';
export { SECURITY_KINDS, type SecurityKind } from './security-kinds.ts';

/** A 6 digit code (SR-015). */
const DIGITS = /^\d{6}$/;
/** An invite's code: a random token in base64url (D-469). */
const INVITE = /^[A-Za-z0-9_-]{16,64}$/;

const browserField = string('browser is text.')
  .max(40, 'browser is 40 characters or less.')
  .regex(BROWSER, 'browser is words of letters and digits, like "Chrome on Windows".');

/** How long a code works at most, in minutes: an hour, and an invite's 72 hours (SR-025). */
const VALID_MINUTES_MAX = 60;
const INVITE_MINUTES_MAX = 72 * 60;

/** A detail or a place is text, never a link (SR-099): an email carries none. */
const LINKISH = /:\/\/|www\./i;

/**
 * What identity gives for a code's email. The code is in this call only (SR-015). An invite has no
 * browser: the person did not ask for it from one.
 */
export const codeEmailSchema = strictObject(
  {
    to: email('to must be an email address.'),
    app: enumOf(APPS, 'app must be one of the apps.'),
    purpose: enumOf(CODE_PURPOSES, 'purpose must be one of the codes’ purposes.'),
    code: string('code is required.'),
    validMinutes: int('validMinutes is a whole number.')
      .min(1, 'validMinutes is 1 or more.')
      .max(INVITE_MINUTES_MAX, `validMinutes is ${String(INVITE_MINUTES_MAX)} or less.`),
    requestedAt: iso.datetime('requestedAt is an ISO date and time in UTC.'),
    browser: browserField.optional(),
  },
  'A code email is { to, app, purpose, code, validMinutes, requestedAt, browser } and nothing else.',
)
  .refine((value) => (value.purpose === 'invite' ? INVITE : DIGITS).test(value.code), {
    error: 'code is 6 digits; an invite code is 16 to 64 letters, digits, _ and -.',
    path: ['code'],
  })
  .refine((value) => value.purpose === 'invite' || value.validMinutes <= VALID_MINUTES_MAX, {
    error: 'validMinutes is 60 or less; only an invite works for longer.',
    path: ['validMinutes'],
  })
  .refine((value) => (value.purpose === 'invite') === (value.browser === undefined), {
    error: 'browser is required, but an invite has none.',
    path: ['browser'],
  });

const OBJECT_ID = /^[a-f0-9]{24}$/;

/**
 * What identity gives for a security email (D-489 rule 6): the account, whose address identity
 * gives at the send, the app, what happened, when and on which browser. No IP and no link. A role
 * that ends soon has its place in place of a browser, and `at` is its end (D-545 rule 4).
 */
export const securityEmailSchema = strictObject(
  {
    /** Of what the email tells: asked again with the same id, it is still one email. */
    id: string('id is text.').regex(OBJECT_ID, 'id is an id.').optional(),
    accountId: string('accountId is required.').regex(OBJECT_ID, 'accountId is an id.'),
    app: enumOf(APPS, 'app must be one of the apps.'),
    kind: enumOf(SECURITY_KINDS, 'kind must be one of the security emails.'),
    at: iso.datetime('at is an ISO date and time in UTC.'),
    browser: browserField.optional(),
    place: string('place is text.')
      .min(1, 'place must not be empty.')
      .max(PLACE_MAX, `place is ${String(PLACE_MAX)} characters or less.`)
      .refine((value) => !LINKISH.test(value), 'place is not a link.')
      .optional(),
  },
  'A security email is { id, accountId, app, kind, at, browser, place } and nothing else.',
).refine(fitsKind, {
  error: 'browser is required; only a role that ends has a place, and no browser.',
  path: ['browser'],
});

/** A caller's own part of an alert's fingerprint: what tells two alerts of one kind apart. */
const ALERT_KEY = /^[A-Za-z0-9._:-]{1,120}$/;
const DETAIL_NAME = /^[a-z][A-Za-z0-9]{0,31}$/;

/** An alert's kind, its service and the caller's key: the fingerprint (D-483). */
const alertWho = {
  kind: enumOf(ALERT_KIND_NAMES, 'kind must be one of the alert kinds.'),
  service: enumOf(SERVICES, 'service must be one of the services.'),
  key: string('key is text.')
    .regex(ALERT_KEY, 'key is 1 to 120 letters, digits, ., _, : and -.')
    .optional(),
};

/**
 * What a service gives to raise an alert (D-482 rule 5, D-483): one of the kinds, and a few ids for
 * the box (an event id, a job's name), never personal data.
 */
export const raiseAlertSchema = strictObject(
  {
    ...alertWho,
    details: record(
      string().regex(DETAIL_NAME, 'a detail is named in camelCase, 32 characters or less.'),
      union([
        string('a detail is text or a whole number.')
          .max(200, 'a detail is 200 characters or less.')
          .refine((value) => !LINKISH.test(value), 'a detail is not a link.'),
        int('a detail is text or a whole number.'),
      ]),
      'details is a record of text and whole numbers.',
    )
      .refine((value) => Object.keys(value).length <= 8, 'details has 8 entries or less.')
      .optional(),
  },
  'An alert is { kind, service, key, details } and nothing else.',
);

export const resolveAlertSchema = strictObject(
  alertWho,
  'A resolved alert is { kind, service, key } and nothing else.',
);

/** A session that signed out (SR-074): its browser's push goes at once. */
export const forgetPushSchema = strictObject(
  { sessionId: string('sessionId is required.').regex(OBJECT_ID, 'sessionId is an id.') },
  'forgetPush takes { sessionId } and nothing else.',
);

/**
 * The calls other services make on notify (docs/ARCHITECTURE.md §2.3): identity's code email,
 * at once, on the codes' line (D-142), which answers `null` once the provider took the email, or a
 * 503 to try again; an account's security email, by the queue on the line `other` (D-489); and
 * the owner's alerts (D-482 rule 5, D-483): one goes into its box in the call,
 * and its push and email go by the queue. The same fingerprint within the hour only counts again.
 * `forgetPush` is identity's at a sign-out: that browser gets no more of its person's news.
 */
export const notifyFacade = defineFacade('notify', {
  sendCode: { input: codeEmailSchema, output: nullOf() },
  sendSecurity: { input: securityEmailSchema, output: nullOf() },
  raiseAlert: { input: raiseAlertSchema, output: nullOf() },
  resolveAlert: { input: resolveAlertSchema, output: nullOf() },
  forgetPush: { input: forgetPushSchema, output: nullOf() },
});
