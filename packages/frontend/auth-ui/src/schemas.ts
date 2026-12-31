import {
  EMAIL_MAX,
  PASSWORD_INPUT_MAX,
  PASSWORD_LENGTH,
  PERSON_NAME,
} from '@beautinique/shared-contracts';
import { boolean, email, string, strictObject } from 'zod';

/** The length in characters (Unicode code points), as identity counts it (SR-013). */
const characters = (value: string) => Array.from(value).length;

// The checks of the forms, before a call: the same rules as identity, in the app's own words. The
// server checks again on every call (docs/RULES.md CR-29).

// One example for a staff member's email and a seller's (D-551).
const accountEmail = email('Enter an email address, like name@example.com').max(
  EMAIL_MAX,
  `Use at most ${String(EMAIL_MAX)} characters.`,
);

/** A password at sign-in: only that it is there (its rules are for a new one). */
const currentPassword = string()
  .min(1, 'Enter your password')
  .max(PASSWORD_INPUT_MAX, `Use at most ${String(PASSWORD_INPUT_MAX)} characters.`);

/** A new password: its length in characters, and no other rule (SR-013, DS-10.4). */
export const newPassword = string()
  .refine(
    (value) => characters(value) >= PASSWORD_LENGTH.min,
    `Use at least ${String(PASSWORD_LENGTH.min)} characters.`,
  )
  .refine(
    (value) => characters(value) <= PASSWORD_LENGTH.max,
    `Use at most ${String(PASSWORD_LENGTH.max)} characters.`,
  );

/** The authenticator app's code. */
export const authenticatorCode = string().regex(
  /^\d{6}$/,
  'Enter the 6-digit code from your authenticator app',
);

/** A recovery code as it was shown (XXXXX-XXXXX), any case, with or without the dash. */
export const recoveryCode = string()
  .trim()
  .regex(/^[A-Za-z2-7]{5}[\s-]?[A-Za-z2-7]{5}$/, 'Enter a recovery code, like ABCDE-23456');

export const passwordStepSchema = strictObject({ email: accountEmail, password: currentPassword });

export const codeStepSchema = strictObject({ code: authenticatorCode });

export const recoveryStepSchema = strictObject({ recoveryCode });

export const setupTokenSchema = strictObject({
  token: string()
    .trim()
    .min(1, 'Paste the code you were given')
    .max(64, 'The code is shorter than this. Paste only the code.'),
});

const adultTick = boolean().refine(
  (ticked) => ticked,
  'An account is only for a person of 18 or older.',
);
const noticeTick = boolean().refine((ticked) => ticked, 'Read the Data notice, then tick this.');

/**
 * The last step of a setup and of a sign-up: a password; the new authenticator's first code, where
 * there is one; and the two consents, where the step asks for them (D-554 rule 6).
 */
export const finishAccountSchema = (asks: { code: boolean; consents: boolean }) =>
  strictObject({
    password: newPassword,
    code: asks.code ? authenticatorCode : string(),
    adult: asks.consents ? adultTick : boolean(),
    notice: asks.consents ? noticeTick : boolean(),
  });

export const resetEmailSchema = strictObject({ email: accountEmail });

const emailCode = string().regex(/^\d{6}$/, 'Enter the 6-digit code from the email');

export const resetFinishSchema = strictObject({ emailCode, password: newPassword });

/** The first step of a sign-up (D-551 rules 2 and 4): both ticks are the person's own. */
export const signUpSchema = strictObject({
  name: string()
    .trim()
    .min(PERSON_NAME.min, 'Enter your full name')
    .max(PERSON_NAME.max, `Use at most ${String(PERSON_NAME.max)} characters.`)
    .regex(PERSON_NAME.letters, 'Use letters, spaces and marks only.'),
  email: accountEmail,
  adult: adultTick,
  notice: noticeTick,
});

/** The code that went to the email, of a sign-up and of a sign-in. */
export const emailCodeSchema = strictObject({ emailCode });

/** The password again, before a new authenticator on the Security page. */
export const passwordAgainSchema = strictObject({ password: currentPassword });
