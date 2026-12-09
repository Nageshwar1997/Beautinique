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

const KIND_WORDS: Readonly<Record<SecurityKind, { subject: string; line: string }>> = {
  sessionReused: {
    subject: 'We signed you out to keep your account safe',
    line: 'A sign-in of your account was used twice, so it may have been copied. We ended that session.',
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
    const act = 'If this was not you, reset your password, then sign in again.';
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
