/**
 * What a security email tells of: a session ended for a refresh token used twice (D-489 rule 6);
 * an authenticator added or reset, recovery codes renewed or one used, a password reset (D-491); a
 * sign-up with an email that has an account already (D-551 rule 2); and a role of the staff that ends
 * soon (D-545 rule 4), which no browser did.
 */
export const SECURITY_KINDS = [
  'sessionReused',
  'authenticatorAdded',
  'authenticatorReset',
  'recoveryCodesRenewed',
  'recoveryCodeUsed',
  'passwordReset',
  'accountExists',
  'roleEnding',
] as const;
export type SecurityKind = (typeof SECURITY_KINDS)[number];

/** The most characters of a role's place: "Haveli, Pune, Maharashtra". */
export const PLACE_MAX = 380;

/**
 * Whether the values are those of the kind: a role that ends has its place and no browser, and every
 * other kind has the browser it happened on.
 */
export const fitsKind = (value: {
  kind: SecurityKind;
  browser?: string | undefined;
  place?: string | undefined;
}): boolean =>
  value.kind === 'roleEnding'
    ? value.browser === undefined
    : value.browser !== undefined && value.place === undefined;

/**
 * The browser as identity names it ("Chrome on Windows"): letters, digits and spaces only, so no
 * text that a mail app would turn into a link reaches the email (D-419).
 */
export const BROWSER = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+){0,7}$/;
