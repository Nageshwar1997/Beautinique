import type { FacadeResolver } from '@beautinique/backend-server-kit';
import { describe, expect, test, vi } from 'vitest';

import { identityRecipients } from '../src/registry.ts';

describe("notify's resolver from identity (D-482, D-488)", () => {
  test("asks identity's emailOf at the send; no account is no address", async () => {
    const emailOf = vi.fn((input: { accountId: string }) =>
      Promise.resolve(input.accountId === 'a'.repeat(24) ? 'owner@example.com' : null),
    );
    const facades = vi.fn(() => ({ emailOf })) as unknown as FacadeResolver;
    const recipients = identityRecipients(facades);

    expect(await recipients.emailOf({ accountId: 'a'.repeat(24), app: 'master' })).toBe(
      'owner@example.com',
    );
    expect(await recipients.emailOf({ accountId: 'b'.repeat(24), app: 'master' })).toBeUndefined();
    const [input, call] = emailOf.mock.calls[0] as unknown as [
      { accountId: string },
      { actor: undefined; requestId: string },
    ];
    expect(input).toEqual({ accountId: 'a'.repeat(24) });
    expect(call.actor).toBeUndefined();
    expect(call.requestId).toMatch(/^notify-[0-9a-f-]{36}$/);
  });

  test('SR-074: asks identity which sessions are live before a push', async () => {
    const liveSessions = vi.fn((input: { sessionIds: string[] }) =>
      Promise.resolve(input.sessionIds.slice(0, 1)),
    );
    const facades = vi.fn(() => ({ liveSessions })) as unknown as FacadeResolver;
    const ids = ['a'.repeat(24), 'b'.repeat(24)];
    expect(await identityRecipients(facades).liveSessions(ids)).toEqual([ids[0]]);
    expect(liveSessions.mock.calls[0]?.[0]).toEqual({ sessionIds: ids });
  });
});
