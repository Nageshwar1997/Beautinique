import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError } from '@beautinique/frontend-app-shell';
import {
  StaffAuthProvider,
  createSessionEvents,
  staffAuthRoutes,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import {
  logisticsPermissions,
  type Hub,
  type MyAreas,
  type StatePincode,
  type SubDistrictArea,
} from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { Outlet, RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';

import { AdminProvider } from '../../src/admin.tsx';
import { HOST } from '../../src/app.ts';
import { ADMIN_ROUTES, type AdminClient } from '../../src/client.ts';
import { Choose, SessionLayout } from '../../src/pages.tsx';
import { SubDistrictPage } from '../../src/sub-district.tsx';

// Admin's pages on a client whose routes answer from the test, inside the real shell: AppRoot, the
// staff session with its nav, and the router. The real client is tested in frontend-api-client; the
// E2E runs the built app against the gateway.

export type RouteName = keyof typeof ADMIN_ROUTES;
export type Reply = (input: never) => unknown;

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string) {
  return new ApiError(status, code, message, null, 'req_test_1');
}

export const fails = (error: Error) => () => Promise.reject(error);

export function fakeClient(replies: Partial<Record<RouteName, Reply>> = {}) {
  const calls: { name: RouteName; input: unknown }[] = [];
  const answers = new Map<RouteName, Reply>(Object.entries(replies) as [RouteName, Reply][]);
  const methods = (Object.keys(ADMIN_ROUTES) as RouteName[]).map((name) => {
    const route = ADMIN_ROUTES[name];
    const call = async (input?: unknown) => {
      calls.push({ name, input });
      const answer = answers.get(name);
      if (answer === undefined) throw new Error(`The test gave no answer for ${name}.`);
      return await (answer as (input: unknown) => unknown)(input);
    };
    const key = (input?: unknown) => ['test', route.id, input ?? null];
    const method = Object.assign(call, {
      route,
      routeKey: ['test', route.id],
      key,
      query: (input?: unknown) => ({ queryKey: key(input), queryFn: () => call(input) }),
      mutation: () => ({ mutationKey: ['test', route.id], mutationFn: call }),
    });
    return [name, method] as const;
  });
  return {
    client: Object.fromEntries(methods) as unknown as AdminClient,
    /** The inputs the route was called with, in order. */
    inputs: (name: RouteName) =>
      calls.filter((call) => call.name === name).map((call) => call.input),
    reply: (name: RouteName, reply: Reply) => {
      answers.set(name, reply);
    },
  };
}

const { pincodeOverride, ...ofAdmin } = logisticsPermissions;
/** An Admin's own rights on a sub-district; a wider role has the move outside the data too. */
export const ADMIN_PERMISSIONS = [
  'identity.session.read',
  ...Object.values(ofAdmin).map((permission) => permission.name),
];
export const WIDE_PERMISSIONS = [...ADMIN_PERMISSIONS, pincodeOverride.name];

/** A code given a moment ago: the step-up holds for the whole test. */
export const FRESH = '2099-01-01T00:00:00.000Z';

export const HAVELI = {
  code: 4185,
  name: 'Haveli',
  district: { code: 490, name: 'Pune' },
  state: { code: 27, name: 'Maharashtra' },
};
export const MULSHI = { ...HAVELI, code: 4186, name: 'Mulshi' };
export const mineOf = (...subDistricts: MyAreas['subDistricts']): MyAreas => ({
  wide: false,
  subDistricts,
});
export const WIDE: MyAreas = { wide: true, subDistricts: [] };

export const area = (overrides: Partial<SubDistrictArea> = {}): SubDistrictArea => ({
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: { on: false, changedAt: null, changedBy: null },
  live: false,
  hub: true,
  pincodesToLook: 0,
  gaps: [],
  ...overrides,
});

export const hub = (overrides: Partial<Hub> = {}): Hub => ({
  id: 'a'.repeat(24),
  subDistrictCode: 4185,
  name: 'Haveli hub',
  addressLines: ['Plot 4, Market Yard', 'Gultekdi'],
  pincode: '411037',
  phone: '02024260000',
  roster: [
    { role: 'hubManager', email: 'owner+hm@example.com' },
    { role: 'hubOperations', email: 'owner+ops@example.com' },
    { role: 'deliveryPartner', email: 'owner+dp1@example.com' },
    { role: 'deliveryPartner', email: 'owner+dp2@example.com' },
  ],
  short: [],
  updatedAt: '2026-12-21T06:00:00.000Z',
  updatedBy: 'b'.repeat(24),
  ...overrides,
});

export const pageOf = (subDistrict = area(), its: Hub | null = hub()) => ({
  subDistrict,
  district: HAVELI.district,
  state: HAVELI.state,
  hub: its,
});

const inData = (code: number, name: string, villages: number, live = false) => ({
  code,
  name,
  district: HAVELI.district,
  live,
  villages,
});

/** 412108, in Mulshi and Haveli: Mulshi's by the data, and it needs a look. */
export const pincode = (overrides: Partial<StatePincode> = {}): StatePincode => ({
  pincode: '412108',
  state: HAVELI.state,
  otherStates: [],
  subDistricts: [inData(4186, 'Mulshi', 9), inData(4185, 'Haveli', 1)],
  primary: { code: 4186, name: 'Mulshi', district: HAVELI.district, live: false },
  primaryBy: 'data',
  dataPrimary: 4186,
  review: true,
  movable: true,
  ...overrides,
});

export const only = pincode({
  pincode: '411001',
  subDistricts: [inData(4185, 'Haveli', 12)],
  primary: { code: 4185, name: 'Haveli', district: HAVELI.district, live: false },
  dataPrimary: 4185,
  review: false,
});

export interface OpenOptions {
  path?: string;
  replies?: Partial<Record<RouteName, Reply>>;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
}

/** Admin signed in at `path`: Haveli's page by default, with its hub in and two pincodes. */
export function openAdmin(options: OpenOptions = {}) {
  const fake = fakeClient({
    currentSession: () =>
      Promise.resolve({
        accountId: '6750a1b2c3d4e5f6a7b8c9d0',
        email: 'owner@example.com',
        app: 'admin',
        permissions: options.permissions ?? ADMIN_PERMISSIONS,
        stepUpUntil: options.stepUpUntil === undefined ? FRESH : options.stepUpUntil,
        idleExpiresAt: '2099-01-01T00:30:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
      }),
    myAreas: () => Promise.resolve(mineOf(HAVELI)),
    area: () => Promise.resolve(pageOf()),
    areaPincodes: () => Promise.resolve({ items: [only, pincode()] }),
    areaUnmapped: () => Promise.resolve({ items: [] }),
    ...options.replies,
  });
  const toasts = createToastQueue();
  const routes: RouteObject[] = [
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
        ...staffAuthRoutes(),
        {
          element: <SessionLayout />,
          children: [
            {
              errorElement: <RouteError />,
              children: [
                { index: true, handle: { title: 'Choose a sub-district' }, element: <Choose /> },
                {
                  path: 'sub-districts/:code',
                  handle: { title: 'Sub-district' },
                  element: <SubDistrictPage />,
                },
              ],
            },
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, {
    initialEntries: [options.path ?? '/sub-districts/4185'],
  });
  const { user } = renderUi(
    <QueryClientProvider client={createQueryClient()}>
      <StaffAuthProvider
        config={{
          app: 'admin',
          appName: 'Admin',
          host: HOST,
          client: fake.client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <AdminProvider client={fake.client}>
          <RouterProvider router={router} />
        </AdminProvider>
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
