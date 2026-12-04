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

export {
  ALERT_KINDS,
  ALERT_KIND_NAMES,
  type AlertKindName,
  type Severity,
} from './alerts/kinds.ts';
export { CODE_PURPOSES, type CodePurpose } from './purposes.ts';

/** A 6 digit code (SR-015). */
const DIGITS = /^\d{6}$/;
/** An invite's code: a random token in base64url (D-469). */
const INVITE = /^[A-Za-z0-9_-]{16,64}$/;
/**
 * The browser as identity names it ("Chrome on Windows"): letters, digits and spaces only, so no
 * text that a mail app would turn into a link reaches the email (D-419).
 */
const BROWSER = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+){0,7}$/;

/** What identity gives for a code's email. The code is in this call only (SR-015). */
export const codeEmailSchema = strictObject(
  {
    to: email('to must be an email address.'),
    app: enumOf(APPS, 'app must be one of the apps.'),
    purpose: enumOf(CODE_PURPOSES, 'purpose must be one of the codes’ purposes.'),
    code: string('code is required.'),
    validMinutes: int('validMinutes is a whole number.')
      .min(1, 'validMinutes is 1 or more.')
      .max(60, 'validMinutes is 60 or less.'),
    requestedAt: iso.datetime({ message: 'requestedAt is an ISO date and time in UTC.' }),
    browser: string('browser is required.')
      .max(40, 'browser is 40 characters or less.')
      .regex(BROWSER, 'browser is words of letters and digits, like "Chrome on Windows".'),
  },
  'A code email is { to, app, purpose, code, validMinutes, requestedAt, browser } and nothing else.',
).refine((value) => (value.purpose === 'invite' ? INVITE : DIGITS).test(value.code), {
  message: 'code is 6 digits; an invite code is 16 to 64 letters, digits, _ and -.',
  path: ['code'],
});

/** A caller's own part of an alert's fingerprint: what tells two alerts of one kind apart. */
const ALERT_KEY = /^[A-Za-z0-9._:-]{1,120}$/;
const DETAIL_NAME = /^[a-z][A-Za-z0-9]{0,31}$/;
/** A detail is text, never a link (SR-099): the box shows it as text, and no email carries it. */
const LINKISH = /:\/\/|www\./i;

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

/**
 * The calls other services make on notify (docs/ARCHITECTURE.md §2.3): identity's code email,
 * at once, on the codes' line (D-142), which answers `null` once the provider took the email, or a
 * 503 to try again; and the owner's alerts (D-482 rule 5, D-483): one goes into its box in the call,
 * and its push and email go by the queue. The same fingerprint within the hour only counts again.
 */
export const notifyFacade = defineFacade('notify', {
  sendCode: { input: codeEmailSchema, output: nullOf() },
  raiseAlert: { input: raiseAlertSchema, output: nullOf() },
  resolveAlert: { input: resolveAlertSchema, output: nullOf() },
});
