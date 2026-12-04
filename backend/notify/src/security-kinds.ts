/** What a security email tells of (D-489 rule 6): a session ended for a refresh token used twice. */
export const SECURITY_KINDS = ['sessionReused'] as const;
export type SecurityKind = (typeof SECURITY_KINDS)[number];

/**
 * The browser as identity names it ("Chrome on Windows"): letters, digits and spaces only, so no
 * text that a mail app would turn into a link reaches the email (D-419).
 */
export const BROWSER = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+){0,7}$/;
