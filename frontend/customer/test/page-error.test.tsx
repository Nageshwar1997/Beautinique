import { AppRoot, createShellEvents, type ErrorReporter } from '@beautinique/frontend-app-shell';
import { renderUi } from '@beautinique/frontend-test-utils';
import { screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { Outlet, RouterProvider, createMemoryRouter, type IndexRouteObject } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { PageError } from '../src/page-error.tsx';

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(page: IndexRouteObject) {
  const report = vi.fn();
  const reporter: ErrorReporter = {
    pageLoadId: 'page-load-0001',
    report,
    reportViolation: vi.fn(),
    install: vi.fn(() => () => undefined),
  };
  const router = createMemoryRouter([
    {
      element: (
        <AppRoot
          app="Beautinique"
          motion="customer"
          wakeUrl="http://127.0.0.1:8000/wake"
          events={createShellEvents()}
          reporter={reporter}
        >
          <Outlet />
        </AppRoot>
      ),
      children: [{ errorElement: <PageError />, children: [page] }],
    },
  ]);
  return { report, ...renderUi(<RouterProvider router={router} />) };
}

describe('a page that did not open (D-542 rule 1)', () => {
  it('says so in place of the page, tells the reporter, and loads the store again', async () => {
    const lost = new TypeError('Failed to fetch dynamically imported module');
    const { report, user } = open({ index: true, lazy: () => Promise.reject(lost) });
    expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.getByText(/This page did not load/)).toBeVisible();
    await waitFor(() => {
      expect(report).toHaveBeenCalledWith(lost);
    });

    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    await user.click(screen.getByRole('button', { name: 'Load again' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('a page that is not there is "Not found", and no error of ours', async () => {
    const { report } = open({
      index: true,
      loader: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- how a loader says 404
        throw new Response(null, { status: 404 });
      },
      element: <p>Never</p>,
    });
    expect(await screen.findByRole('heading', { level: 1, name: /not found/i })).toBeVisible();
    expect(report).not.toHaveBeenCalled();
  });
});
