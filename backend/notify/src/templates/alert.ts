import { enum as enumOf, iso, literal, strictObject } from 'zod';

import { ALERT_KIND_NAMES, ALERT_KINDS, type AlertKindName } from '../alerts/kinds.ts';
import type { QueuedTemplate } from '../email/queued.ts';
import { accountClosedEmailTemplate, accountClosedParamsSchema } from './account-closed.ts';
import { areaOpenedEmailTemplate, areaOpenedParamsSchema } from './area-opened.ts';
import { istTimeOf } from './code.ts';
import { html } from './html.ts';
import { securityEmailTemplate, securityParamsSchema } from './security.ts';
import {
  sellerAppealKeptEmailTemplate,
  sellerAppealKeptParamsSchema,
  sellerApprovedEmailTemplate,
  sellerApprovedParamsSchema,
  sellerSentBackEmailTemplate,
  sellerSentBackParamsSchema,
  storeStateAnsweredEmailTemplate,
  storeStateAnsweredParamsSchema,
} from './seller.ts';
import { staffShortEmailTemplate, staffShortParamsSchema } from './staff-short.ts';
import { APP_NAMES, defineTemplate, layout } from './template.ts';

export interface AlertEmailParams {
  kind: AlertKindName;
  severity: 1;
  /** When it was raised, as an ISO time. */
  raisedAt: string;
}

/**
 * The owner's grave alert by email (SR-078, D-483): the severity, the kind's fixed title, when, and
 * "open the Master app". No detail, IP, account or amount: the email sits in a mailbox outside.
 */
export const alertEmailTemplate = defineTemplate<AlertEmailParams>({
  name: 'alert',
  version: 1,
  render({ kind, severity, raisedAt }) {
    const name = APP_NAMES.master;
    const title = ALERT_KINDS[kind].title;
    const when = `Raised on ${istTimeOf(new Date(raisedAt))}.`;
    const subject = `Severity ${String(severity)} alert in ${name}`;
    const text = [
      name,
      '',
      `A severity ${String(severity)} alert: ${title}.`,
      when,
      '',
      `Open the ${name} app to see it and act on it.`,
      '',
      `This email is from the ${name} app. To go on, open the app.`,
    ].join('\n');
    const body = html`<p style="margin:0 0 12px;font-size:16px;font-weight:bold;">
        A severity ${severity} alert: ${title}.
      </p>
      <p style="margin:0 0 16px;font-size:14px;color:#6b605c;">${when}</p>
      <p style="margin:0;font-size:14px;">Open the ${name} app to see it and act on it.</p>`;
    return { subject, text, html: layout('master', body) };
  },
});

/**
 * The queued emails' templates (D-482): the grave alert, the account's security email (D-489), a
 * waited area that is open (D-541) and places short of staff (D-549); the orders' with their subtask.
 * Each has its age limit: a grave alert 3 days, a security email 7, an open area 14, a place short of
 * staff 7, and a closed account 6: identity gives its address for 7 (D-554 rule 12).
 */
export const QUEUED_TEMPLATES: ReadonlyMap<string, QueuedTemplate> = new Map<
  string,
  QueuedTemplate
>([
  [
    alertEmailTemplate.id,
    {
      template: alertEmailTemplate,
      params: strictObject({
        kind: enumOf(ALERT_KIND_NAMES),
        severity: literal(1),
        raisedAt: iso.datetime(),
      }),
      maxAgeDays: 3,
    },
  ],
  [
    securityEmailTemplate.id,
    { template: securityEmailTemplate, params: securityParamsSchema, maxAgeDays: 7 },
  ],
  [
    accountClosedEmailTemplate.id,
    { template: accountClosedEmailTemplate, params: accountClosedParamsSchema, maxAgeDays: 6 },
  ],
  [
    areaOpenedEmailTemplate.id,
    { template: areaOpenedEmailTemplate, params: areaOpenedParamsSchema, maxAgeDays: 14 },
  ],
  [
    staffShortEmailTemplate.id,
    { template: staffShortEmailTemplate, params: staffShortParamsSchema, maxAgeDays: 7 },
  ],
  [
    sellerApprovedEmailTemplate.id,
    { template: sellerApprovedEmailTemplate, params: sellerApprovedParamsSchema, maxAgeDays: 14 },
  ],
  [
    sellerSentBackEmailTemplate.id,
    { template: sellerSentBackEmailTemplate, params: sellerSentBackParamsSchema, maxAgeDays: 14 },
  ],
  [
    sellerAppealKeptEmailTemplate.id,
    {
      template: sellerAppealKeptEmailTemplate,
      params: sellerAppealKeptParamsSchema,
      maxAgeDays: 14,
    },
  ],
  [
    storeStateAnsweredEmailTemplate.id,
    {
      template: storeStateAnsweredEmailTemplate,
      params: storeStateAnsweredParamsSchema,
      maxAgeDays: 14,
    },
  ],
]);
