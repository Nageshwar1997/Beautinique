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
import { UserIcon } from '@beautinique/frontend-icons';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient, type FakeReply } from '@beautinique/frontend-test-utils/fake-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { expect } from 'vitest';

import {
  STAFF_ROUTES,
  StaffPage,
  StaffProvider,
  type StaffClient,
  type StaffPageProps,
} from '../src/index.ts';
import { APPOINTER, FRESH, MASTER_GIVES, OWNER_ID, PLACES, asha, owner, page } from './fixtures.ts';

// The Staff page on a client whose routes answer from the test, inside the real staff shell. By
// default whoever looks gives every role everywhere, as Master does.

const ROUTES = { ...DASHBOARD_AUTH_ROUTES, ...STAFF_ROUTES };
export type RouteName = keyof typeof ROUTES;
export type Replies = Partial<Record<RouteName, FakeReply>>;

/** An answer of the API that failed, as the client throws it. */
export function apiError(status: number, code: string, message: string, details: unknown = null) {
  return new ApiError(status, code, message, details, 'req_test_1');
}
export const fails = (error: Error) => () => Promise.reject(error);
/** No answer came: the change may have been made all the same. */
export const lost = apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.');

export interface OpenOptions {
  path?: string;
  permissions?: readonly string[];
  /** Until when the last code counts as fresh; `null` asks for one before a step-up action. */
  stepUpUntil?: string | null;
  /** The page as an app has it. @default the page as it is */
  props?: Partial<StaffPageProps>;
  /** The app's own reads that a change makes old. */
  alsoRead?: readonly (readonly unknown[])[];
}

/** The Staff page signed in at `/staff`, with Asha Patil and the person who looks. */
export function openStaff(replies: Replies = {}, options: OpenOptions = {}) {
  const fake = fakeApiClient(ROUTES, {
    currentSession: () => ({
      accountId: OWNER_ID,
      email: 'owner@example.com',
      app: 'super-admin',
      permissions: options.permissions ?? APPOINTER,
      stepUpUntil: options.stepUpUntil === undefined ? FRESH : options.stepUpUntil,
      idleExpiresAt: '2099-01-01T00:30:00.000Z',
      endsAt: '2099-01-01T12:00:00.000Z',
    }),
    staff: () => page(asha(), owner),
    givenRoles: () => MASTER_GIVES,
    ...PLACES,
    ...replies,
  });
  const client = fake.client as StaffClient & DashboardAuthClient;
  const toasts = createToastQueue();
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app="Staff"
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
                  { id: 'staff', label: 'Staff', href: '/staff', icon: <UserIcon size={20} /> },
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
                    path: 'staff',
                    handle: { title: 'Staff' },
                    element: <StaffPage about="Who works here." {...options.props} />,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [options.path ?? '/staff'] },
  );
  const queryClient = createQueryClient();
  const { user } = renderUi(
    <QueryClientProvider client={queryClient}>
      <DashboardAuthProvider
        config={{
          app: 'super-admin',
          appName: 'Staff',
          host: 'staff.example',
          client,
          events: createSessionEvents(),
          toasts,
        }}
      >
        <StaffProvider
          client={client}
          {...(options.alsoRead === undefined ? {} : { alsoRead: options.alsoRead })}
        >
          <RouterProvider router={router} />
        </StaffProvider>
      </DashboardAuthProvider>
    </QueryClientProvider>,
  );
  return {
    fake,
    user,
    router,
    queryClient,
    /** Reads a route again behind the page, as coming back to the tab does. */
    readAgain: (name: RouteName) =>
      act(() => queryClient.invalidateQueries({ queryKey: client[name].routeKey })),
    where: () => `${router.state.location.pathname}${router.state.location.search}`,
  };
}
export type App = ReturnType<typeof openStaff>;

export const card = async (name: string) => within(await screen.findByRole('region', { name }));

/** Types into a combo box and takes the option. */
export async function choose(
  app: App,
  scope: Pick<typeof screen, 'findByRole'>,
  name: RegExp,
  option: string,
) {
  const box = await scope.findByRole('combobox', { name });
  await waitFor(() => {
    expect(box).toBeEnabled();
  });
  await app.user.type(box, option.slice(0, 3));
  await app.user.click(await screen.findByRole('option', { name: option }));
}

/** Whoever says the words on a button finds it: its name has them as they stand (WCAG 2.5.3). */
export function expectButtonsNamedAsWritten(scope: Pick<typeof screen, 'getAllByRole'>) {
  for (const button of scope.getAllByRole('button')) {
    const label = button.getAttribute('aria-label');
    if (label !== null) expect(label).toContain(button.textContent);
  }
}
