import type { ZodType } from 'zod';

import { ALERT_KINDS, type AlertKind } from '../alerts/kinds.ts';
import { AREA_OPENED_WHY, areaOpenedParamsSchema } from '../templates/area-opened.ts';
import {
  sellerAppealKeptNews,
  sellerAppealKeptParamsSchema,
  sellerApprovedNews,
  sellerApprovedParamsSchema,
  sellerSentBackNews,
  sellerSentBackParamsSchema,
  storeRoleEndingNews,
  storeRoleEndingParamsSchema,
  storeStateAnsweredNews,
  storeStateAnsweredParamsSchema,
  storeStateOpenedNews,
  storeStateOpenedParamsSchema,
} from '../templates/seller.ts';
import { shortLine, STAFF_SHORT_NEXT, staffShortItemSchema } from '../templates/staff-short.ts';
import type { AlertState } from './records.ts';

/** What an inbox item says, as text only (SR-099): the app shows it, never as HTML. */
export interface InboxText {
  readonly title: string;
  readonly body: string;
}

/**
 * A template of the inbox (D-482 rule 8): the item keeps only its id and small values, and the
 * words are made here as it is read, so a fix of the words reaches the items already there.
 */
export interface InboxTemplate {
  /** `<name>@<version>`. */
  readonly id: string;
  /** The shape of an account item's values (no personal data); an alert's are the facade's. */
  readonly params?: ZodType<Readonly<Record<string, string | number>>>;
  render(item: {
    params: Readonly<Record<string, string | number>>;
    alert?: AlertState;
  }): InboxText;
}

const LINE_BREAK = /[\r\n]/g;
const oneLine = (value: string | number): string => String(value).replace(LINE_BREAK, ' ');

/**
 * The title of a stored alert. After a rollback the box may have a kind of the later release that is
 * not on this one's list (docs/OPERATIONS.md §3 rule 7): it says so, and its box opens.
 */
const titleOf = (kind: string): string =>
  (ALERT_KINDS as Readonly<Record<string, AlertKind | undefined>>)[kind]?.title ??
  `An alert of another version of the server: ${kind}`;

/**
 * An alert in the owner's box: the kind's fixed title, the service, and the ids the service gave
 * (an event id, a job's name). The severity, the count and "put right" are the item's own fields.
 */
export const alertInboxTemplate: InboxTemplate = Object.freeze({
  id: 'alert@1',
  render({
    params,
    alert,
  }: {
    params: Readonly<Record<string, string | number>>;
    alert?: AlertState;
  }) {
    if (alert === undefined) throw new Error('The template alert@1 is for an alert.');
    const details = Object.entries(params)
      .map(([name, value]) => `${name}: ${oneLine(value)}`)
      .join('; ');
    return {
      title: titleOf(alert.kind),
      body: details === '' ? `From ${alert.service}.` : `From ${alert.service}. ${details}.`,
    };
  },
});

/** A waited pincode is served now (D-541 rule 3): why it came, and that it is the only one. */
export const areaOpenedInboxTemplate: InboxTemplate = Object.freeze({
  id: 'areaOpened@1',
  params: areaOpenedParamsSchema,
  render: ({ params }: { params: Readonly<Record<string, string | number>> }) => ({
    title: `We now deliver to ${String(params['pincode'])}`,
    body: AREA_OPENED_WHY,
  }),
});

/** A hub or a main warehouse is short of staff (D-549): which, what it lacks, and what may be done. */
export const staffShortInboxTemplate: InboxTemplate = Object.freeze({
  id: 'staffShort@1',
  params: staffShortItemSchema,
  render: ({ params }: { params: Readonly<Record<string, string | number>> }) => ({
    title: `${oneLine(params['name'] ?? '')} is short of staff`,
    body: `${shortLine(params)}. ${STAFF_SHORT_NEXT[params['site'] === 'hub' ? 'hub' : 'warehouse']}`,
  }),
});

const newsOf = (
  id: string,
  params: NonNullable<InboxTemplate['params']>,
  news: (params: Readonly<Record<string, string | number>>) => InboxText,
): InboxTemplate =>
  Object.freeze({
    id,
    params,
    render: (item: { params: Readonly<Record<string, string | number>> }) => news(item.params),
  });

/**
 * A seller's own news: the four answers, a state that can be added (D-553 rules 8 and 10), and a role
 * they gave that ends soon (D-554 rule 8).
 */
export const sellerInboxTemplates: readonly InboxTemplate[] = Object.freeze([
  newsOf('sellerApproved@1', sellerApprovedParamsSchema, sellerApprovedNews),
  newsOf('sellerSentBack@1', sellerSentBackParamsSchema, sellerSentBackNews),
  newsOf('sellerAppealKept@1', sellerAppealKeptParamsSchema, sellerAppealKeptNews),
  newsOf('storeStateAnswered@1', storeStateAnsweredParamsSchema, storeStateAnsweredNews),
  newsOf('storeStateOpened@1', storeStateOpenedParamsSchema, storeStateOpenedNews),
  newsOf('storeRoleEnding@1', storeRoleEndingParamsSchema, storeRoleEndingNews),
]);

/**
 * The inbox's templates: the alerts', the areas', the staff's and the sellers'; the orders' with
 * their subtask.
 */
export const INBOX_TEMPLATES: ReadonlyMap<string, InboxTemplate> = new Map([
  [alertInboxTemplate.id, alertInboxTemplate],
  [areaOpenedInboxTemplate.id, areaOpenedInboxTemplate],
  [staffShortInboxTemplate.id, staffShortInboxTemplate],
  ...sellerInboxTemplates.map((template) => [template.id, template] as const),
]);
