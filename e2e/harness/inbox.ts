// The laptop's inbox (Mailpit, `npm run infra:up -- mail`): where the TEST env sends every email. A
// flow reads what a person would: an invite's code (D-545), a sign-up's code, or the email that says
// there is an account already (D-551).
import { expect } from '@playwright/test';

/** Where notify's inbox transport sends to (backend/notify/src/email/inbox.ts). */
const INBOX_URL = 'http://127.0.0.1:8025';

interface Found {
  messages: { ID: string }[];
}

const messagesTo = async (email: string): Promise<Found['messages']> => {
  const query = encodeURIComponent(`to:"${email}"`);
  const answer = await fetch(`${INBOX_URL}/api/v1/search?query=${query}`);
  return ((await answer.json()) as Found).messages;
};

/** Empties the inbox of an address, so that the next code read is one of this run. */
export async function clearInboxOf(email: string): Promise<void> {
  const ids = (await messagesTo(email)).map(({ ID }) => ID);
  if (ids.length === 0) return;
  await fetch(`${INBOX_URL}/api/v1/messages`, {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ IDs: ids }),
  });
}

/** The one email that the address has, once it is there. */
export async function emailTo(email: string): Promise<{ subject: string; text: string }> {
  await expect.poll(async () => (await messagesTo(email)).length).toBe(1);
  const [message] = await messagesTo(email);
  const answer = await fetch(`${INBOX_URL}/api/v1/message/${message?.ID ?? ''}`);
  const { Subject, Text } = (await answer.json()) as { Subject: string; Text: string };
  return { subject: Subject, text: Text.replaceAll('\r', '') };
}

/** How many emails the address has now. */
export const emailsTo = async (email: string): Promise<number> => (await messagesTo(email)).length;

/** The code in the one email that the address has, on a line of its own. */
async function codeIn(email: string, shape: RegExp): Promise<string> {
  const code = shape.exec((await emailTo(email)).text)?.[0];
  if (code === undefined) throw new Error('The email has no code.');
  return code;
}

/** An invite's code: 43 characters. */
export const inviteCodeOf = (email: string): Promise<string> =>
  codeIn(email, /^[A-Za-z0-9_-]{43}$/m);

/** The code that confirms an email: 6 digits. */
export const emailCodeOf = (email: string): Promise<string> => codeIn(email, /^\d{6}$/m);
