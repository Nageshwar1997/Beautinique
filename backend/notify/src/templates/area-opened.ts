import { strictObject, string } from 'zod';

import { html } from './html.ts';
import { appPhrase, APP_NAMES, defineTemplate, layout } from './template.ts';

export interface AreaOpenedParams {
  pincode: string;
}

/** The values of the news that a waited pincode is served: the pincode its person gave, no more. */
export const areaOpenedParamsSchema = strictObject({
  pincode: string().regex(/^[1-9]\d{5}$/),
});

/** Why it came, and that it is the only one: in the inbox and in the email alike (D-541 rule 3). */
export const AREA_OPENED_WHY =
  'You asked us to tell you when we do. This is the only message about it.';

/**
 * A waited pincode is served now, by email (D-046, D-141, D-541 rule 3): only for whoever has no
 * push. No link and no address: the person opens the app (D-419).
 */
export const areaOpenedEmailTemplate = defineTemplate<AreaOpenedParams>({
  name: 'areaOpened',
  version: 1,
  render({ pincode }) {
    const app = 'customer';
    const news = `We now deliver to ${pincode}`;
    const text = [
      APP_NAMES[app],
      '',
      `${news}.`,
      AREA_OPENED_WHY,
      '',
      `Open ${appPhrase(app)} to shop.`,
      '',
      `This email is from ${appPhrase(app)}. To go on, open the app.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">${news}.</p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${AREA_OPENED_WHY}</p>
      <p style="margin:0;font-size:14px;">Open ${appPhrase(app)} to shop.</p>`;
    return { subject: news, text, html: layout(app, body) };
  },
});
