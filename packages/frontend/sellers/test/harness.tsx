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
import { BusinessIcon } from '@beautinique/frontend-icons';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen, within } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import {
  ApplicationPage,
  SELLERS_ANSWER_ROUTES,
  SELLERS_PATH,
  SELLERS_READ_ROUTES,
  SellersBadge,
  SellersPage,
  SellersProvider,
  type SellersAnswerClient,
  type SellersReadClient,
} from '../src/index.ts';
import { EXECUTIVE, id, queued, reviewOf, session } from './fixtures.ts';

// The sellers' pages on a client whose routes answer from the test, inside the real staff shell.

const ROUTES = { ...DASHBOARD_AUTH_ROUTES, ...SELLERS_READ_ROUTES, ...SELLERS_ANSWER_ROUTES };
export type RouteName = keyof typeof ROUTES;
export type Replies = Partial<Record<RouteName, FakeReply>>;

/** An answer of the API that failed, as the client throws it. */
export const apiError = (status: number, code: string, message: string) =>
  new ApiError(status, code, message, null, 'req_test_1');
export const fails = (error: Error) => () => Promise.reject(error);
/** No answer came: it may have been given all the same. */
export const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

export interface OpenOptions {
  path?: string;
  permissions?: readonly string[];
  /** The app answers sellers, as Admin does. @default true */
  answers?: boolean;
}

/** The pages signed in as a Seller Ops Executive, with one application that waits. */
export function openSellers(replies: Replies = {}, options: OpenOptions = {}) {
  const fake = fakeApiClient(ROUTES, {
    currentSession: () => session(options.permissions ?? EXECUTIVE),
    sellerCounts: () => ({ toCheck: 1, appeals: 0, states: 0 }),
    sellerQueue: () => ({ items: [queued(1)], next: null }),
    sellerReview: () => reviewOf(1),
    storeStateQueue: () => ({ items: [], next: null }),
    ...replies,
  });
  const client = fake.client as SellersReadClient & SellersAnswerClient & DashboardAuthClient;
  const toasts = createToastQueue();
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app="Admin"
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
                  {
                    id: 'sellers',
                    label: 'Sellers',
                    href: SELLERS_PATH,
                    icon: <BusinessIcon size={20} />,
                    badge: <SellersBadge />,
                  },
                ]}
                helpHref="/help"
                creditsHref="/credits"
              />
            ),
            children: [
              {
                errorElement: <RouteError />,
                children: [
                  {
                    path: 'sellers',
                    handle: { title: 'Sellers' },
                    element: <SellersPage about="Who wants to sell here." />,
                  },
                  {
                    path: 'sellers/:applicationId',
                    handle: { title: 'Application' },
                    element: <ApplicationPage />,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [options.path ?? SELLERS_PATH] },
  );
  const queryClient = createQueryClient();
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app: 'admin',
          appName: 'Admin',
          host: 'admin.example',
          client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <SellersProvider
          client={client}
          {...(options.answers === false ? {} : { answers: client })}
        >
          <RouterProvider router={router} />
        </SellersProvider>
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    router,
    /** Reads a route again behind the page, as coming back to the tab does. */
    readAgain: (name: RouteName) =>
      act(() => queryClient.invalidateQueries({ queryKey: client[name].routeKey })),
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}
export type App = ReturnType<typeof openSellers>;

/** The page of application `n`. */
export const openApplication = (n: number, replies: Replies = {}, options: OpenOptions = {}) =>
  openSellers(replies, { path: `${SELLERS_PATH}/${id(n)}`, ...options });

export const card = async (name: string) => within(await screen.findByRole('region', { name }));

/** Says of a part how it looks. */
export async function look(app: App, part: string, how: 'Looks right' | 'Needs a change') {
  const its = await card(part);
  await app.user.click(its.getByRole('radio', { name: how }));
  return its;
}
/** Chooses the reason of a part that needs a change. */
export async function because(app: App, part: Awaited<ReturnType<typeof card>>, reason: string) {
  await app.user.click(part.getByRole('button', { name: /What is wrong/ }));
  await app.user.click(await screen.findByRole('option', { name: reason }));
}
