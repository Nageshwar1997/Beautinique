import { createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import {
  AUTH_PATHS,
  DASHBOARD_APP_ROUTES,
  SIGN_UP_ROUTES,
  createSessionEvents,
  DASHBOARD_AUTH_ROUTES,
  DashboardAuthProvider,
  type DashboardAuthClient,
} from '@beautinique/frontend-auth-ui';
import { createToastQueue } from '@beautinique/frontend-components';
import { INBOX_PERMISSION, INBOX_ROUTES } from '@beautinique/frontend-inbox';
import { renderUi } from '@beautinique/frontend-test-utils';
import { fakeApiClient } from '@beautinique/frontend-test-utils/fake-client';
import {
  catalogPermissions,
  DATA_NOTICE_VERSIONS,
  identityPermissions,
} from '@beautinique/shared-contracts';
import { screen, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { RouterProvider, createMemoryRouter, type RouteObject } from 'react-router';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { APP, APP_NAME, HOST } from '../src/app.ts';
import {
  ONBOARDING_ROUTES,
  SELLER_ROUTES,
  STORE_ROUTES,
  STORE_STAFF_ROUTES,
} from '../src/client.ts';
import { DataNotice, SECTIONS } from '../src/data-notice.tsx';
import { Home, HomeView, NAV, SellerHelp, SellerSession } from '../src/pages.tsx';
import { SELLER_PITCH } from '../src/pitch.tsx';
import { sellerRoutes } from '../src/routes.tsx';
import { useSellerClient } from '../src/seller.tsx';
import { SellerSignUp } from '../src/sign-up.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

function renderAt(element: React.ReactElement) {
  const router = createMemoryRouter([{ path: '*', element }]);
  return renderUi(<RouterProvider router={router} />);
}

const reporter: ErrorReporter = {
  pageLoadId: 'page-load-0001',
  report: vi.fn(),
  reportViolation: vi.fn(),
  install: vi.fn(() => () => undefined),
};

const routes = () =>
  sellerRoutes({
    wakeUrl: 'http://127.0.0.1:8000/wake',
    shellEvents: createShellEvents(),
    reporter,
    toasts: createToastQueue(),
    clock: { now: () => new Date('2026-12-29T06:30:00.000Z') },
  });

/** The routes outside the session, and the session's own with the pages inside it. */
function partsOf(all: RouteObject[]) {
  const outside = all[0]?.children?.[0]?.children ?? [];
  const session = outside.find((route) => route.path === undefined && route.lazy);
  const pages: RouteObject[] = session?.children?.[0]?.children ?? [];
  return { outside, session, pages };
}

const handleOf = (route: RouteObject | undefined) =>
  route?.handle as { title?: string; permission?: string } | undefined;
const titleOf = (route: RouteObject | undefined) => handleOf(route)?.title;
const permissionOf = (route: RouteObject) => handleOf(route)?.permission;

const lazyOf = async (route: RouteObject | undefined) =>
  typeof route?.lazy === 'function' ? (await route.lazy()).Component : undefined;

describe('Seller (17-app-seller ST-1, D-551)', () => {
  it('is the seller app at its one address', () => {
    expect([APP, APP_NAME, HOST]).toEqual(['seller', 'Seller', 'beautinique-seller.vercel.app']);
  });

  it("calls the sign-in, session, application, store, staff and own inbox routes and logs' client errors, all open to Seller", () => {
    expect(SELLER_ROUTES).toEqual({
      ...DASHBOARD_APP_ROUTES,
      ...ONBOARDING_ROUTES,
      ...STORE_ROUTES,
      ...STORE_STAFF_ROUTES,
      ...INBOX_ROUTES,
    });
    for (const route of Object.values({ ...SELLER_ROUTES, ...SIGN_UP_ROUTES })) {
      expect(route.apps, route.id).toContain('seller');
    }
  });

  it('the nav has Home, the staff of the store, the Inbox and Security (D-551, D-553, D-554)', () => {
    expect(NAV.map((item) => [item.label, item.href, item.permission])).toEqual([
      ['Home', '/', undefined],
      ['Staff', '/staff', identityPermissions.storeStaffRead.name],
      ['Inbox', '/inbox', INBOX_PERMISSION],
      ['Security', AUTH_PATHS.security, undefined],
    ]);
  });

  it("Home says who is signed in and when the session ends in India's time, and leads to Security", async () => {
    renderAt(
      <HomeView session={{ email: 'asha@example.com', endsAt: '2026-12-29T18:45:00.000Z' }} />,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(screen.getByText('asha@example.com')).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Your session' });
    // 00:15 of the next day there.
    expect(card).toHaveTextContent(/It ends by 30 Dec 2026, 12:15\sam at the latest/i);
    expect(within(card).getByRole('link', { name: 'Security' })).toHaveAttribute(
      'href',
      AUTH_PATHS.security,
    );
  });

  it('Help names each part of the nav, the Data notice, the way back in and the one address', async () => {
    renderAt(
      <DashboardAuthProvider
        config={{
          app: APP,
          appName: APP_NAME,
          host: HOST,
          client: fakeApiClient(DASHBOARD_AUTH_ROUTES).client as DashboardAuthClient,
          events: createSessionEvents(),
          toasts: createToastQueue(),
        }}
      >
        <SellerHelp />
      </DashboardAuthProvider>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    for (const item of NAV) {
      expect(screen.getByRole('heading', { level: 3, name: item.label })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Data notice' })).toHaveAttribute(
      'href',
      AUTH_PATHS.dataNotice,
    );
    expect(screen.getByText(/Ask Beautinique to reset your authenticator/)).toBeInTheDocument();
    expect(screen.getByText(`https://${HOST}`)).toBeInTheDocument();
  });

  it('the sign-in pitch has a headline and three points', () => {
    expect(SELLER_PITCH.headline).toBe('Sell beauty that people can trust.');
    expect(SELLER_PITCH.points.map((point) => point.title)).toEqual([
      'Checked once, trusted after',
      'You make it, we move it',
      'Every rupee explained',
    ]);
  });

  it('every page in the session has a title and its permission, and the nav points at pages that exist', () => {
    const { pages } = partsOf(routes());
    const pathOf = (page: RouteObject) =>
      page.index ? '/' : (page.path ?? '').replace(/^(?!\/)/, '/');
    const OWNER = catalogPermissions.applicationManage.name;
    expect(pages.map((page) => [pathOf(page), titleOf(page), permissionOf(page)])).toEqual([
      ['/', 'Home', undefined],
      ['/application/business', 'Business', OWNER],
      ['/application/brand', 'Brand', OWNER],
      ['/application/gst', 'GST', OWNER],
      ['/application/contacts', 'Contacts for customers', OWNER],
      ['/application/agreement', 'Agreement', OWNER],
      ['/application/review', 'Your application', OWNER],
      ['/states/:stateCode', 'One more state', OWNER],
      ['/store/contacts', 'Who customers reach', catalogPermissions.storeContactsChange.name],
      ['/staff', 'Staff', identityPermissions.storeStaffRead.name],
      ['/inbox', 'Inbox', INBOX_PERMISSION],
      [AUTH_PATHS.security, 'Security', undefined],
      ['/help', 'Help', undefined],
      ['/credits', 'Credits', undefined],
      ['/*', 'Not found', undefined],
    ]);
    for (const item of NAV) expect(pages.map(pathOf), item.label).toContain(item.href);
  });

  it('the pages load as chunks of their own, with a spinner on the first load', async () => {
    const all = routes();
    const { outside, session, pages } = partsOf(all);
    expect(await lazyOf(session)).toBe(SellerSession);
    expect(await lazyOf(pages.find((page) => page.index))).toBe(Home);
    expect(await lazyOf(pages.find((page) => page.path === 'help'))).toBe(SellerHelp);
    const signUp = outside.find((page) => page.path === AUTH_PATHS.signUp);
    expect([titleOf(signUp), await lazyOf(signUp)]).toEqual(['Create your account', SellerSignUp]);
    const notice = outside.find((page) => page.path === AUTH_PATHS.dataNotice);
    expect([titleOf(notice), await lazyOf(notice)]).toEqual(['Data notice', DataNotice]);
    const Loading = all[0]?.HydrateFallback;
    expect(Loading).toBeDefined();
    if (Loading) renderUi(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading Seller');
  });

  it("the client is there only inside Seller's provider", () => {
    const Lost = () => {
      useSellerClient();
      return null;
    };
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderUi(<Lost />)).toThrow("Seller's pages work only inside SellerProvider.");
    quiet.mockRestore();
  });
});

describe('The Data notice of the sellers (D-255, D-551 rule 4, CL-089)', () => {
  it('names its version, its date and that no licensed lawyer has checked it', async () => {
    renderAt(<DataNotice />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Data notice' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Version ${DATA_NOTICE_VERSIONS.seller}, 31 Dec 2026`),
    ).toBeInTheDocument();
    expect(screen.getByText('DUMMY')).toBeInTheDocument();
    expect(screen.getByText('No licensed lawyer has checked this text yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your account' })).toHaveAttribute(
      'href',
      AUTH_PATHS.signUp,
    );
  });

  it('has every part of docs/COMPLIANCE.md §14.2, each with a link to it at the top', async () => {
    renderAt(<DataNotice />);
    const contents = await screen.findByRole('navigation', { name: 'In this notice' });
    // Its 16 parts, the business's own (D-552 rule 7) and that of a store's staff (D-554 rule 6).
    expect(SECTIONS).toHaveLength(18);
    const links = within(contents).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(SECTIONS.map(({ title }) => title));
    SECTIONS.forEach(({ title }, index) => {
      const heading = screen.getByRole('heading', {
        level: 2,
        name: `${String(index + 1)}. ${title}`,
      });
      expect(links[index], title).toHaveAttribute('href', `#${heading.id}`);
    });
  });

  it('says how to take the consent back, how to complain and how soon we answer (CL-089, CL-091)', async () => {
    renderAt(<DataNotice />);
    const part = async (title: string) =>
      screen.findByRole('region', { name: new RegExp(`^\\d+\\. ${title}$`) });
    expect(await part('If you change your mind')).toHaveTextContent('take your consent back');
    expect(await part('Contact and complaints')).toHaveTextContent(
      'Data Protection Board of India',
    );
    expect(await part('Your rights')).toHaveTextContent('within 90 days');
    expect(await part('Children')).toHaveTextContent('18 or older');
    expect(await part('For how long')).toHaveTextContent('180 days');
  });

  it("D-554 rule 6: tells a store's staff who sees what, and how each of them signs in", async () => {
    renderAt(<DataNotice />);
    const part = async (title: string) =>
      screen.findByRole('region', { name: new RegExp(`^\\d+\\. ${title}$`) });
    expect(await part('The staff of a store')).toHaveTextContent(
      'The Account Owner of the store sees your name, your email, your role with its days, and whether you have an authenticator app.',
    );
    expect(await part('For how long')).toHaveTextContent('Your account stays 30 days');
    const safe = await part('How it is kept safe');
    expect(safe).toHaveTextContent('Other staff need a code from their email in a new browser');
    expect(safe).not.toHaveTextContent('every sign-in needs');
  });
});
