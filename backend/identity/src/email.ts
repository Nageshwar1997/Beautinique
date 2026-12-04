import { domainToASCII } from 'node:url';

/** Why an email is turned away (SR-092). */
export type EmailProblem = 'not-an-email' | 'not-ascii';

export type NormalizedEmail =
  | {
      ok: true;
      /** The one form of the email that identity keeps and matches by (SR-092). */
      emailNorm: string;
      /** The inbox behind it: the local part up to its first `+`, and the domain (SR-092). */
      mailboxKey: string;
    }
  | { ok: false; problem: EmailProblem };

/** What the app shows for each problem, as it is (SR-092: a clear message). */
export const EMAIL_PROBLEM_MESSAGES: Readonly<Record<EmailProblem, string>> = Object.freeze({
  'not-an-email': 'Enter a valid email address.',
  'not-ascii': 'Use an email address with only English letters, digits and symbols before the @.',
});

// RFC 5321 §4.5.3.1: a local part of up to 64 octets, a whole address of up to 254.
const LOCAL_MAX = 64;
const EMAIL_MAX = 254;
// Printable ASCII but space, `@`, `"`, `(`, `)`, `,`, `:`, `;`, `<`, `>`, `[`, `\` and `]`: what a
// plain address may hold before its `@`.
const LOCAL = /^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~.]+$/;
// Anything outside printable ASCII.
const NOT_ASCII = /[^\x20-\x7e]/;
// The domain once it is ASCII: labels of letters, digits and `-`, at least two, no empty label,
// so no trailing dot (`gmail.com.` is not `gmail.com`).
const DOMAIN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

/**
 * The email's one form (SR-092): spaces before and after taken away, all of it small letters,
 * the domain in ASCII (IDNA), and the local part only in ASCII, else a clear message. `+` and dots
 * stay as they are: `owner+a@gmail.com` and `owner@gmail.com` are two emails (D-017).
 */
export function normalizeEmail(input: string): NormalizedEmail {
  const trimmed = input.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at !== trimmed.indexOf('@')) return { ok: false, problem: 'not-an-email' };
  const local = trimmed.slice(0, at);
  if (NOT_ASCII.test(local)) return { ok: false, problem: 'not-ascii' };
  if (local.length > LOCAL_MAX || !LOCAL.test(local)) return { ok: false, problem: 'not-an-email' };
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { ok: false, problem: 'not-an-email' };
  }
  const domain = domainToASCII(trimmed.slice(at + 1).toLowerCase());
  if (!DOMAIN.test(domain)) return { ok: false, problem: 'not-an-email' };
  const emailNorm = `${local.toLowerCase()}@${domain}`;
  if (emailNorm.length > EMAIL_MAX) return { ok: false, problem: 'not-an-email' };
  return { ok: true, emailNorm, mailboxKey: mailboxKeyOf(emailNorm) };
}

/** The local part and the domain of an `emailNorm`. */
export function partsOf(emailNorm: string): { local: string; domain: string } {
  const at = emailNorm.lastIndexOf('@');
  return { local: emailNorm.slice(0, at), domain: emailNorm.slice(at + 1) };
}

/**
 * The inbox of an `emailNorm` (SR-092): what comes from the local part's first `+` on is taken
 * away, so every alias of one inbox has one key. A local part that starts with `+` stays whole.
 */
export function mailboxKeyOf(emailNorm: string): string {
  const { local, domain } = partsOf(emailNorm);
  const plus = local.indexOf('+');
  return plus > 0 ? `${local.slice(0, plus)}@${domain}` : emailNorm;
}
