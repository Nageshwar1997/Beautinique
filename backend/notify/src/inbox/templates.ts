import type { ZodType } from 'zod';

import { ALERT_KINDS } from '../alerts/kinds.ts';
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
      title: ALERT_KINDS[alert.kind].title,
      body: details === '' ? `From ${alert.service}.` : `From ${alert.service}. ${details}.`,
    };
  },
});

/** The inbox's templates: the alerts' now, the orders' and the areas' with their subtasks. */
export const INBOX_TEMPLATES: ReadonlyMap<string, InboxTemplate> = new Map([
  [alertInboxTemplate.id, alertInboxTemplate],
]);
