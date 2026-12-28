import { notifyPermissions } from '@beautinique/shared-contracts';
import { screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { PERMISSIONS, openSuperAdmin } from './utils/harness.tsx';

// The person's own inbox and its bell in this app (D-549); the parts themselves are tested in
// their package.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  // jsdom has no layout, and so no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const short = {
  id: '1'.repeat(24),
  title: 'Pune warehouse is short of staff',
  body: 'Receiving 0/1. It stays on. Add the staff, or turn it off.',
  createdAt: '2026-12-28T05:30:00.000Z',
  read: false,
  alert: null,
  place: { level: 'district' as const, code: 490, resolvedAt: null },
};
const withInbox = [...PERMISSIONS, notifyPermissions.inboxRead.name];

it('D-549: the bell counts what is new, and a row leads to the page of its place', async () => {
  const app = openSuperAdmin({
    permissions: withInbox,
    replies: {
      inbox: () => Promise.resolve({ items: [short], next: null }),
      inboxUnread: () => Promise.resolve({ unread: 1 }),
      inboxRead: () => Promise.resolve(undefined),
    },
  });
  await app.user.click(await screen.findByRole('button', { name: 'Inbox, 1 unread' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
  await app.user.click(await screen.findByRole('button', { name: new RegExp(short.title) }));
  const sheet = within(await screen.findByRole('dialog', { name: short.title }));
  expect(sheet.getByText(short.body)).toBeInTheDocument();
  expect(app.fake.inputs('inboxRead')).toEqual([{ params: { id: short.id } }]);
  await app.user.click(sheet.getByRole('link', { name: 'Open the district' }));
  expect(app.where()).toBe('/districts/490');
  expect(await screen.findByRole('heading', { level: 1, name: 'Pune' })).toBeInTheDocument();
});

it('has no bell for a role without an inbox', async () => {
  const app = openSuperAdmin();
  expect(await screen.findByRole('heading', { level: 1, name: 'Pune' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Inbox/ })).toBeNull();
  expect(app.fake.inputs('inboxUnread')).toEqual([]);
});
