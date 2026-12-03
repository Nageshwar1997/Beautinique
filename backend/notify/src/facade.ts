// The one part of the notify service that another service may import (docs/RULES.md CR-13).
import { defineFacade } from '@beautinique/backend-server-kit';
import { APPS } from '@beautinique/shared-contracts';
import { email, enum as enumOf, int, iso, null as nullOf, string, strictObject } from 'zod';

import { CODE_PURPOSES } from './purposes.ts';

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

/**
 * The calls other services make on notify (docs/ARCHITECTURE.md §2.3): identity's code email,
 * at once, on the codes' line (D-142). It answers `null` once the provider took the email, or a
 * 503 to try again.
 */
export const notifyFacade = defineFacade('notify', {
  sendCode: { input: codeEmailSchema, output: nullOf() },
});
