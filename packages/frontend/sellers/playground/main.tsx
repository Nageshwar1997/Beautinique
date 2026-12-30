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
import { BusinessIcon } from '@beautinique/frontend-icons';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import type { SellerQueue } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router';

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
import { LEAD, appealedOf, id, queued, reviewOf, session, stateOf } from '../test/fixtures.ts';
import './styles.css';

// The sellers' pages as a Seller Ops Lead has them, with no server. What is answered stays answered
// until the page is loaded again.

/** The applications that wait: 1 to 3 for an answer, and 4 with its appeal. */
const waiting = new Set([1, 2, 3, 4]);
const states = new Set([1, 2]);
const numberOf = (hex: string) => Number.parseInt(hex, 16);

const LISTS: Readonly<Record<SellerQueue, () => ReturnType<typeof queued>[]>> = {
  toCheck: () =>
    [
      queued(1, { days: 5, late: true, marks: ['sameBrand', 'relatedParty'] }),
      queued(2, { relation: 'distributor', marks: ['brandHasDistributor'] }),
      queued(3, { days: 0 }),
    ].filter(({ applicationId }) => waiting.has(numberOf(applicationId))),
  appeals: () => (waiting.has(4) ? [queued(4, { days: 1 })] : []),
  sentBack: () => [queued(5, { days: null })],
  approved: () => [],
};

const answered = (n: number, status: 'approved' | 'rejected') => {
  waiting.delete(n);
  return { applicationId: id(n), status, version: 8, sellerId: null };
};
interface OfApplication {
  params: { applicationId: string };
}
interface OfState {
  params: { requestId: string };
}
const answeredState = ({ params }: OfState, status: 'approved' | 'rejected') => {
  states.delete(numberOf(params.requestId));
  return { requestId: params.requestId, status, version: 4 };
};

const ROUTES = { ...DASHBOARD_AUTH_ROUTES, ...SELLERS_READ_ROUTES, ...SELLERS_ANSWER_ROUTES };
const fake = fakeApiClient(ROUTES, {
  currentSession: () => session(LEAD),
  sellerCounts: () => ({
    toCheck: LISTS.toCheck().length,
    appeals: LISTS.appeals().length,
    states: states.size,
  }),
  sellerQueue: ({ query }: { query: { queue: SellerQueue; cursor?: string } }) =>
    query.queue === 'approved'
      ? query.cursor === undefined
        ? { items: [queued(6, { days: null })], next: 'more' }
        : { items: [queued(7, { days: null })], next: null }
      : { items: LISTS[query.queue](), next: null },
  sellerReview: ({ params }: OfApplication) => {
    const n = numberOf(params.applicationId);
    if (n === 4 || n === 5) {
      return appealedOf(n, {
        waitsFor: waiting.has(n) ? 'appeal' : null,
        ...(n === 5 ? { appeal: null } : {}),
      });
    }
    return waiting.has(n)
      ? reviewOf(n, n === 1 ? { days: 5, late: true, marks: ['sameBrand', 'relatedParty'] } : {})
      : reviewOf(n, {
          status: 'approved',
          version: 8,
          waitsFor: null,
          decision: { result: 'approved', at: '2026-12-30T06:00:00.000Z', problems: [] },
        });
  },
  sellerDocumentOpen: () => ({ url: 'about:blank', expiresAt: '2099-01-01T00:00:00.000Z' }),
  sellerApprove: ({ params }: OfApplication) =>
    answered(numberOf(params.applicationId), 'approved'),
  sellerReject: ({ params }: OfApplication) => answered(numberOf(params.applicationId), 'rejected'),
  appealApprove: ({ params }: OfApplication) =>
    answered(numberOf(params.applicationId), 'approved'),
  appealKeep: ({ params }: OfApplication) => answered(numberOf(params.applicationId), 'rejected'),
  storeStateQueue: () => ({
    items: [
      stateOf(1, { relatedParty: true, platformEquityPercent: 40, late: true, days: 4 }),
      stateOf(2, { stop: 'relatedToSeller' }),
    ].filter(({ requestId }) => states.has(numberOf(requestId))),
    next: null,
  }),
  storeStateDocumentOpen: () => ({ url: 'about:blank', expiresAt: '2099-01-01T00:00:00.000Z' }),
  storeStateApprove: (input: OfState) => answeredState(input, 'approved'),
  storeStateReject: (input: OfState) => answeredState(input, 'rejected'),
});
const client = fake.client as SellersReadClient & SellersAnswerClient & DashboardAuthClient;
const toasts = createToastQueue();

const router = createBrowserRouter([
  {
    element: (
      <AppRoot
        app="Sellers"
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
              { index: true, element: <Navigate to={SELLERS_PATH} replace /> },
              {
                path: 'sellers',
                handle: { title: 'Sellers' },
                element: <SellersPage about="Who wants to sell here, the oldest first." />,
              },
              {
                path: 'sellers/:applicationId',
                handle: { title: 'Application' },
                element: <ApplicationPage />,
              },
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
            app: 'admin',
            appName: 'Sellers',
            host: 'sellers.example',
            client,
            events: createSessionEvents(),
            toasts,
          }}
        >
          <SellersProvider client={client} answers={client}>
            <RouterProvider router={router} />
          </SellersProvider>
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
