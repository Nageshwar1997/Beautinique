import { ApiError, createQueryClient } from '@beautinique/frontend-api-client';
import { AppRoot, RouteError } from '@beautinique/frontend-app-shell';
import {
  DashboardAuthProvider,
  createSessionEvents,
  dashboardAuthRoutes,
} from '@beautinique/frontend-auth-ui';
import { ToastRegion, createToastQueue } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import {
  DEFAULT_DELIVERY_TERMS,
  identityPermissions,
  logisticsPermissions,
  type DeliverySettings,
  type DistrictArea,
  type DistrictState,
  type LegalChecklist,
  type LegalItem,
  type StateArea,
  type SubDistrictArea,
  type Warehouse,
} from '@beautinique/shared-contracts';
import { QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';

import { APP, APP_NAME, HOST } from '../../src/app.ts';
import { SUPER_ADMIN_ROUTES, type SuperAdminClient } from '../../src/client.ts';
import { DistrictPage } from '../../src/district.tsx';
import { ChooseDistrict, ChooseState, Inbox, SessionLayout } from '../../src/pages.tsx';
import { Staff } from '../../src/staff.tsx';
import { StatePage } from '../../src/state.tsx';
import { SubDistrictPage } from '../../src/sub-district.tsx';
import { SuperAdminProvider } from '../../src/super-admin.tsx';

// Super Admin's pages on a client whose routes answer from the test, inside the real shell. The
// shared pages of the areas are tested in `frontend-areas`; the E2E runs the built app.

export type RouteName = keyof typeof SUPER_ADMIN_ROUTES;

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string, details: unknown = null) {
  return new ApiError(status, code, message, details, 'req_test_1');
}

export const fails = (error: Error) => () => Promise.reject(error);

// Only Master changes the delivery settings (D-538 rule 5).
const { deliverySettingsChange, ...ofSuperAdmin } = logisticsPermissions;
export const MASTERS_OWN = deliverySettingsChange.name;
export const PERMISSIONS = [
  'identity.session.read',
  ...Object.values(ofSuperAdmin).map((permission) => permission.name),
];
/** Whoever appoints too: a State Admin or a Super Admin, not a role under one (D-547). */
export const APPOINTER = [
  ...PERMISSIONS,
  identityPermissions.staffRead.name,
  identityPermissions.staffAppoint.name,
];
export const FRESH = '2099-01-01T00:00:00.000Z';
export const OWNER_ID = '6750a1b2c3d4e5f6a7b8c9d0';

export const OFF = { on: false, changedAt: null, changedBy: null, closing: null };
const CHANGED = { changedAt: '2026-12-21T06:00:00.000Z', changedBy: OWNER_ID };
export const ON = { on: true, ...CHANGED, closing: null };
export const CLOSING = {
  on: false,
  ...CHANGED,
  closing: { since: '2026-12-21T06:00:00.000Z', offFrom: '2026-12-21T06:30:00.000Z' },
};
export const NONE_OPEN = { orders: 0, returns: 0 };

const PUNE = { code: 490, name: 'Pune' };
const MAHARASHTRA = { code: 27, name: 'Maharashtra' };
export const HAVELI = { code: 4185, name: 'Haveli', district: PUNE, state: MAHARASHTRA };

export const district = (overrides: Partial<DistrictArea> = {}): DistrictArea => ({
  ...PUNE,
  stateCode: 27,
  switch: OFF,
  live: false,
  warehouse: true,
  subDistricts: 2,
  subDistrictsOn: 1,
  hubs: 1,
  waiting: 0,
  open: NONE_OPEN,
  gaps: [],
  ...overrides,
});

export const state = (overrides: Partial<DistrictState> = {}): DistrictState => ({
  ...MAHARASHTRA,
  on: false,
  districtsOn: 0,
  ...overrides,
});

export const sub = (overrides: Partial<SubDistrictArea> = {}): SubDistrictArea => ({
  code: 4185,
  name: 'Haveli',
  districtCode: 490,
  switch: ON,
  live: false,
  hub: true,
  short: [],
  pincodesToLook: 0,
  open: NONE_OPEN,
  gaps: [],
  ...overrides,
});

export const MULSHI = sub({
  code: 4186,
  name: 'Mulshi',
  switch: OFF,
  gaps: ['hubStaffShort', 'pincodesToLook'],
  short: [{ role: 'deliveryPartner', has: 1, asked: 2 }],
  pincodesToLook: 25,
});

export const warehouse = (overrides: Partial<Warehouse> = {}): Warehouse => ({
  id: 'a'.repeat(24),
  districtCode: 490,
  name: 'Pune warehouse',
  addressLines: ['Plot 9, Chakan'],
  pincode: '410501',
  phone: '02135250000',
  roster: [
    { role: 'warehouseManager', email: 'owner+wm@example.com' },
    { role: 'receiving', email: 'owner+rc@example.com' },
    { role: 'pickPack', email: 'owner+pp@example.com' },
    { role: 'returnsQc', email: 'owner+qc@example.com' },
  ],
  short: [],
  updatedAt: '2026-12-21T06:00:00.000Z',
  updatedBy: 'b'.repeat(24),
  ...overrides,
});

export interface DistrictAnswer {
  district: DistrictArea;
  state: DistrictState;
  warehouse: Warehouse | null;
  subDistricts: SubDistrictArea[];
}

export const pageOf = (overrides: Partial<DistrictAnswer> = {}): DistrictAnswer => ({
  district: district(),
  state: state(),
  warehouse: warehouse(),
  subDistricts: [sub(), MULSHI],
  ...overrides,
});

