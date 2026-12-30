import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError } from '@beautinique/frontend-app-shell';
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
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import { notifyRoutes } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import {
  INBOX_PATH,
  INBOX_ROUTES,
  InboxProvider,
  OwnInbox,
  OwnInboxBell,
  type BoxRoutes,
  type InboxClient,
} from '../src/index.ts';
import { session, shortOf } from './fixtures.ts';

// The person's own inbox on a client whose routes answer from the test, inside the real staff
// shell, with the bell in its header.

const ROUTES = {
  ...DASHBOARD_AUTH_ROUTES,
  ...INBOX_ROUTES,
  ops: notifyRoutes.opsInbox.list,
  opsUnread: notifyRoutes.opsInbox.unreadCount,
  opsRead: notifyRoutes.opsInbox.markRead,
};
export type RouteName = keyof typeof ROUTES;
export type Replies = Partial<Record<RouteName, FakeReply>>;

export const busy = new ApiError(
  503,
  'SERVICE_UNAVAILABLE',
  'The server is busy.',
  null,
  'req_test_1',
);
export const fails = (error: Error) => () => Promise.reject(error);

export interface OpenOptions {
  permissions?: readonly string[];
  /** The page at `/inbox`, with an alert box's routes. @default the person's own inbox */
  page?: (ops: BoxRoutes) => ReactNode;
}

/** The Inbox page signed in, with one item in it. */
export function openInbox(replies: Replies = {}, options: OpenOptions = {}) {
  const fake = fakeApiClient(ROUTES, {
    currentSession: () => session(options.permissions),
    inbox: () => ({ items: [shortOf(1)], next: null }),
    inboxUnread: () => ({ unread: 1 }),
    inboxRead: () => undefined,
    opsUnread: () => ({ unread: 0 }),
    ...replies,
  });
  const client = fake.client as InboxClient &
    DashboardAuthClient & {
      ops: BoxRoutes['list'];
      opsUnread: BoxRoutes['unread'];
      opsRead: BoxRoutes['read'];
    };
  const toasts = createToastQueue();
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app="Inbox"
            motion="staff"
            wakeUrl="https://bq.example/wake"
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
                  { id: 'inbox', label: 'Inbox', href: INBOX_PATH, icon: <MailIcon size={20} /> },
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
                  {
                    path: 'inbox',
                    handle: { title: 'Inbox' },
                    element: options.page?.({
                      list: client.ops,
                      unread: client.opsUnread,
                      read: client.opsRead,
                    }) ?? <OwnInbox about="What needs you in your places, the newest first." />,
                  },
                  { path: '*', handle: { title: 'A place' }, element: <h1>A place</h1> },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [INBOX_PATH] },
  );
  const queryClient = createQueryClient();
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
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
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    /** Reads a route again behind the page, as coming back to the tab does. */
    readAgain: (name: RouteName) =>
      act(() => queryClient.invalidateQueries({ queryKey: client[name].routeKey })),
    where: () => router.state.location.pathname,
  };
}
