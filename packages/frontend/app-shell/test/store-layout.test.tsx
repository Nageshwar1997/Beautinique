import { Button } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppRoot, MAIN_ID, StoreLayout, type StoreNavItem } from '../src/index.ts';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const NAV: StoreNavItem[] = [
  { id: 'home', label: 'Home', href: '/', icon: <i /> },
  { id: 'orders', label: 'Orders', href: '/orders', icon: <i /> },
  { id: 'cart', label: 'Cart', href: '/cart', icon: <i /> },
  { id: 'account', label: 'Account', href: '/account', icon: <i /> },
];

function openStore(path: string) {
  const page = (title: string) => ({ handle: { title }, element: <h1>{title}</h1> });
  const router = createMemoryRouter(
    [
      {
        element: (
          <AppRoot
            app="Beautinique"
            motion="customer"
            wakeUrl="https://bq.example/wake"
            wake={() => Promise.resolve({ awake: true })}
            ping={false}
          >
            <StoreLayout
              nav={NAV}
              creditsHref="/credits"
              mainId={MAIN_ID}
              controls={<Button size="sm">Check delivery</Button>}
            >
              <Outlet />
            </StoreLayout>
          </AppRoot>
        ),
        children: [
          { index: true, ...page('Welcome') },
          { path: 'orders', ...page('Orders') },
          { path: 'orders/:id', ...page('One order') },
          { path: 'cart', ...page('Cart') },
          { path: 'credits', ...page('Credits') },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  return { router, ...renderUi(<RouterProvider router={router} />) };
}

const tabs = () => within(screen.getByRole('navigation', { name: 'Tabs' }));
const mark = () => document.querySelector('[data-tab-mark]');

describe('StoreLayout (03-frontend-kit ST-19, DS-5.4, D-542)', () => {
  it('has the logo, the app controls and the theme on top, the pages as tabs, and Credits below', async () => {
    openStore('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();

    const header = within(screen.getByRole('banner'));
    const logo = header.getByRole('link', { name: 'Beautinique, home' });
    expect(logo).toHaveAttribute('href', '/');
    expect(logo.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(header.getByRole('button', { name: 'Check delivery' })).toBeInTheDocument();
    expect(header.getByRole('button', { name: /theme/i })).toBeInTheDocument();
    // On a wide screen the logo is Home, so the header names the other three.
    expect(
      within(header.getByRole('navigation', { name: 'Main' }))
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Orders', 'Cart', 'Account']);

    expect(
      tabs()
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Home', '/'],
      ['Orders', '/orders'],
      ['Cart', '/cart'],
      ['Account', '/account'],
    ]);
    expect(
      within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Credits' }),
    ).toHaveAttribute('href', '/credits');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
  });

  it('marks the open tab, and a page under it; the mark glides behind it', async () => {
    const { user } = openStore('/');
    await screen.findByRole('heading', { name: 'Welcome' });
    expect(tabs().getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(mark()).toHaveStyle({ width: '25%', translate: '0% 0' });

    await user.click(tabs().getByRole('link', { name: 'Cart' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Cart' })).toBeInTheDocument();
    expect(tabs().getByRole('link', { name: 'Cart' })).toHaveAttribute('aria-current', 'page');
    expect(tabs().getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    expect(mark()).toHaveStyle({ translate: '200% 0' });
  });

  it('an order is under Orders, and never under Home', async () => {
    openStore('/orders/7');
    await screen.findByRole('heading', { name: 'One order' });
    expect(tabs().getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
    expect(tabs().getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('on a page of no tab, no tab is marked', async () => {
    openStore('/credits');
    await screen.findByRole('heading', { name: 'Credits' });
    for (const link of tabs().getAllByRole('link'))
      expect(link).not.toHaveAttribute('aria-current');
    expect(mark()).toHaveClass('opacity-0');
  });

  it('leaves room for the header and the bar, so focus is never under them (DS-8.3)', async () => {
    const { unmount } = openStore('/');
    await screen.findByRole('heading', { name: 'Welcome' });
    await waitFor(() => {
      expect(document.documentElement).toHaveClass('scroll-pt-16', 'lg:scroll-pb-0');
    });
    unmount();
    expect(document.documentElement).not.toHaveClass('scroll-pt-16');
    expect(document.documentElement).not.toHaveClass('lg:scroll-pb-0');
  });
});