/** Maharashtra as whoever answers for the whole of it sees it. */
export const stateArea = (overrides: Partial<StateArea> = {}): StateArea => ({
  ...MAHARASHTRA,
  switch: ON,
  live: true,
  districts: 4,
  districtsOn: 1,
  open: NONE_OPEN,
  gaps: [],
  ...overrides,
});

export const legalItem = (overrides: Partial<LegalItem> = {}): LegalItem => ({
  id: 'gst',
  name: 'GST registration',
  added: false,
  status: 'notStarted',
  number: null,
  validUntil: null,
  note: null,
  changedAt: null,
  changedBy: null,
  ...overrides,
});

export const checklist = (overrides: Partial<LegalChecklist> = {}): LegalChecklist => ({
  state: MAHARASHTRA,
  done: 1,
  total: 3,
  areas: [
    {
      district: null,
      items: [
        legalItem({
          status: 'done',
          number: 'DUMMY-GST-27',
          validUntil: '2027-03-31',
          note: 'Asked for\nin December.',
          ...CHANGED,
        }),
        legalItem({ id: 'x1', name: 'Trade licence', added: true, status: 'applied' }),
      ],
    },
    { district: PUNE, items: [legalItem({ id: '490-fire', name: 'Fire Safety approval' })] },
  ],
  ...overrides,
});

export interface OpenOptions {
  path?: string;
  replies?: Partial<Record<RouteName, FakeReply>>;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
}

/** Pune's delivery settings as the service answers them: India's, with days to deliver of its own. */
export function deliveryOfPune(): DeliverySettings {
  const india = { level: 'india', code: null, name: 'India' } as const;
  const pune = { level: 'district', code: PUNE.code, name: PUNE.name } as const;
  const { fee, times, deliveryDays, closedDays, payOnDelivery, holidays } = DEFAULT_DELIVERY_TERMS;
  const ofIndia = <V,>(value: V) => ({ value, from: india, above: { value, from: india } });
  return {
    area: pune,
    above: [india, { level: 'state', ...MAHARASHTRA }],
    fee: ofIndia(fee),
    times: ofIndia(times),
    deliveryDays: { value: 2, from: pune, above: { value: deliveryDays, from: india } },
    closedDays: ofIndia(closedDays),
    payOnDelivery: ofIndia(payOnDelivery),
    holidays: holidays.map((holiday) => ({ ...holiday, from: india })),
    promise: { deliveryDay: '2026-12-24', orderBefore: '2026-12-22T08:30:00.000Z' },
    version: 0,
    changedAt: null,
    changedBy: null,
    below: { total: 0, items: [] },
  };
}

/** Super Admin signed in at `path`: Pune's page by default, ready to go on. */
export function openSuperAdmin(options: OpenOptions = {}) {
  const fake = fakeApiClient(SUPER_ADMIN_ROUTES, {
    currentSession: () =>
      Promise.resolve({
        accountId: OWNER_ID,
        email: 'owner@example.com',
        app: APP,
        permissions: options.permissions ?? PERMISSIONS,
        stepUpUntil: options.stepUpUntil === undefined ? FRESH : options.stepUpUntil,
        idleExpiresAt: '2099-01-01T00:30:00.000Z',
        endsAt: '2099-01-01T12:00:00.000Z',
      }),
    myAreas: () => Promise.resolve({ wide: false, subDistricts: [HAVELI] }),
    areaDistrict: () => Promise.resolve(pageOf()),
    areaStates: () => Promise.resolve({ items: [stateArea()] }),
    areaState: () => Promise.resolve({ state: stateArea(), districts: [district()] }),
    legal: () => Promise.resolve(checklist()),
    stateStaff: () => Promise.resolve({ superAdmins: [], escalations: [] }),
    districtStaff: () => Promise.resolve({ admins: [] }),
    givenRoles: () => Promise.resolve({ roles: ['admin'], subRoles: [] }),
    staff: () => Promise.resolve({ staff: [], next: null }),
    invites: () => Promise.resolve({ invites: [] }),
    inbox: () => Promise.resolve({ items: [], next: null }),
    inboxUnread: () => Promise.resolve({ unread: 0 }),
    deliveryDistrict: () => Promise.resolve(deliveryOfPune()),
    deliverySubDistrict: () => Promise.resolve(deliveryOfPune()),
    pincodePlaces: ({ params }: { params: { pincode: string } }) =>
      Promise.resolve({
        pincode: params.pincode,
        known: true,
        states: [{ state: MAHARASHTRA, subDistricts: [HAVELI] }],
      }),
    ...options.replies,
  });
  const client = fake.client as SuperAdminClient;
  const toasts = createToastQueue();
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app={APP_NAME}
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
            element: <SessionLayout />,
            children: [
              {
                errorElement: <RouteError />,
                children: [
                  {
                    index: true,
                    handle: { title: 'Choose a district' },
                    element: <ChooseDistrict />,
                  },
                  { path: 'states', handle: { title: 'Choose a state' }, element: <ChooseState /> },
                  { path: 'states/:code', handle: { title: 'State' }, element: <StatePage /> },
                  {
                    path: 'districts/:code',
                    handle: { title: 'District' },
                    element: <DistrictPage />,
                  },
                  {
                    path: 'sub-districts/:code',
                    handle: { title: 'Sub-district' },
                    element: <SubDistrictPage />,
                  },
                  { path: 'staff', handle: { title: 'Staff' }, element: <Staff /> },
                  { path: 'inbox', handle: { title: 'Inbox' }, element: <Inbox /> },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [options.path ?? '/districts/490'] },
  );
  const queryClient = createQueryClient();
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app: APP,
          appName: APP_NAME,
          host: HOST,
          client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <SuperAdminProvider client={client}>
          <RouterProvider router={router} />
        </SuperAdminProvider>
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
