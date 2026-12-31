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
  /** The browser that asked, as identity names it ("Chrome on Windows"); an invite has none. */
  browser?: string;
}

const PURPOSE_WORDS: Readonly<
  Record<CodePurpose, { subject: string; line: string; notYou?: string }>
> = {
  // The password was right before this code went (D-554 rule 7): someone else has it.
  signIn: {
    subject: 'Your sign-in code',
    line: 'Use this code to sign in',
    notYou:
      'If you did not ask for it, someone has your password. Choose “Forgot password?” in the app and set a new one.',
  },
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

const HOUR = 60;
/** "10 minutes", "1 minute", and whole hours of more than one as hours: "72 hours". */
function lastsFor(minutes: number): string {
  const hours = minutes / HOUR;
  if (hours > 1 && Number.isInteger(hours)) return `${String(hours)} hours`;
  return `${String(minutes)} minute${minutes === 1 ? '' : 's'}`;
}

/**
 * The email of a code (SR-015, SR-012, D-419): the app's name, the code, how long it works, when
 * and from which browser it was asked for, and "do not share it". No link: the person opens the app.
 * The code is in the body only, never in the subject, which phones show on a locked screen. An
 * invite's code is long, so it is small and wraps on a phone; it says where it is typed (D-545).
 */
export const codeTemplate = defineTemplate<CodeParams>({
  name: 'code',
  version: 1,
  render({ app, purpose, code, validMinutes, requestedAt, browser }) {
    const words = PURPOSE_WORDS[purpose];
    const name = APP_NAMES[app];
    const lasts = lastsFor(validMinutes);
    const invite = purpose === 'invite';
    const asked = invite
      ? `You were invited on ${istTimeOf(requestedAt)}.`
      : `Asked for on ${istTimeOf(requestedAt)} from ${browser ?? 'a browser'}.`;
    const next = invite
      ? `To accept, open ${appPhrase(app)}, choose “Set up your account” and paste the code.`
      : `This email is from ${appPhrase(app)}. To go on, open the app.`;
    const notYou = invite
      ? 'If you did not expect an invite, you can leave this email; nothing changes.'
      : (words.notYou ?? 'If you did not ask for it, you can leave this email; nothing changes.');
    const look = invite
      ? 'font-size:15px;word-break:break-all;'
      : 'font-size:28px;letter-spacing:0.2em;';
    const subject = `${words.subject} for ${name}`;
    const text = [
      name,
      '',
      `${words.line} in ${appPhrase(app)}:`,
      '',
      code,
      '',
      `It works once, for ${lasts}.`,
      asked,
      '',
      `Do not share this code with anyone. ${name} never asks for it.`,
      notYou,
      '',
      next,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;">
        ${words.line} in ${appPhrase(app)}:
      </p>
      <p style="margin:0 0 16px;font-weight:bold;font-family:'Courier New',monospace;${look}">
        ${code}
      </p>
      <p style="margin:0 0 4px;font-size:14px;">It works once, for ${lasts}.</p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${asked}</p>
      <p style="margin:0 0 4px;font-size:14px;font-weight:bold;">
        Do not share this code with anyone. ${name} never asks for it.
      </p>
      <p style="margin:0;font-size:14px;">${notYou}</p>
      ${invite ? html`<p style="margin:16px 0 0;font-size:14px;">${next}</p>` : html``}`;
    return { subject, text, html: layout(app, body) };
  },
});
