/**
 * What a security email tells of: a session ended for a refresh token used twice (D-489 rule 6);
 * an authenticator added or reset, recovery codes renewed or one used, a password reset (D-491).
 */
export const SECURITY_KINDS = [
  'sessionReused',
  'authenticatorAdded',
  'authenticatorReset',
  'recoveryCodesRenewed',
  'recoveryCodeUsed',
  'passwordReset',
] as const;
export type SecurityKind = (typeof SECURITY_KINDS)[number];

/**
 * The browser as identity names it ("Chrome on Windows"): letters, digits and spaces only, so no
 * text that a mail app would turn into a link reaches the email (D-419).
 */
export const BROWSER = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+){0,7}$/;
