import { ApiError } from '@beautinique/frontend-api-client';
import { Badge, Link } from '@beautinique/frontend-components';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { renderUi } from '@beautinique/frontend-test-utils';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  AppRoot,
  CreditsPage,
  HelpPage,
  HelpTopic,
  MAIN_ID,
  RouteError,
  SIDEBAR_STORAGE_KEY,
  DashboardShell,
  createShellEvents,
  type ErrorReporter,
  type ShellNavItem,
  type ShellRouteHandle,
  type DashboardShellProps,
} from '../src/index.ts';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const NAV: ShellNavItem[] = [
  { id: 'home', label: 'Home', href: '/' },
  {
    id: 'people',
    label: 'People',
    children: [
      { id: 'staff', label: 'Staff', href: '/staff', permission: 'identity.staff.read' },
      { id: 'invite', label: 'Invites', href: '/invites', permission: 'identity.staff.invite' },
    ],
  },
  {
    id: 'records',
    label: 'Records',
    children: [
      { id: 'audit', label: 'Audit trail', href: '/audit', permission: 'audit.entry.read' },
    ],
  },
];

const handle = (value: ShellRouteHandle) => value;

function renderApp(
  options: {
    path?: string;
    permissions?: DashboardShellProps['permissions'];
    events?: ReturnType<typeof createShellEvents>;
    onSignOut?: () => void;
    account?: DashboardShellProps['account'];
    securityHref?: string;
    paused?: string;
    loader?: () => unknown;
    lazy?: () => Promise<{ element: React.ReactNode }>;
    reporter?: ErrorReporter;
    actions?: React.ReactNode;
    nav?: readonly ShellNavItem[];
  } = {},
) {
  const routes: RouteObject[] = [
    {
      // A first page with a loader shows nothing until it loads.
      HydrateFallback: () => null,
      element: (
        <AppRoot
          app="Master"
          motion="staff"
          wakeUrl="https://bq.example/wake"
          wake={() => Promise.resolve({ awake: true })}
          ping={false}
          {...(options.events ? { events: options.events } : {})}
          {...(options.paused ? { paused: options.paused } : {})}
          {...(options.reporter ? { reporter: options.reporter } : {})}
        />
      ),
      children: [
        {
          element: (
            <DashboardShell
              appName="Master"
              nav={options.nav ?? NAV}
              account={options.account ?? { name: 'Asha Rao', email: 'asha@example.com' }}
              helpHref="/help"
              creditsHref="/credits"
              {...(options.securityHref === undefined
                ? {}
                : { securityHref: options.securityHref })}
              onSignOut={options.onSignOut ?? (() => undefined)}
              {...(options.actions === undefined ? {} : { actions: options.actions })}
              permissions={options.permissions ?? ['identity.staff.read']}
              askWho="a Super Admin"
            />
          ),
          children: [
            {
              errorElement: <RouteError />,
              children: [
                { index: true, handle: handle({ title: 'Home' }), element: <h1>Welcome</h1> },
                {
                  path: 'staff',
                  handle: handle({ title: 'Staff', permission: 'identity.staff.read' }),
                  element: <h1>Staff</h1>,
                },
                {
                  path: 'audit',
                  handle: handle({ title: 'Audit trail', permission: 'audit.entry.read' }),
                  element: <h1>Audit trail</h1>,
                },
                {
                  path: 'broken',
                  handle: handle({ title: 'Broken' }),
                  loader: options.loader ?? (() => null),
                  element: <h1>Never</h1>,
                },
                {
                  path: 'lost',
                  handle: handle({ title: 'Lost' }),
                  ...(options.lazy === undefined ? {} : { lazy: options.lazy }),
                },
                {
                  path: 'credits',
                  handle: handle({ title: 'Credits' }),
                  element: (
                    <CreditsPage>
                      <IconCredits headingLevel={2} />
                    </CreditsPage>
                  ),
                },
                {
                  path: 'help',
                  handle: handle({ title: 'Help' }),
                  element: (
                    <HelpPage
                      appName="Master"
                      host="beautinique-master.vercel.app"
                      signInHelp={<p>Use a recovery code.</p>}
                    >
                      <HelpTopic title="Home">Your session.</HelpTopic>
                    </HelpPage>
                  ),
                },
                {
                  path: '*',
                  loader: () => {
                    // react-router's own way to say a page is not there.
                    // eslint-disable-next-line @typescript-eslint/only-throw-error
                    throw new Response('', { status: 404 });
                  },
                  element: <h1>Never</h1>,
                },
              ],
            },
          ],
        },
      ],
    },
  ];
  const router = createMemoryRouter(routes, { initialEntries: [options.path ?? '/'] });
  const view = renderUi(<RouterProvider router={router} />);
  return { ...view, router };
}

