import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError, type ShellNavItem } from '@beautinique/frontend-app-shell';
import {
  STAFF_AUTH_ROUTES,
  StaffAuthProvider,
  StaffSession,
  createSessionEvents,
  staffAuthRoutes,
  type StaffAuthClient,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { MapPointIcon } from '@beautinique/frontend-icons';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import {
  AREA_ROUTES,
  AreasProvider,
  Choose,
  HUB_ROUTES,
  SubDistrictPage,
  districtHref,
  type AreasClient,
} from '../src/index.ts';
import {
  ADMIN_PERMISSIONS,
  FRESH,
  HAVELI,
  OWNER_ID,
  mineOf,
  only,
  pageOf,
  pincode,
  placesOf,
} from './fixtures.ts';

// The pages on a client whose routes answer from the test, inside the real staff shell, as the two
// apps have them: Admin's, which sets a hub up, and Super Admin's, which has a page for a district.

const SUPER_ADMIN = { ...STAFF_AUTH_ROUTES, ...AREA_ROUTES };
const ADMIN = { ...SUPER_ADMIN, ...HUB_ROUTES };
export type RouteName = keyof typeof ADMIN;

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string, details: unknown = null) {
  return new ApiError(status, code, message, details, 'req_test_1');
}

export const fails = (error: Error) => () => Promise.reject(error);

export interface OpenOptions {
  /** @default 'admin' */
  app?: 'admin' | 'super-admin';
  path?: string;
  replies?: Partial<Record<RouteName, FakeReply>>;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
}

/** An app of the areas signed in at `path`: Haveli's page by default, with its hub and two pincodes. */
export function openAreas(options: OpenOptions = {}) {
  const isAdmin = (options.app ?? 'admin') === 'admin';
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
  const fake = fakeApiClient<typeof ADMIN>(
    isAdmin ? ADMIN : (SUPER_ADMIN as unknown as typeof ADMIN),
    {
      currentSession: () =>
        Promise.resolve({
          accountId: OWNER_ID,
          email: 'owner@example.com',
          app: options.app ?? 'admin',
          permissions: options.permissions ?? ADMIN_PERMISSIONS,
          stepUpUntil: options.stepUpUntil === undefined ? FRESH : options.stepUpUntil,
          idleExpiresAt: '2099-01-01T00:30:00.000Z',
          endsAt: '2099-01-01T12:00:00.000Z',
        }),
      myAreas: () => Promise.resolve(mineOf(HAVELI)),
      area: () => Promise.resolve(pageOf()),
      areaPincodes: () => Promise.resolve({ items: [only, pincode()] }),
      areaUnmapped: () => Promise.resolve({ items: [] }),
      pincodePlaces: ({ params }: { params: { pincode: string } }) =>
        Promise.resolve(placesOf(params.pincode, HAVELI)),
      ...options.replies,
    },
  );
  const client = fake.client as AreasClient & StaffAuthClient;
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
          ...staffAuthRoutes(),
          {
            element: <StaffSession nav={nav} helpHref="/help" creditsHref="/credits" />,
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
  const { user } = renderUi(
    <QueryClientProvider client={createQueryClient()}>
      <StaffAuthProvider
        config={{
          app: options.app ?? 'admin',
          appName: 'Areas',
          host: 'areas.example',
          client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <AreasProvider client={client}>
          <RouterProvider router={router} />
        </AreasProvider>
      </StaffAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    router,
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}
