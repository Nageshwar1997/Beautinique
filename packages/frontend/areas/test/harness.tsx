import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError, type ShellNavItem } from '@beautinique/frontend-app-shell';
import {
  DASHBOARD_AUTH_ROUTES,
  DashboardAuthProvider,
  DashboardSession,
  createSessionEvents,
  dashboardAuthRoutes,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { MapPointIcon } from '@beautinique/frontend-icons';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import type { Clock } from '@beautinique/shared-clock';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import {
  AREA_ROUTES,
  AreasProvider,
  Choose,
  DELIVERY_ROUTES,
  DeliveryTab,
  DISTRICT_DELIVERY_ROUTES,
  HUB_ROUTES,
  SubDistrictPage,
  districtHref,
  type AreasClient,
  type DeliveryClient,
} from '../src/index.ts';
import {
  ADMIN_PERMISSIONS,
  FRESH,
  HAVELI,
  OWNER_ID,
  WALK,
  deliveryOf,
  mineOf,
  only,
  pageOf,
  pincode,
  placesOf,
} from './fixtures.ts';

// The pages on a client whose routes answer from the test, inside the real staff shell, as the two
// apps have them: Admin's, which sets a hub up, Super Admin's, which has a page for a district, and
// Master's, which changes the delivery settings.

const SUPER_ADMIN = { ...DASHBOARD_AUTH_ROUTES, ...AREA_ROUTES, ...DISTRICT_DELIVERY_ROUTES };
const ADMIN = { ...DASHBOARD_AUTH_ROUTES, ...AREA_ROUTES, ...HUB_ROUTES };
const MASTER = { ...DASHBOARD_AUTH_ROUTES, ...DELIVERY_ROUTES };
type Every = typeof ADMIN & typeof SUPER_ADMIN & typeof MASTER;
const ROUTES_OF = { admin: ADMIN, 'super-admin': SUPER_ADMIN, master: MASTER };
export type RouteName = keyof Every;

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string, details: unknown = null) {
  return new ApiError(status, code, message, details, 'req_test_1');
}

export const fails = (error: Error) => () => Promise.reject(error);

export interface OpenOptions {
  /** @default 'admin' */
  app?: keyof typeof ROUTES_OF;
  path?: string;
  replies?: Partial<Record<RouteName, FakeReply>>;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
  /** @default the device's own clock */
  clock?: Clock;
}

/** An app of the areas signed in at `path`: Haveli's page by default, with its hub and two pincodes. */
export function openAreas(options: OpenOptions = {}) {
  const app = options.app ?? 'admin';
  const isAdmin = app === 'admin';
  const level = isAdmin ? 'subDistrict' : 'district';
  const nav: ShellNavItem[] = [
    {
      id: 'place',
      label: isAdmin ? 'Sub-district' : 'District',
      href: '/',
      under: ['/sub-districts', '/districts'],
      icon: <MapPointIcon size={20} />,
    },
  ];
  const fake = fakeApiClient<Every>(ROUTES_OF[app] as unknown as Every, {
    currentSession: () =>
      Promise.resolve({
        accountId: OWNER_ID,
        email: 'owner@example.com',
        app,
        permissions: options.permissions ?? ADMIN_PERMISSIONS,
        stepUpUntil: options.stepUpUntil === undefined ? FRESH : options.stepUpUntil,
        idleExpiresAt: '2099-01-01T00:30:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
      }),
    ...WALK,
    myAreas: () => Promise.resolve(mineOf(HAVELI)),
    deliveryIndia: () => Promise.resolve(deliveryOf('india')),
    deliveryState: () => Promise.resolve(deliveryOf('state')),
    deliveryDistrict: () => Promise.resolve(deliveryOf('district')),
    deliverySubDistrict: () => Promise.resolve(deliveryOf('subDistrict')),
    area: () => Promise.resolve(pageOf()),
    areaPincodes: () => Promise.resolve({ items: [only, pincode()] }),
    areaUnmapped: () => Promise.resolve({ items: [] }),
    pincodePlaces: ({ params }: { params: { pincode: string } }) =>
      Promise.resolve(placesOf(params.pincode, HAVELI)),
    ...options.replies,
  });
  const client = fake.client as AreasClient & DashboardAuthClient;
  const toasts = createToastQueue();
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app="Areas"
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
            element: <DashboardSession nav={nav} helpHref="/help" creditsHref="/credits" />,
            children: [
              {
                errorElement: <RouteError />,
                children: [
                  { index: true, handle: { title: 'Choose' }, element: <Choose level={level} /> },
                  {
                    path: 'sub-districts/:code',
                    handle: { title: 'Sub-district' },
                    element: <SubDistrictPage districtHref={isAdmin ? undefined : districtHref} />,
                  },
                  {
                    path: 'areas',
                    handle: { title: 'Areas' },
                    element: <DeliveryTab client={fake.client as DeliveryClient} />,
                  },
                  {
                    path: 'districts/:code',
                    handle: { title: 'District' },
                    element: <h1>The app&apos;s own page of a district</h1>,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [options.path ?? '/sub-districts/4185'] },
  );
  const queryClient = createQueryClient();
  const { user, unmount } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app,
          appName: 'Areas',
          host: 'areas.example',
          client,
          events: createSessionEvents(),
          toasts,
          ...(options.clock === undefined ? {} : { clock: options.clock }),
        }}
      >
        <AreasProvider client={client}>
          <RouterProvider router={router} />
        </AreasProvider>
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    unmount,
    router,
    /** Reads a route again behind the page, as coming back to the tab does. */
    readAgain: (name: RouteName) =>
      act(() =>
        queryClient.invalidateQueries({
          queryKey: (fake.client as Record<RouteName, { routeKey: string[] }>)[name].routeKey,
        }),
      ),
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}
