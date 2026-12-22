import { createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, NotFoundState, RouteError } from '@beautinique/frontend-app-shell';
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
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import type { Hub, StatePincode, SubDistrictArea } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Outlet, RouterProvider, createBrowserRouter } from 'react-router';

import {
  AREA_ROUTES,
  AreasProvider,
  Choose,
  HUB_ROUTES,
  SubDistrictPage,
  type AreasClient,
} from '../src/index.ts';
import {
  FRESH,
  HAVELI,
  MULSHI,
  OWNER_ID,
  WALK,
  WIDE_PERMISSIONS,
  area,
  hub,
  only,
  pageOf,
  pincode,
  placesOf,
} from '../test/fixtures.ts';
import './styles.css';

// Admin's pages of the areas (CR-25) with no server: a walk from the states to Haveli, its hub, its
// switch and its pincodes. A change stays until the page is loaded again.

interface Now {
  area: SubDistrictArea;
  hub: Hub;
  pincodes: StatePincode[];
}
const now: Now = {
  area: area({
    gaps: ['hubStaffShort', 'pincodesToLook'],
    short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
    pincodesToLook: 1,
  }),
  hub: hub({
    roster: hub().roster.slice(0, 3),
    short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
  }),
  pincodes: [only, pincode()],
};
const lonely = { pincode: '411099', state: HAVELI.state, otherStates: [{ code: 30, name: 'Goa' }] };

const look =
  (review: boolean) =>
  ({ params }: { params: { pincode: string } }) => {
    now.pincodes = now.pincodes.map((row) =>
      row.pincode === params.pincode ? { ...row, review } : row,
    );
    const pincodesToLook = now.pincodes.filter((row) => row.review).length;
    now.area = {
      ...now.area,
      pincodesToLook,
      gaps: [
        ...now.area.gaps.filter((gap) => gap !== 'pincodesToLook'),
        ...(pincodesToLook === 0 ? [] : (['pincodesToLook'] as const)),
      ],
    };
  };

const ROUTES = { ...STAFF_AUTH_ROUTES, ...AREA_ROUTES, ...HUB_ROUTES };
const fake = fakeApiClient(ROUTES, {
  ...WALK,
  currentSession: () => ({
    accountId: OWNER_ID,
    email: 'asha@example.com',
    app: 'admin',
    permissions: WIDE_PERMISSIONS,
    stepUpUntil: FRESH,
    idleExpiresAt: FRESH,
    endsAt: FRESH,
  }),
  area: () => pageOf(now.area, now.hub),
  areaPincodes: () => ({ items: now.pincodes }),
  areaUnmapped: () => ({ items: [lonely] }),
  pincodePlaces: ({ params }: { params: { pincode: string } }) =>
    placesOf(params.pincode, params.pincode === '411037' ? HAVELI : MULSHI),
  pincodeLook: look(false),
  pincodeLookAgain: look(true),
  pincodePrimary: () => undefined,
  pincodeOverride: () => undefined,
  areaSwitch: ({ body }: { body: { on: boolean } }) => {
    now.area = { ...now.area, switch: { on: body.on, changedAt: FRESH, changedBy: OWNER_ID } };
    return now.area;
  },
  hubSave: ({ body }: { body: Pick<Hub, 'name' | 'addressLines' | 'pincode' | 'phone'> }) => {
    now.hub = { ...now.hub, ...body };
    return now.hub;
  },
});
const client = fake.client as AreasClient & StaffAuthClient;
const toasts = createToastQueue();
const events = createSessionEvents();
const queryClient = createQueryClient();

const router = createBrowserRouter([
  {
    element: (
      <AppRoot
        app="Areas"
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
      ...staffAuthRoutes(),
      {
        element: (
          <StaffSession
            nav={[
              {
                id: 'sub-district',
                label: 'Sub-district',
                href: '/',
                under: ['/sub-districts'],
                icon: <MapPointIcon size={20} />,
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
                index: true,
                handle: { title: 'Choose a sub-district' },
                element: <Choose level="subDistrict" />,
              },
              {
                path: 'sub-districts/:code',
                handle: { title: 'Sub-district' },
                element: <SubDistrictPage />,
              },
              { path: '*', handle: { title: 'Not found' }, element: <NotFoundState /> },
            ],
          },
        ],
      },
    ],
  },
]);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <StaffAuthProvider
          config={{ app: 'admin', appName: 'Areas', host: 'areas.example', client, events, toasts }}
        >
          <AreasProvider client={client}>
            <RouterProvider router={router} />
          </AreasProvider>
        </StaffAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
