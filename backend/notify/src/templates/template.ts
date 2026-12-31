import type { App } from '@beautinique/shared-contracts';

import { html, type SafeHtml } from './html.ts';

/** What an email says: its subject, its plain text and its HTML (no image, no link). */
export interface EmailContent {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** A template of the code (D-482): its name and version go in the email's record, like `code@1`. */
export interface EmailTemplate<P> {
  readonly name: string;
  readonly version: number;
  /** `<name>@<version>`. */
  readonly id: string;
  render(params: P): EmailContent;
}

/**
 * Each app's name, as every email says it (SR-012): one email address may have an account in
 * several app families (D-304), so the email says which app it is for.
 */
export const APP_NAMES: Readonly<Record<App, string>> = Object.freeze({
  customer: 'Beautinique',
  seller: 'Beautinique Seller',
  admin: 'Beautinique Admin',
  'super-admin': 'Beautinique Super Admin',
  master: 'Beautinique Master',
  'support-desk': 'Beautinique Support Desk',
  finance: 'Beautinique Finance',
  'logistics-ops': 'Beautinique Logistics Ops',
  delivery: 'Beautinique Delivery',
  'growth-studio': 'Beautinique Growth Studio',
  creator: 'Beautinique Creator',
});

/** "the Beautinique Seller app". */
export function appPhrase(app: App): string {
  return `the ${APP_NAMES[app]} app`;
}

const LINE_BREAK = /[\r\n]/;
// No email has a link (D-419, SR-012): no scheme, no `www.`, no anchor.
const LINK = /:\/\/|www\.|<a[\s>]|href\s*=/i;

/**
 * Every email's frame: the app's name on top, and a closing line that says to open the app, but for
 * the email of an account that has none to open any more.
 */
export function layout(app: App, body: SafeHtml, { opens = true } = {}): string {
  const name = APP_NAMES[app];
  const ending = `This email is from ${appPhrase(app)}.${opens ? ' To go on, open the app.' : ''}`;
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>${name}</title>
      </head>
      <body
        style="margin:0;padding:24px;background:#f6f3f1;font-family:Arial,Helvetica,sans-serif;color:#2b2523;"
      >
        <div
          style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;"
        >
          <p style="margin:0 0 16px;font-size:14px;font-weight:bold;letter-spacing:0.04em;">
            ${name}
          </p>
          ${body}
          <p style="margin:24px 0 0;font-size:12px;color:#6b605c;">${ending}</p>
        </div>
      </body>
    </html>`.text;
}

/**
 * A template, with the checks that every email passes when it is made: no line break in the
 * subject (SR-073: a header cannot be joined), and no link anywhere (D-419).
 */
export function defineTemplate<P>(template: {
  name: string;
  version: number;
  render: (params: P) => EmailContent;
}): EmailTemplate<P> {
  const id = `${template.name}@${String(template.version)}`;
  return Object.freeze({
    name: template.name,
    version: template.version,
    id,
    render(params: P): EmailContent {
      const content = template.render(params);
      if (LINE_BREAK.test(content.subject)) {
        throw new Error(`The subject of ${id} has a line break (SR-073).`);
      }
      if (LINK.test(content.subject) || LINK.test(content.text) || LINK.test(content.html)) {
        throw new Error(`The email ${id} has a link; no email has one (D-419).`);
      }
      return content;
    },
  });
}
