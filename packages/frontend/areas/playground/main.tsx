import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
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
import { CalendarIcon, MapPointIcon } from '@beautinique/frontend-icons';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { createFakeClock } from '@beautinique/shared-clock';
import type {
  DeliveryChange,
  DeliveryLevel,
  Hub,
  StatePincode,
  SubDistrictArea,
} from '@beautinique/shared-contracts';
import { AREA_CLOSING_MINUTES } from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Outlet, RouterProvider, createBrowserRouter } from 'react-router';

import {
  AREA_ROUTES,
  AreasProvider,
  Choose,
  DELIVERY_ROUTES,
  DeliveryTab,
  HUB_ROUTES,
  SubDistrictPage,
  type AreasClient,
  type DeliveryClient,
} from '../src/index.ts';
import {
  FRESH,
  HAVELI,
  MASTER_PERMISSIONS,
  MULSHI,
  OWNER_ID,
  TUESDAY,
  WALK,
  afterChange,
  area,
  deliveryOf,
  hub,
  only,
  pageOf,
  pincode,
  placesOf,
} from '../test/fixtures.ts';
import './styles.css';

// The pages of the areas (CR-25) with no server: Admin's walk from the states to Haveli, its hub,
// its switch and its pincodes, and Master's delivery settings. A change stays until the page is
// loaded again, and it is always the same Tuesday morning.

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

const delivery = {
  india: deliveryOf('india'),
  state: deliveryOf('state'),
  district: deliveryOf('district'),
  subDistrict: deliveryOf('subDistrict'),
};
const readOf = (level: DeliveryLevel) => () => delivery[level];
const changeOf =
  (level: DeliveryLevel) =>
  ({ body }: { body: { change: DeliveryChange } }) => {
    delivery[level] = afterChange(delivery[level], body.change);
    return delivery[level];
  };

// Archived, until a new hub is saved (D-548).
let archived = false;
const ROUTES = { ...DASHBOARD_AUTH_ROUTES, ...AREA_ROUTES, ...HUB_ROUTES, ...DELIVERY_ROUTES };
const fake = fakeApiClient(ROUTES, {
  ...WALK,
  currentSession: () => ({
    accountId: OWNER_ID,
    email: 'asha@example.com',
    app: 'admin',
    permissions: MASTER_PERMISSIONS,
    stepUpUntil: FRESH,
    idleExpiresAt: FRESH,
    endsAt: FRESH,
  }),
  area: () =>
    archived
      ? pageOf({ ...now.area, hub: false, gaps: ['noHub'] }, null)
      : pageOf(now.area, now.hub),
  areaPincodes: () => ({ items: now.pincodes }),
  areaUnmapped: () => ({ items: [lonely] }),
  pincodePlaces: ({ params }: { params: { pincode: string } }) =>
    placesOf(params.pincode, params.pincode === '411037' ? HAVELI : MULSHI),
  deliveryIndia: readOf('india'),
  deliveryIndiaChange: changeOf('india'),
  deliveryState: readOf('state'),
  deliveryStateChange: changeOf('state'),
  deliveryDistrict: readOf('district'),
  deliveryDistrictChange: changeOf('district'),
  deliverySubDistrict: readOf('subDistrict'),
  deliverySubDistrictChange: changeOf('subDistrict'),
  pincodeLook: look(false),
  pincodeLookAgain: look(true),
  // A pincode that was moved has been looked at too.
  pincodePrimary: look(false),
  pincodeOverride: () => undefined,
  areaSwitch: ({ body }: { body: { on: boolean } }) => {
    // Turned off, it closes first, with one order still open (D-541 rule 5).
    const since = new Date();
    const offFrom = new Date(since.getTime() + AREA_CLOSING_MINUTES * 60_000);
    now.area = {
      ...now.area,
      switch: {
        on: body.on,
        changedAt: FRESH,
        changedBy: OWNER_ID,
        closing: body.on ? null : { since: since.toISOString(), offFrom: offFrom.toISOString() },
      },
      open: { orders: body.on ? 0 : 1, returns: 0 },
    };
    return now.area;
  },
  hubArchive: () => {
    archived = true;
  },
  hubSave: ({
    body: { name, addressLines, pincode, phone, roster },
  }: {
    body: Pick<Hub, 'name' | 'addressLines' | 'pincode' | 'phone' | 'roster'>;
  }) => {
    // The server's error, for a look at where the form says it.
    if (name === 'Refused') {
      throw new ApiError(409, 'CONFLICT', 'This hub cannot be saved now.', null, 'req_demo_1');
    }
    const updatedAt = new Date().toISOString();
    archived = false;
    now.hub = { ...now.hub, name, addressLines, pincode, phone, roster, updatedAt };
    return now.hub;
  },
});
const client = fake.client as AreasClient & DashboardAuthClient;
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
      ...dashboardAuthRoutes(),
      {
        element: (
          <DashboardSession
            nav={[
              {
                id: 'sub-district',
                label: 'Sub-district',
                href: '/',
                under: ['/sub-districts'],
                icon: <MapPointIcon size={20} />,
              },
              {
                id: 'delivery',
                label: 'Delivery',
                href: '/delivery',
                icon: <CalendarIcon size={20} />,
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
              {
                path: 'delivery',
                handle: { title: 'Delivery' },
                element: (
                  <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-gutter py-6 md:py-8">
                    <h1 tabIndex={-1} className="font-display text-3xl font-semibold outline-none">
                      Areas
                    </h1>
                    <h2 className="sr-only">Delivery</h2>
                    <DeliveryTab client={fake.client as DeliveryClient} />
                  </div>
                ),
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
        <DashboardAuthProvider
          config={{
            app: 'admin',
            appName: 'Areas',
            host: 'areas.example',
            client,
            events,
            toasts,
            clock: createFakeClock(TUESDAY),
          }}
        >
          <AreasProvider client={client}>
            <RouterProvider router={router} />
          </AreasProvider>
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
