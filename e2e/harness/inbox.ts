// The laptop's inbox (Mailpit, `npm run infra:up -- mail`): where the TEST env sends every email. A
// flow reads the one code that a person would copy from it (an invite's, D-545).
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

/** The code in the one email that the address has: 43 characters, on a line of its own. */
export async function inviteCodeOf(email: string): Promise<string> {
  await expect.poll(async () => (await messagesTo(email)).length).toBe(1);
  const [message] = await messagesTo(email);
  const answer = await fetch(`${INBOX_URL}/api/v1/message/${message?.ID ?? ''}`);
  const { Text } = (await answer.json()) as { Text: string };
  const code = /^[A-Za-z0-9_-]{43}$/m.exec(Text.replaceAll('\r', ''))?.[0];
  if (code === undefined) throw new Error('The email has no invite code.');
  return code;
}