describe('AppRoot', () => {
  it('skip link first, then the page with its title, and no demo strip (D-515)', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links[0]).toHaveTextContent('Skip to content');
    expect(links[0]).toHaveAttribute('href', '#main');
    expect(screen.queryByText(/Demo store/)).not.toBeInTheDocument();
    // The title comes in an effect, a moment after the page's first paint.
    await waitFor(() => {
      expect(document.title).toBe('Home · Master');
    });
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('the header stays on top, and the page leaves it room for focus (DS-8.3)', async () => {
    const { unmount } = renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(document.querySelector('header')).toHaveClass('sticky', 'top-0', 'z-header');
    // The room comes in an effect, a moment after the first paint.
    await waitFor(() => {
      expect(document.documentElement).toHaveClass('scroll-pt-16');
    });
    unmount();
    expect(document.documentElement).not.toHaveClass('scroll-pt-16');
  });

  it('a link to a page stays in the app; a URL with its own scheme stays as it is', async () => {
    const router = createMemoryRouter(
      [
        {
          element: (
            <AppRoot
              app="Master"
              motion="staff"
              wakeUrl="https://bq.example/wake"
              wake={() => Promise.resolve({ awake: true })}
              ping={false}
            />
          ),
          children: [
            {
              path: 'setup',
              handle: handle({ title: 'Setup' }),
              element: (
                <main id="main">
                  <Link href="/staff">Staff</Link>
                  <Link href="https://example.com/terms?x=1">Terms</Link>
                  <Link href="mailto:help@example.com">Email</Link>
                  <Link href="otpauth://totp/Beautinique:asha%40example.com?secret=JBSWY3DP">
                    Authenticator
                  </Link>
                  <Link href="//cdn.example.com/a.pdf">File</Link>
                </main>
              ),
            },
          ],
        },
      ],
      { initialEntries: ['/setup'] },
    );
    renderUi(<RouterProvider router={router} />);
    const hrefOf = async (name: string) =>
      (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await hrefOf('Staff')).toBe('/staff');
    expect(await hrefOf('Terms')).toBe('https://example.com/terms?x=1');
    expect(await hrefOf('Email')).toBe('mailto:help@example.com');
    expect(await hrefOf('Authenticator')).toBe(
      'otpauth://totp/Beautinique:asha%40example.com?secret=JBSWY3DP',
    );
    expect(await hrefOf('File')).toBe('//cdn.example.com/a.pdf');
  });

  it('a new page moves focus to its h1 and says its title (DS-8.7)', async () => {
    const { user } = renderApp();
    await screen.findByRole('heading', { name: 'Welcome' });
    expect(document.activeElement).toBe(document.body);
    await user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Staff' }),
    );
    const heading = await screen.findByRole('heading', { level: 1, name: 'Staff' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(document.title).toBe('Staff · Master');
    expect(
      screen.getAllByRole('status').some((node) => node.textContent === 'Staff · Master'),
    ).toBe(true);
  });

  it('a 426 and a paused part show their banners', async () => {
    const events = createShellEvents();
    renderApp({ events, paused: 'Invites are paused right now.' });
    await screen.findByRole('heading', { name: 'Welcome' });
    expect(screen.getByText('Invites are paused right now.')).toBeInTheDocument();
    expect(screen.queryByText('A new version is available.')).not.toBeInTheDocument();
    act(() => {
      events.appOutdated();
    });
    expect(screen.getByText('A new version is available.')).toBeInTheDocument();
  });

  it('offline shows its banner, and back online takes it away', async () => {
    renderApp();
    await screen.findByRole('heading', { name: 'Welcome' });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByText("You're offline.")).toBeInTheDocument();
    online.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText("You're offline.")).not.toBeInTheDocument();
  });
});

