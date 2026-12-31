import {
  isStoreRole,
  SELLER_FORM_SECTIONS,
  STORE_ROLE_NAMES,
  STORE_ROLES,
  type SellerFormSection,
} from '@beautinique/shared-contracts';
import { enum as enumOf, iso, strictObject, string } from 'zod';

import { html } from './html.ts';
import { appPhrase, APP_NAMES, defineTemplate, layout } from './template.ts';

// The news of a seller's own application and store (D-553 rules 8 and 10), and of the roles they gave
// in it (D-554 rule 8). In the app and in the email alike: the answer, and which parts to put right.
// What the reviewer wrote is in the app alone, and nobody is named.

const APP = 'seller';

/** The day of the answer in India: an email waits for the morning, and more may have happened since. */
const answeredOn = { day: iso.date() };

const SECTIONS: ReadonlySet<string> = new Set(SELLER_FORM_SECTIONS);
/** The parts of an application that are to put right, one after the other: "brand,gst". */
const sectionsParam = string().refine(
  (value) => value.split(',').every((section) => SECTIONS.has(section)),
  'sections are parts of an application.',
);
const stateParam = string().min(1).max(80);

export const sellerApprovedParamsSchema = strictObject({
  ...answeredOn,
  by: enumOf(['answer', 'appeal']),
});
export const sellerSentBackParamsSchema = strictObject({ ...answeredOn, sections: sectionsParam });
export const sellerAppealKeptParamsSchema = strictObject(answeredOn);
export const storeStateAnsweredParamsSchema = strictObject({
  ...answeredOn,
  state: stateParam,
  answer: enumOf(['approved', 'sentBack']),
});
export const storeStateOpenedParamsSchema = strictObject({ state: stateParam });
/** Which role and its last day; whose it is, the Staff page says. */
export const storeRoleEndingParamsSchema = strictObject({
  role: enumOf(STORE_ROLES),
  lastDay: iso.date(),
});

type Values = Readonly<Record<string, string | number>>;
const valueOf = (params: Values, name: string): string => String(params[name] ?? '');

/** The parts of an application by the names of their pages in the Seller app. */
const SECTION_NAMES: Readonly<Record<SellerFormSection, string>> = {
  business: 'Business',
  brand: 'Brand',
  gst: 'GST',
  contacts: 'Contacts for customers',
};

/** "Brand", "Brand and GST", "Business, Brand and GST". */
const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });
const sectionsOf = (params: Values): string => {
  const named = new Set(valueOf(params, 'sections').split(','));
  return listed.format(
    SELLER_FORM_SECTIONS.filter((section) => named.has(section)).map(
      (section) => SECTION_NAMES[section],
    ),
  );
};

/** What a piece of news says: its title, and what the person does next. */
export interface SellerNews {
  readonly title: string;
  readonly body: string;
}

export const sellerApprovedNews = (params: Values): SellerNews =>
  valueOf(params, 'by') === 'appeal'
    ? {
        title: 'Your appeal was accepted, and your application is approved',
        body: 'Your business and your brand are on Beautinique now. Home shows your store.',
      }
    : {
        title: 'Your application is approved',
        body: 'Your business and your brand are on Beautinique now. Home shows your store.',
      };

export const sellerSentBackNews = (params: Values): SellerNews => ({
  title: 'Your application needs a change',
  body: `To put right: ${sectionsOf(params)}. The app says what is wrong with each. Then send it again.`,
});

export const sellerAppealKeptNews = (): SellerNews => ({
  title: 'Your appeal was read, and the answer stays',
  body: 'Home says why. Put the application right, then send it again.',
});

export const storeStateAnsweredNews = (params: Values): SellerNews => {
  const state = valueOf(params, 'state');
  return valueOf(params, 'answer') === 'approved'
    ? { title: `${state} is on your store`, body: `Your GSTIN of ${state} is approved.` }
    : {
        title: `Your GSTIN of ${state} needs a change`,
        body: 'Home says what is wrong. Put it right, then send it again.',
      };
};

export const storeStateOpenedNews = (params: Values): SellerNews => {
  const state = valueOf(params, 'state');
  return {
    title: `You can sell from ${state} now`,
    body: `A warehouse opened there. To add ${state} to your store, send your GSTIN of it from Home. There is no last day for it.`,
  };
};

const dayFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' });

export const storeRoleEndingNews = (params: Values): SellerNews => {
  const role = valueOf(params, 'role');
  const name = isStoreRole(role) ? STORE_ROLE_NAMES[role] : role;
  return {
    title: `A role of your store ends soon: ${name}`,
    body: `Its last day is ${dayFormat.format(new Date(valueOf(params, 'lastDay')))}. Staff shows whose it is. To keep it, choose a later last day there.`,
  };
};

/** The email of a piece of news: its words, the day of the answer, and no link (D-419). */
const emailOf = (name: string, news: (params: Values) => SellerNews) =>
  defineTemplate<Values>({
    name,
    version: 1,
    render(params) {
      const { title, body } = news(params);
      const day = `This is the answer of ${dayFormat.format(new Date(valueOf(params, 'day')))}.`;
      const open = `Open ${appPhrase(APP)} to see all of it.`;
      const text = [
        APP_NAMES[APP],
        '',
        `${title}.`,
        body,
        '',
        day,
        open,
        '',
        `This email is from ${appPhrase(APP)}. To go on, open the app.`,
      ].join('\n');
      const content = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">${title}.</p>
        <p style="margin:0 0 16px;font-size:14px;">${body}</p>
        <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${day}</p>
        <p style="margin:0;font-size:14px;">${open}</p>`;
      return { subject: title, text, html: layout(APP, content) };
    },
  });

export const sellerApprovedEmailTemplate = emailOf('sellerApproved', sellerApprovedNews);
export const sellerSentBackEmailTemplate = emailOf('sellerSentBack', sellerSentBackNews);
export const sellerAppealKeptEmailTemplate = emailOf('sellerAppealKept', sellerAppealKeptNews);
export const storeStateAnsweredEmailTemplate = emailOf(
  'storeStateAnswered',
  storeStateAnsweredNews,
);
