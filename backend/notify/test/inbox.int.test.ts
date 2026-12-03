import { afterAll, describe, expect, test } from 'vitest';

import { inboxTransport } from '../src/email/inbox.ts';
import { codeTemplate } from '../src/templates/code.ts';
import { APP_NAMES } from '../src/templates/template.ts';
import { integrationRuns, MAIL_PORT, MAIL_URL } from './utils/containers.ts';
import { codeEmailOf } from './utils/fakes.ts';

const runs = await integrationRuns('inbox.int.test.ts', [MAIL_PORT]);

interface MailpitMessage {
  From: { Name: string; Address: string };
  To: { Name: string; Address: string }[];
  Subject: string;
  Text: string;
  HTML: string;
  Tags: string[];
}

describe.skipIf(!runs)('the local inbox on the real Mailpit (OPERATIONS §1 rule 8, D-482)', () => {
  const ids: string[] = [];

  afterAll(async () => {
    if (ids.length === 0) return;
    await fetch(`${MAIL_URL}/api/v1/messages`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ IDs: ids }),
    });
  });

  test("a code's email lands in the inbox as it would go out, with its sender, its tag and both parts", async () => {
    const email = codeEmailOf();
    const content = codeTemplate.render(email);
    const sent = await inboxTransport({
      sender: 'no-reply@beautinique.test',
      baseUrl: MAIL_URL,
    }).send({ to: email.to, fromName: APP_NAMES[email.app], ...content, tags: [codeTemplate.id] });
    ids.push(sent.messageId);

    const answer = await fetch(`${MAIL_URL}/api/v1/message/${sent.messageId}`);
    expect(answer.status).toBe(200);
    const message = (await answer.json()) as MailpitMessage;
    expect(message.From).toEqual({
      Name: 'Beautinique Seller',
      Address: 'no-reply@beautinique.test',
    });
    expect(message.To.map((to) => to.Address)).toEqual(['asha.verma@example.com']);
    expect(message.Subject).toBe(content.subject);
    expect(message.Subject).not.toContain('482913');
    expect(message.Text).toContain('482913');
    expect(message.HTML).toContain('482913');
    expect(message.Tags).toEqual(['code@1']);
  });
});
