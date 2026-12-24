import { APPS, type App } from '@beautinique/shared-contracts';
import { enum as enumOf, iso, string, strictObject } from 'zod';

import { BROWSER, SECURITY_KINDS, type SecurityKind } from '../security-kinds.ts';
import { istTimeOf } from './code.ts';
import { html } from './html.ts';
import { appPhrase, APP_NAMES, defineTemplate, layout } from './template.ts';

export interface SecurityEmailParams {
  kind: SecurityKind;
  app: App;
  /** When it happened, as an ISO time. */
  at: string;
  /** The browser the session was on. */
  browser: string;
}

// What to do when the person did not do it: reset the password, or ask the owner.
const RESET = 'If this was not you, reset your password, then sign in again.';
const ASK = 'If this was not you, tell the owner of the store at once.';

const KIND_WORDS: Readonly<Record<SecurityKind, { subject: string; line: string; act: string }>> = {
  sessionReused: {
    subject: 'We signed you out to keep your account safe',
    line: 'A sign-in of your account was used twice, so it may have been copied. We ended that session.',
    act: RESET,
  },
  authenticatorAdded: {
    subject: 'An authenticator app was set up for your account',
    line: 'Your account now signs in with a password and a code from an authenticator app.',
    act: ASK,
  },
  authenticatorReset: {
    subject: 'The authenticator of your account was reset',
    line: 'The owner took away the authenticator app of your account and ended its sessions.',
    act: 'Set up a new one with the setup code the owner gives you. If you did not ask for this, tell the owner at once.',
  },
  recoveryCodesRenewed: {
    subject: 'Your account has new recovery codes',
    line: 'New recovery codes were made for your account. The old ones no longer work, and every other session of it was ended.',
    act: ASK,
  },
  recoveryCodeUsed: {
    subject: 'A recovery code of your account was used',
    line: 'One of your recovery codes was used in place of the authenticator app. It no longer works.',
    act: ASK,
  },
  passwordReset: {
    subject: 'The password of your account was changed',
    line: 'The password of your account was reset. Every session of it was ended.',
    act: ASK,
  },
};

/**
 * A security email to the account (SR-028, D-489 rule 6): what happened, in which app, when and on
 * which browser, and what to do. No link, no IP and no code: the person opens the app (D-419).
 */
export const securityEmailTemplate = defineTemplate<SecurityEmailParams>({
  name: 'security',
  version: 1,
  render({ kind, app, at, browser }) {
    const words = KIND_WORDS[kind];
    const where = `In ${appPhrase(app)}, on ${browser}, on ${istTimeOf(new Date(at))}.`;
    const act = words.act;
    const text = [
      APP_NAMES[app],
      '',
      words.line,
      where,
      '',
      act,
      '',
      `This email is from ${appPhrase(app)}. To go on, open the app.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">${words.line}</p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${where}</p>
      <p style="margin:0;font-size:14px;">${act}</p>`;
    return { subject: words.subject, text, html: layout(app, body) };
  },
});

/** The values of a security email, checked when it is queued and when it is sent. */
export const securityParamsSchema = strictObject({
  kind: enumOf(SECURITY_KINDS),
  app: enumOf(APPS),
  at: iso.datetime(),
  browser: string().max(40).regex(BROWSER),
});
