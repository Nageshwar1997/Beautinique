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
import { UserIcon } from '@beautinique/frontend-icons';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import { addIstDays } from '@beautinique/shared-clock';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from 'react-router';

import { STAFF_ROUTES, StaffPage, StaffProvider, type StaffClient } from '../src/index.ts';
import {
  APPOINTER,
  FRESH,
  HAVELI,
  MULSHI,
  NIPHAD,
  OWNER_ID,
  SUPER_ADMIN_GIVES,
  TODAY,
  asha,
  grant,
  id,
  invite,
  mineOf,
  ofChecker,
  page,
} from '../test/fixtures.ts';
import './styles.css';

// The Staff page (CR-25, D-547) with no server, as a Super Admin of two districts has it. A change
// stays until the page is loaded again.

const PLACES = [HAVELI, MULSHI, NIPHAD];
const placeOf = (code: number) => {
  const place = PLACES.find((one) => one.code === code) ?? HAVELI;
  const within = `${place.district.name}, ${place.state.name}`;
  return { level: 'subDistrict' as const, code: place.code, name: place.name, within };
};

const now = {
  staff: [
    asha({ grants: [grant(11), grant(12, { place: placeOf(4195) })] }),
    asha({
      accountId: id(2),
      name: 'Ravi Joshi',
      email: 'ravi.joshi.of.the.long.address@example.com',
      elsewhere: true,
      grants: [grant(13, { lastDay: addIstDays(TODAY, 12), endsSoon: true })],
    }),
    asha({
      accountId: id(3),
      name: 'Kiran Das',
      email: 'kiran@example.com',
      role: null,
      subRole: ofChecker,
      grants: [],
    }),
  ],
  invites: [
    invite(),
    invite({ id: id(22), name: 'Sunil More', email: 'sunil@example.com', stopped: true }),
    invite({ id: id(23), name: 'Neha Kale', email: 'neha@example.com', expired: true }),
  ],
  next: 40,
};

const ROUTES = { ...DASHBOARD_AUTH_ROUTES, ...STAFF_ROUTES };
const fake = fakeApiClient(ROUTES, {
  currentSession: () => ({
    accountId: OWNER_ID,
    email: 'super.admin@example.com',
    app: 'super-admin',
    permissions: APPOINTER,
    stepUpUntil: FRESH,
    idleExpiresAt: FRESH,
    endsAt: FRESH,
  }),
  staff: ({ query }: { query: { role?: string; find?: string } }) =>
    page(
      ...now.staff.filter(
        (one) =>
          (query.role === undefined || (one.role ?? one.subRole?.id) === query.role) &&
          `${one.name ?? ''} ${one.email}`.toLowerCase().includes(query.find ?? ''),
      ),
    ),
  givenRoles: () => SUPER_ADMIN_GIVES,
  myAreas: () => mineOf(...PLACES),
  invites: () => ({ invites: now.invites }),
  roleGive: ({
    params,
    body,
  }: {
    params: { accountId: string };
    body: { placeCode: number; lastDay: string };
  }) => {
    const given = grant(now.next++, { place: placeOf(body.placeCode), lastDay: body.lastDay });
    now.staff = now.staff.map((one) =>
      one.accountId === params.accountId ? { ...one, grants: [...one.grants, given] } : one,
    );
    return given;
  },
  roleRemove: ({ params }: { params: { accountId: string; grantId: string } }) => {
    now.staff = now.staff.map((one) =>
      one.accountId === params.accountId
        ? { ...one, grants: one.grants.filter((held) => held.id !== params.grantId) }
        : one,
    );
  },
  inviteCreate: ({
    body,
  }: {
    body: { name: string; email: string; placeCode: number; lastDay: string };
  }) => {
    // The server's refusal, for a look at where the form says it (Q-579).
    if (body.email.startsWith('new')) {
      const message = 'This email is not on the allowlist. Ask the Master to add it.';
      const issues = [{ path: 'email', message }];
      throw new ApiError(422, 'IDENTITY_INVITE_NOT_ALLOWLISTED', message, { issues }, 'req_demo_1');
    }
    const { name, email, placeCode, lastDay } = body;
    const sent = invite({ id: id(now.next++), name, email, place: placeOf(placeCode), lastDay });
    now.invites = [sent, ...now.invites];
    return sent;
  },
  inviteCancel: ({ params }: { params: { inviteId: string } }) => {
    now.invites = now.invites.filter((one) => one.id !== params.inviteId);
  },
});
const client = fake.client as StaffClient & DashboardAuthClient;
const toasts = createToastQueue();
const events = createSessionEvents();
const queryClient = createQueryClient();

const router = createBrowserRouter([
  {
    element: (
      <AppRoot
        app="Staff"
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
      { index: true, element: <Navigate to="/staff" replace /> },
      {
        element: (
          <DashboardSession
            nav={[{ id: 'staff', label: 'Staff', href: '/staff', icon: <UserIcon size={20} /> }]}
            helpHref="/help"
            creditsHref="/credits"
          />
        ),
        children: [
          {
            errorElement: <RouteError />,
            children: [
              {
                path: 'staff',
                handle: { title: 'Staff' },
                element: <StaffPage about="The people whose role you give, in your own area." />,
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
            app: 'super-admin',
            appName: 'Staff',
            host: 'staff.example',
            client,
            events,
            toasts,
          }}
        >
          <StaffProvider client={client}>
            <RouterProvider router={router} />
          </StaffProvider>
        </DashboardAuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
