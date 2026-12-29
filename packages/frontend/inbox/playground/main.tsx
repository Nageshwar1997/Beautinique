import { createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, NotFoundState, RouteError } from '@beautinique/frontend-app-shell';
import {
  DASHBOARD_AUTH_ROUTES,
  DashboardAuthProvider,
  DashboardSession,
  createSessionEvents,
  dashboardAuthRoutes,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { MailIcon } from '@beautinique/frontend-icons';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { notifyRoutes } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router';

import {
  BoxList,
  INBOX_ROUTES,
  InboxProvider,
  OwnInbox,
  OwnInboxBell,
  type BoxRoutes,
  type InboxClient,
} from '../src/index.ts';
import { alertOf, id, session, shortOf } from '../test/fixtures.ts';
import './styles.css';

// The inbox with no server: a person's own at /inbox, and an alert box as Master has it at /alerts.
// What is read stays read until the page is loaded again.

const now = {
  items: [
    shortOf(9),
    shortOf(8, {
      title: 'Pune warehouse is short of staff',
      body: 'Warehouse Manager 0/1. It stays on. Add the staff, or turn it off.',
      place: { level: 'district', code: 490, resolvedAt: '2026-12-28T09:00:00.000Z' },
    }),
    ...Array.from({ length: 5 }, (_, at) =>
      shortOf(7 - at, { title: `Hub ${String(7 - at)} is short of staff`, read: true }),
    ),
  ],
};
const older = [shortOf(1, { title: 'Mulshi hub is short of staff', read: true })];

const ROUTES = {
  ...DASHBOARD_AUTH_ROUTES,
  ...INBOX_ROUTES,
  ops: notifyRoutes.opsInbox.list,
  opsUnread: notifyRoutes.opsInbox.unreadCount,
  opsRead: notifyRoutes.opsInbox.markRead,
};
const fake = fakeApiClient(ROUTES, {
  currentSession: () => session(),
  inbox: ({ query }: { query?: { cursor?: string } }) =>
    query?.cursor === undefined ? { items: now.items, next: id(2) } : { items: older, next: null },
  inboxUnread: () => ({ unread: now.items.filter((item) => !item.read).length }),
  inboxRead: ({ params }: { params: { id: string } }) => {
    now.items = now.items.map((item) => (item.id === params.id ? { ...item, read: true } : item));
  },
  ops: () => ({
    items: [
      { ...alertOf(3, { severity: 1, count: 1234 }), read: false },
      alertOf(2, { severity: 2, resolvedAt: '2026-12-14T09:00:00.000Z' }),
      alertOf(1, { severity: 3 }),
    ],
    next: null,
  }),
  opsUnread: () => ({ unread: 1 }),
  opsRead: () => undefined,
});
const client = fake.client as InboxClient &
  DashboardAuthClient & {
    ops: BoxRoutes['list'];
    opsUnread: BoxRoutes['unread'];
    opsRead: BoxRoutes['read'];
  };
const toasts = createToastQueue();

function Alerts() {
  return (
    <div className="mx-auto flex w-full max-w-224 flex-col gap-6 px-gutter py-6">
      <h1 tabIndex={-1} className="font-display text-3xl font-semibold focus:outline-none">
        Ops
      </h1>
      <BoxList
        routes={{ list: client.ops, unread: client.opsUnread, read: client.opsRead }}
        name="the Ops box"
        rows="alerts"
        empty="Nothing here yet."
      />
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: (
      <AppRoot
        app="Inbox"
        motion="staff"
        wakeUrl="/wake"
        wake={() => Promise.resolve({ awake: true })}
        ping={false}
      >
        <Outlet />
        <ToastRegion queue={toasts} />
      </AppRoot>
    ),
    children: [
      ...dashboardAuthRoutes(),
      {
        element: (
          <DashboardSession
            nav={[
              { id: 'inbox', label: 'Inbox', href: '/inbox', icon: <MailIcon size={20} /> },
              { id: 'alerts', label: 'Alerts', href: '/alerts', icon: <MailIcon size={20} /> },
            ]}
            helpHref="/help"
            creditsHref="/credits"
            actions={<OwnInboxBell />}
          />
        ),
        children: [
          {
            errorElement: <RouteError />,
            children: [
              { index: true, element: <Navigate to="/inbox" replace /> },
              {
                path: 'inbox',
                handle: { title: 'Inbox' },
                element: <OwnInbox about="What needs you in your places, the newest first." />,
              },
              { path: 'alerts', handle: { title: 'Alerts' }, element: <Alerts /> },
              { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
            ],
          },
        ],
      },
    ],
  },
]);

const element = document.getElementById('root');
if (element) {
  createRoot(element).render(
    <StrictMode>
      <QueryClientProvider client={createQueryClient()}>
        <DashboardAuthProvider
          config={{
            app: 'super-admin',
            appName: 'Inbox',
            host: 'inbox.example',
            client,
            events: createSessionEvents(),
            toasts,
          }}
        >
          <InboxProvider client={client}>
            <RouterProvider router={router} />
          </InboxProvider>
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
