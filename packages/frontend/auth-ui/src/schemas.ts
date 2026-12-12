import { EMAIL_MAX, PASSWORD_INPUT_MAX, PASSWORD_LENGTH } from '@beautinique/shared-contracts';
import { email, string, strictObject } from 'zod';

/** The length in characters (Unicode code points), as identity counts it (SR-013). */
const characters = (value: string) => Array.from(value).length;

// The checks of the forms, before a call: the same rules as identity, in the app's own words. The
// server checks again on every call (docs/RULES.md CR-29).

const workEmail = email('Enter an email address, like name@company.in').max(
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

export const passwordStepSchema = strictObject({ email: workEmail, password: currentPassword });

export const codeStepSchema = strictObject({ code: authenticatorCode });

export const recoveryStepSchema = strictObject({ recoveryCode });

export const setupTokenSchema = strictObject({
  token: string()
    .trim()
    .min(1, 'Paste the setup token you were given')
    .max(64, 'A setup token is shorter than this. Paste only the token.'),
});

export const setupFinishSchema = strictObject({ password: newPassword, code: authenticatorCode });

export const resetEmailSchema = strictObject({ email: workEmail });

export const resetFinishSchema = strictObject({
  emailCode: string().regex(/^\d{6}$/, 'Enter the 6-digit code from the email'),
  password: newPassword,
});
