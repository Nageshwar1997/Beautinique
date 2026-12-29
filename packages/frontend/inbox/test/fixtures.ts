import { notifyPermissions } from '@beautinique/shared-contracts';

import type { InboxItem } from '../src/index.ts';

// What the tests and the playground show in the inbox.

export const id = (n: number) => n.toString(16).padStart(24, '0');
export const ACCOUNT_ID = id(900);
/** A person whose own inbox it is, with a session that a test does not outlive. */
export const session = (permissions: readonly string[] = [notifyPermissions.inboxRead.name]) => ({
  accountId: ACCOUNT_ID,
  email: 'admin@example.com',
  app: 'super-admin' as const,
  permissions,
  stepUpUntil: null,
  idleExpiresAt: '2099-01-01T00:30:00.000Z',
  endsAt: '2099-01-01T12:00:00.000Z',
});

/** "Haveli hub is short of staff", not read and not put right. */
export function shortOf(n: number, over: Partial<InboxItem> = {}): InboxItem {
  return {
    id: id(n),
    title: 'Haveli hub is short of staff',
    body: 'Hub Manager 0/1, Delivery Partner 1/2. It stays on. Add the staff, or turn it off.',
    createdAt: '2026-12-28T05:30:00.000Z',
    read: false,
    alert: null,
    place: { level: 'subDistrict', code: 4185, resolvedAt: null },
    ...over,
  };
}

/** An alert of the owner's boxes. */
export function alertOf(n: number, over: Partial<NonNullable<InboxItem['alert']>> = {}): InboxItem {
  return {
    id: id(n),
    title: `Alert ${String(n)}`,
    body: `What happened in alert ${String(n)}.`,
    createdAt: '2026-12-13T19:00:00.000Z',
    read: true,
    alert: {
      severity: 2,
      count: 1,
      lastAt: '2026-12-14T05:00:00.000Z',
      resolvedAt: null,
      ...over,
    },
    place: null,
  };
}
