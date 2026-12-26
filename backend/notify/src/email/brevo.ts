import { object, string } from 'zod';

import {
  EmailNotSent,
  postJson,
  type EmailTransport,
  type Fetch,
  type OutgoingEmail,
} from './transport.ts';

/** Brevo's transactional email API (D-287): the one host this transport calls (SR-072). */
export const BREVO_SEND_URL = 'https://api.brevo.com/v3/smtp/email';

const answer = object({ messageId: string().min(1) });

export interface BrevoOptions {
  apiKey: string;
  /** The sender address that Brevo has verified (D-419: no domain of our own). */
  sender: string;
  fetch?: Fetch;
}

/** Sends through Brevo's HTTPS API. The key goes in a header and in no log or error. */
export function brevoTransport({
  apiKey,
  sender,
  fetch = globalThis.fetch,
}: BrevoOptions): EmailTransport {
  return Object.freeze({
    name: 'brevo' as const,
    async send(email: OutgoingEmail) {
      const body = {
        sender: { name: email.fromName, email: sender },
        to: [{ email: email.to }],
        subject: email.subject,
        textContent: email.text,
        htmlContent: email.html,
        tags: [...email.tags],
      };
      const parsed = answer.safeParse(
        await postJson(fetch, BREVO_SEND_URL, { 'api-key': apiKey }, body, 'Brevo'),
      );
      if (!parsed.success) {
        throw new EmailNotSent('unavailable', undefined, 'Brevo gave no message id.', true);
      }
      return { messageId: parsed.data.messageId };
    },
  });
}
