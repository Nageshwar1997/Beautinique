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
});
