import { APPS, CLOSED_WHYS, type App, type ClosedWhy } from '@beautinique/shared-contracts';
import { enum as enumOf, iso, strictObject } from 'zod';

import { istTimeOf } from './code.ts';
import { html } from './html.ts';
import { appPhrase, APP_NAMES, defineTemplate, layout } from './template.ts';

export interface AccountClosedParams {
  app: App;
  why: ClosedWhy;
  /** When it was closed, as an ISO time. */
  at: string;
}

export const accountClosedParamsSchema = strictObject({
  app: enumOf(APPS),
  why: enumOf(CLOSED_WHYS),
  at: iso.datetime(),
});

// Why it was closed, and what its person can do now.
const WORDS: Readonly<Record<ClosedWhy, { line: string; act: string }>> = {
  asked: {
    line: 'Your account was closed, as we were asked to do.',
    act: 'If you did not ask for this, tell Beautinique at once.',
  },
  storeClosed: {
    line: 'The store you worked for was closed, so your account in it was closed too.',
    act: 'If another store invites you, you can make a new account with this email.',
  },
  roleEnded: {
    line: 'Your role in a store ended 30 days ago and was not given again, so your account was closed.',
    act: 'If a store invites you again, you can make a new account with this email.',
  },
};

const KEPT =
  'You can no longer sign in, and what the app had about you is deleted. The law asks us to keep some records for a time: they are locked, and no screen shows them.';

/**
 * The one email of a closed account (D-554 rule 13): why, what became of its data and what to do. The
 * account is gone, so it does not say to open the app.
 */
export const accountClosedEmailTemplate = defineTemplate<AccountClosedParams>({
  name: 'accountClosed',
  version: 1,
  render({ app, why, at }) {
    const { line, act } = WORDS[why];
    const where = `In ${APP_NAMES[app]}, on ${istTimeOf(new Date(at))}.`;
    const text = [
      APP_NAMES[app],
      '',
      line,
      where,
      '',
      KEPT,
      '',
      act,
      '',
      `This email is from ${appPhrase(app)}.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">${line}</p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${where}</p>
      <p style="margin:0 0 16px;font-size:14px;">${KEPT}</p>
      <p style="margin:0;font-size:14px;">${act}</p>`;
    return {
      subject: `Your ${APP_NAMES[app]} account is closed`,
      text,
      html: layout(app, body, { opens: false }),
    };
  },
});
