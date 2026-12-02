import { describe, expect, test } from 'vitest';

import { BREVO_SEND_URL, brevoTransport } from '../src/email/brevo.ts';
import { INBOX_URL, inboxTransport } from '../src/email/inbox.ts';
import { EmailNotSent, reasonOf, type OutgoingEmail } from '../src/email/transport.ts';

const email: OutgoingEmail = {
  to: 'asha.verma@example.com',
  fromName: 'Beautinique Seller',
  subject: 'Your sign-in code for Beautinique Seller',
  text: 'Text',
  html: '<p>HTML</p>',
  tags: ['code@1'],
};

const KEY = 'xkeysib-fakefakefakefake';

/** A fetch that keeps its calls and answers with the given status and body. */
function fetchAnswering(status: number, body: unknown = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: typeof globalThis.fetch = (url, init) => {
    calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
    return Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );
  };
  return { calls, fetch };
}

/** The JSON a call sent. */
const sentJson = (init: RequestInit | undefined): unknown =>
  typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;

const failureOf = async (send: Promise<unknown>): Promise<EmailNotSent> => {
  try {
    await send;
  } catch (error) {
    if (error instanceof EmailNotSent) return error;
    throw error;
  }
  throw new Error('It was sent.');
};

describe('the Brevo transport (D-287, SR-072)', () => {
  test('it posts to the one Brevo URL with the key in a header, follows no redirect, and gives the message id', async () => {
    const { calls, fetch } = fetchAnswering(201, { messageId: '<abc@smtp-relay.mailin.fr>' });
    const sent = await brevoTransport({ apiKey: KEY, sender: 'sender@example.com', fetch }).send(
      email,
    );

    expect(sent).toEqual({ messageId: '<abc@smtp-relay.mailin.fr>' });
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(BREVO_SEND_URL);
    expect(call?.init.redirect).toBe('error');
    expect(call?.init.method).toBe('POST');
    expect((call?.init.headers as Record<string, string>)['api-key']).toBe(KEY);
    expect(sentJson(call?.init)).toEqual({
      sender: { name: 'Beautinique Seller', email: 'sender@example.com' },
      to: [{ email: 'asha.verma@example.com' }],
      subject: email.subject,
      textContent: 'Text',
      htmlContent: '<p>HTML</p>',
      tags: ['code@1'],
    });
  });

  test.each([
    { status: 429, reason: 'rateLimited', retryable: true, refused: true },
    { status: 402, reason: 'noCredit', retryable: false, refused: true },
    { status: 400, reason: 'refused', retryable: false, refused: true },
    { status: 401, reason: 'refused', retryable: false, refused: true },
    { status: 500, reason: 'unavailable', retryable: true, refused: false },
    { status: 503, reason: 'unavailable', retryable: true, refused: false },
  ])(
    '$status: $reason, and the error holds no key or address',
    async ({ status, reason, retryable, refused }) => {
      const { fetch } = fetchAnswering(status, { message: `bad ${email.to} ${KEY}` });
      const error = await failureOf(
        brevoTransport({ apiKey: KEY, sender: 'sender@example.com', fetch }).send(email),
      );
      expect({
        reason: error.reason,
        retryable: error.retryable,
        refused: error.refused,
        status: error.status,
      }).toEqual({
        reason,
        retryable,
        refused,
        status,
      });
      expect(error.message).not.toContain(KEY);
      expect(error.message).not.toContain(email.to);
    },
  );

  test('no connection, an answer that is not JSON, or no message id: unavailable, and its place stays taken', async () => {
    const down = (() => Promise.reject(new TypeError('fetch failed'))) as typeof globalThis.fetch;
    const noJson = fetchAnswering(201, 'not json').fetch;
    const noId = fetchAnswering(201, { id: 1 }).fetch;
    for (const fetch of [down, noJson, noId]) {
      const error = await failureOf(
        brevoTransport({ apiKey: KEY, sender: 'sender@example.com', fetch }).send(email),
      );
      expect(error.reason).toBe('unavailable');
      expect(error.refused).toBe(false);
    }
    expect(reasonOf(418)).toBe('refused');
  });
});

describe('the local inbox transport (OPERATIONS §1 rule 8)', () => {
  test("it posts to Mailpit's send API on 127.0.0.1 and gives Mailpit's id", async () => {
    const { calls, fetch } = fetchAnswering(200, { ID: 'mailpit-id-1' });
    const sent = await inboxTransport({ sender: 'no-reply@beautinique.test', fetch }).send(email);

    expect(sent).toEqual({ messageId: 'mailpit-id-1' });
    expect(calls[0]?.url).toBe(`${INBOX_URL}/api/v1/send`);
    expect(sentJson(calls[0]?.init)).toEqual({
      From: { Email: 'no-reply@beautinique.test', Name: 'Beautinique Seller' },
      To: [{ Email: 'asha.verma@example.com' }],
      Subject: email.subject,
      Text: 'Text',
      HTML: '<p>HTML</p>',
      Tags: ['code@1'],
    });
  });

  test('an answer with no id is unavailable', async () => {
    const { fetch } = fetchAnswering(200, {});
    const error = await failureOf(
      inboxTransport({ sender: 'no-reply@beautinique.test', fetch }).send(email),
    );
    expect(error.reason).toBe('unavailable');
  });
});