describe('DashboardShell', () => {
  it('has the app logo and its name in the header, one link home (DS-5.9, DS-7.3)', async () => {
    renderApp();
    await screen.findByRole('heading', { name: 'Welcome' });
    const home = within(screen.getByRole('banner')).getByRole('link', {
      name: 'Beautinique Master, home',
    });
    expect(home).toHaveAttribute('href', '/');
    expect(home).toHaveTextContent('Master');
    expect(home.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it("puts the app's own header buttons before the theme, under the person's permissions (D-508)", async () => {
    renderApp({ actions: <button type="button">Alerts</button> });
    await screen.findByRole('heading', { name: 'Welcome' });
    const header = screen.getByRole('banner');
    const buttons = within(header)
      .getAllByRole('button')
      .map((button) => button.textContent);
    const alerts = buttons.indexOf('Alerts');
    expect(alerts).toBeGreaterThan(-1);
    expect(alerts).toBeLessThan(
      within(header)
        .getAllByRole('button')
        .findIndex((button) => /theme/i.test(button.getAttribute('aria-label') ?? '')),
    );
  });

  it('marks an item on its other pages too', async () => {
    renderApp({
      path: '/staff',
      nav: [{ id: 'home', label: 'Home', href: '/', under: ['/staff'] }],
    });
    await screen.findByRole('heading', { name: 'Staff' });
    expect(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Home' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  it('shows only the nav the person can open, and marks the page', async () => {
    renderApp({ path: '/staff' });
    await screen.findByRole('heading', { name: 'Staff' });
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'Staff' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(nav.queryByRole('link', { name: 'Invites' })).not.toBeInTheDocument();
    expect(nav.queryByText('Records')).not.toBeInTheDocument();
  });

  it('a page without its permission says which one and who gives it', async () => {
    renderApp({ path: '/audit' });
    expect(
      await screen.findByRole('heading', { level: 1, name: "You can't open this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText('audit.entry.read')).toBeInTheDocument();
    expect(screen.getByText(/Ask a Super Admin/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Audit trail' })).not.toBeInTheDocument();
  });

  it('folds the sidebar, keeps the choice, and names the icons', async () => {
    const first = renderApp({ path: '/staff' });
    await screen.findByRole('heading', { name: 'Staff' });
    await first.user.click(screen.getByRole('button', { name: 'Fold the sidebar' }));
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('folded');
    const sidebar = screen.getByRole('navigation', { name: 'Main' });
    expect(within(sidebar).getByRole('link', { name: 'Staff' })).toBeInTheDocument();
    await first.user.click(screen.getByRole('button', { name: 'Open the sidebar' }));
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('open');
  });

  it('says how many wait after a page’s name, folded too', async () => {
    const { user } = renderApp({
      path: '/staff',
      nav: [
        { id: 'home', label: 'Home', href: '/' },
        { id: 'staff', label: 'Staff', href: '/staff', badge: <Badge>3 to answer</Badge> },
      ],
    });
    await screen.findByRole('heading', { name: 'Staff' });
    const nav = within(screen.getByRole('navigation', { name: 'Main' }));
    expect(nav.getByRole('link', { name: 'Staff 3 to answer' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fold the sidebar' }));
    expect(nav.getByRole('link', { name: 'Staff 3 to answer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open the sidebar' }));
  });

  it('the account menu has Help, Credits and Sign out', async () => {
    const onSignOut = vi.fn();
    const { user } = renderApp({ onSignOut });
    await screen.findByRole('heading', { name: 'Welcome' });
    await user.click(screen.getByRole('button', { name: 'Account' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('asha@example.com')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Help' })).toHaveAttribute('href', '/help');
    expect(within(menu).getByRole('menuitem', { name: 'Credits' })).toHaveAttribute(
      'href',
      '/credits',
    );
    expect(within(menu).queryByRole('menuitem', { name: 'Security' })).not.toBeInTheDocument();
    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('D-504: the menu has the security page, and with no name says "Signed in as"', async () => {
    const { user } = renderApp({
      account: { email: 'asha@example.com' },
      securityHref: '/account/security',
    });
    await screen.findByRole('heading', { name: 'Welcome' });
    await user.click(screen.getByRole('button', { name: 'Account' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Signed in as')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Security' })).toHaveAttribute(
      'href',
      '/account/security',
    );
  });

  it('below lg the nav opens in a sheet and closes on a link', async () => {
    const { user } = renderApp();
    await screen.findByRole('heading', { name: 'Welcome' });
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const sheet = await screen.findByRole('dialog', { name: 'Beautinique Master' });
    await user.click(within(sheet).getByRole('link', { name: 'Staff' }));
    await screen.findByRole('heading', { level: 1, name: 'Staff' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});

describe('RouteError', () => {
  it('a failed loader shows the error map, never the error itself', async () => {
    const loader = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(503, 'SERVICE_UNAVAILABLE', 'The catalog is busy.', undefined, 'req_503'),
      )
      .mockResolvedValue(null);
    const { user } = renderApp({ path: '/broken', loader });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Busy right now, trying again' }),
    ).toBeInTheDocument();
    expect(screen.getByText('The catalog is busy.')).toBeInTheDocument();
    expect(screen.getByText('req_503')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Never' })).toBeInTheDocument();
  });

  it('an unknown path is "Not found"', async () => {
    renderApp({ path: '/nothing/here' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
  });

  it('a plain error says only "Something went wrong"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderApp({
      path: '/broken',
      loader: () => {
        throw new Error('secret stack detail');
      },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret stack detail/)).not.toBeInTheDocument();
  });

  it('a page whose own code did not come loads the app again on one press, not the same file', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const lazy = vi.fn(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );
    const { user } = renderApp({ path: '/lost', lazy });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/^This page did not load\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Inside the layout: its header and nav are there, and so is its one <main>.
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const asked = lazy.mock.calls.length;
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      reload,
    } as Partial<Location> as Location);
    await user.click(screen.getByRole('button', { name: 'Load again' }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(lazy).toHaveBeenCalledTimes(asked);
  });

  it('with `page` it is the whole page, with the <main> that "Skip to content" goes to', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const lost = (error: Error) =>
      renderUi(
        <RouterProvider
          router={createMemoryRouter([
            {
              HydrateFallback: () => null,
              element: (
                <AppRoot
                  app="Master"
                  motion="staff"
                  wakeUrl="https://bq.example/wake"
                  wake={() => Promise.resolve({ awake: true })}
                  ping={false}
                />
              ),
              children: [
                {
                  errorElement: <RouteError page />,
                  children: [{ index: true, lazy: () => Promise.reject(error) }],
                },
              ],
            },
          ])}
        />,
      );
    const { unmount } = lost(new TypeError('Failed to fetch dynamically imported module'));
    const main = await screen.findByRole('main');
    expect(main).toHaveAttribute('id', MAIN_ID);
    expect(within(main).getByRole('button', { name: 'Load again' })).toBeInTheDocument();
    unmount();
    // Every kind of error is inside it, not only this one.
    lost(new ApiError(503, 'SERVICE_UNAVAILABLE', 'The catalog is busy.', undefined, 'req_503'));
    expect(
      within(await screen.findByRole('main')).getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
  });
});

describe('RouteError and the error reporter (SR-099, D-505)', () => {
  const reporterOf = () => {
    const report = vi.fn<ErrorReporter['report']>();
    const reporter: ErrorReporter = {
      pageLoadId: 'page-load-1',
      report,
      reportViolation: vi.fn(),
      install: vi.fn(() => () => undefined),
    };
    return { reporter, report };
  };

  it('sends a page that broke, once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { reporter, report } = reporterOf();
    const broken = new Error('broke');
    renderApp({
      path: '/broken',
      reporter,
      loader: () => {
        throw broken;
      },
    });
    await screen.findByRole('heading', { level: 1, name: 'Something went wrong' });
    // The page reports in an effect, which may run just after the heading is on the page.
    await waitFor(() => {
      expect(report).toHaveBeenCalledWith(broken);
    });
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('never sends a server answer or a page that is not there', async () => {
    const { reporter, report } = reporterOf();
    renderApp({
      path: '/broken',
      reporter,
      loader: () =>
        Promise.reject(new ApiError(503, 'SERVICE_UNAVAILABLE', 'Busy.', undefined, 'req_1')),
    });
    await screen.findByRole('heading', { level: 1, name: 'Busy right now, trying again' });
    renderApp({ path: '/nothing', reporter });
    await screen.findAllByRole('heading', { level: 1, name: 'Not found' });
    expect(report).not.toHaveBeenCalled();
  });
});

describe('HelpPage (D-505, DS-8.10)', () => {
  it("the app's parts, signing in, its one address and a private report", async () => {
    renderApp({ path: '/help' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'In Master' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Home' })).toBeInTheDocument();
    expect(screen.getByText('Use a recovery code.')).toBeInTheDocument();
    expect(screen.getByText('https://beautinique-master.vercel.app')).toBeInTheDocument();
    const report = screen.getByRole('link', { name: /Report a vulnerability/ });
    expect(report).toHaveAttribute(
      'href',
      'https://github.com/Nageshwar1997/Beautinique/security/advisories/new',
    );
    expect(report).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /security\.txt/ })).toHaveAttribute(
      'href',
      '/.well-known/security.txt',
    );
  });
});

describe('CreditsPage (DS-6.15)', () => {
  it('lists the icons, the fonts and the trademark line', async () => {
    renderApp({ path: '/credits' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Credits' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fonts' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Plus Jakarta Sans' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fraunces' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'SIL Open Font License 1.1' })).toHaveLength(2);
    expect(
      screen.getByText('Brand names and logos are trademarks of their owners.'),
    ).toBeInTheDocument();
  });
});
