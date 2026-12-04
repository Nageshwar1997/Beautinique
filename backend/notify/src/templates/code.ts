import type { App } from '@beautinique/shared-contracts';

import type { CodePurpose } from '../purposes.ts';
import { html } from './html.ts';
import { APP_NAMES, appPhrase, defineTemplate, layout } from './template.ts';

export interface CodeParams {
  app: App;
  purpose: CodePurpose;
  code: string;
  /** How long the code works, in minutes. */
  validMinutes: number;
  /** When it was asked for. */
  requestedAt: Date;
  /** The browser that asked, as identity names it ("Chrome on Windows"). */
  browser: string;
}

const PURPOSE_WORDS: Readonly<Record<CodePurpose, { subject: string; line: string }>> = {
  signIn: { subject: 'Your sign-in code', line: 'Use this code to sign in' },
  signUp: {
    subject: 'Your code to confirm your email',
    line: 'Use this code to confirm your email',
  },
  passwordReset: {
    subject: 'Your password reset code',
    line: 'Use this code to set a new password',
  },
  stepUp: { subject: 'Your code to confirm this step', line: 'Use this code to confirm this step' },
  invite: { subject: 'Your invite code', line: 'Use this code to accept your invite' },
};

const WHEN = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** "2 Dec 2026, 10:15 pm IST". */
export function istTimeOf(at: Date): string {
  return `${WHEN.format(at)} IST`;
}

/**
 * The email of a code (SR-015, SR-012, D-419): the app's name, the code, how long it works, when
 * and from which browser it was asked for, and "do not share it". No link: the person opens the app.
 * The code is in the body only, never in the subject, which phones show on a locked screen.
 */
export const codeTemplate = defineTemplate<CodeParams>({
  name: 'code',
  version: 1,
  render({ app, purpose, code, validMinutes, requestedAt, browser }) {
    const words = PURPOSE_WORDS[purpose];
    const name = APP_NAMES[app];
    const minutes = `${String(validMinutes)} minute${validMinutes === 1 ? '' : 's'}`;
    const asked = `Asked for on ${istTimeOf(requestedAt)} from ${browser}.`;
    const subject = `${words.subject} for ${name}`;
    const text = [
      name,
      '',
      `${words.line} in ${appPhrase(app)}:`,
      '',
      code,
      '',
      `It works once, for ${minutes}.`,
      asked,
      '',
      `Do not share this code with anyone. ${name} never asks for it.`,
      'If you did not ask for it, you can leave this email; nothing changes.',
      '',
      `This email is from ${appPhrase(app)}. To go on, open the app.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;">
        ${words.line} in ${appPhrase(app)}:
      </p>
      <p
        style="margin:0 0 16px;font-size:28px;font-weight:bold;letter-spacing:0.2em;font-family:'Courier New',monospace;"
      >
        ${code}
      </p>
      <p style="margin:0 0 4px;font-size:14px;">It works once, for ${minutes}.</p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${asked}</p>
      <p style="margin:0 0 4px;font-size:14px;font-weight:bold;">
        Do not share this code with anyone. ${name} never asks for it.
      </p>
      <p style="margin:0;font-size:14px;">
        If you did not ask for it, you can leave this email; nothing changes.
      </p>`;
    return { subject, text, html: layout(app, body) };
  },
});
