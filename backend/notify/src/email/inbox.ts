import { object, string } from 'zod';

import {
  EmailNotSent,
  postJson,
  type EmailTransport,
  type Fetch,
  type OutgoingEmail,
} from './transport.ts';

/**
 * The laptop's and the CI's local inbox (docs/OPERATIONS.md §1 rule 8, D-482): Mailpit, from
 * `npm run infra:up -- mail`, on 127.0.0.1 only. Its web page shows every email that was sent.
 */
export const INBOX_URL = 'http://127.0.0.1:8025';

/** The name of this fake in the module's `fakes`: a production boot with it stops (SR-102). */
export const INBOX_FAKE = 'email:inbox';

const answer = object({ ID: string().min(1) });

export interface InboxOptions {
  sender: string;
  baseUrl?: string;
  fetch?: Fetch;
}

/** Sends to Mailpit's HTTP send API, as Brevo's API would send it out. */
export function inboxTransport({
  sender,
  baseUrl = INBOX_URL,
  fetch = globalThis.fetch,
}: InboxOptions): EmailTransport {
  return Object.freeze({
    name: 'inbox' as const,
    async send(email: OutgoingEmail) {
      const body = {
        From: { Email: sender, Name: email.fromName },
        To: [{ Email: email.to }],
        Subject: email.subject,
        Text: email.text,
        HTML: email.html,
        Tags: [...email.tags],
      };
      const parsed = answer.safeParse(
        await postJson(fetch, `${baseUrl}/api/v1/send`, {}, body, 'The local inbox'),
      );
      if (!parsed.success) {
        throw new EmailNotSent(
          'unavailable',
          undefined,
          'The local inbox gave no message id.',
          true,
        );
      }
      return { messageId: parsed.data.ID };
    },
  });
}
