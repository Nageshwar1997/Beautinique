import { ApiError, type UiError, type UiErrorKind } from '@beautinique/frontend-api-client';
import { UiProvider } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ERROR_TITLES,
  ErrorState,
  NotFoundState,
  OfflineBanner,
  PageNotLoaded,
  PausedBanner,
  PermissionDenied,
  ReadProblem,
  RefCopy,
  UpdateBanner,
} from '../src/index.ts';

const ui = (node: ReactNode) => renderUi(<UiProvider motion="staff">{node}</UiProvider>);

const error = (kind: UiErrorKind, extra: Partial<UiError> = {}): UiError => ({
  kind,
  message: 'The server said this.',
  requestId: 'req_123',
  fieldErrors: {},
  retryAfterSeconds: undefined,
  canRetry: false,
  ...extra,
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PageNotLoaded: "Load again"', () => {
  const PAGE = 'http://localhost:3000/assets/page-1.js';
  const SHARED = 'http://localhost:3000/assets/shared-2.js';
  const STYLES = 'http://localhost:3000/assets/index-3.css';

  /** The page with the links that the build and the page as it opened have put in the head. */
  function open(fetchFile: (href: string) => Promise<Response>) {
    document.head.innerHTML = `
      <link rel="icon" href="/favicon.svg">
      <link rel="stylesheet" href="${STYLES}">
      <link rel="modulepreload" href="${PAGE}">
      <link rel="modulepreload" href="${SHARED}">`;
    const asked = vi.fn<(href: string, init?: RequestInit) => Promise<Response>>((href) =>
      fetchFile(href),
    );
    const reload = vi.fn();
    vi.stubGlobal('fetch', asked);
    vi.stubGlobal('location', { reload });
    return { asked, reload, ...ui(<PageNotLoaded />) };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = '';
  });

  it('asks for each file of the page past the cache, then loads the app, also when one fails', async () => {
    const shared = Promise.withResolvers<Response>();
    const { asked, reload, user } = open((href) =>
      href === PAGE
        ? Promise.reject(new TypeError('Failed to fetch'))
        : href === SHARED
          ? shared.promise
          : Promise.resolve(new Response('')),
    );
    await user.click(screen.getByRole('button', { name: 'Load again' }));
    expect(asked.mock.calls).toEqual(
      [STYLES, PAGE, SHARED].map((href) => [href, { cache: 'reload' }]),
    );
    expect(reload).not.toHaveBeenCalled();
    // A second press while they come asks for nothing more.
    await user.click(screen.getByRole('button', { name: /Load again/ }));
    expect(asked).toHaveBeenCalledTimes(3);
    shared.resolve(new Response('export {}'));
    await waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
  });

  it('loads the app after 5 seconds when a file never comes', async () => {
    vi.useFakeTimers();
    const { reload } = open(() => new Promise(() => undefined));
    fireEvent.click(screen.getByRole('button', { name: 'Load again' }));
    await act(() => vi.advanceTimersByTimeAsync(4999));
    expect(reload).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('ErrorState (DS-6.6, AC-FRONTEND-KIT-8)', () => {
  it.each(Object.keys(ERROR_TITLES) as UiErrorKind[])(
    '%s: the title, the server message and the Ref',
    (kind) => {
      ui(<ErrorState error={error(kind)} />);
      expect(
        screen.getByRole('heading', { level: 2, name: ERROR_TITLES[kind] }),
      ).toBeInTheDocument();
      expect(screen.getByText('The server said this.')).toBeInTheDocument();
      expect(screen.getByText('req_123')).toBeInTheDocument();
    },
  );

  it('offers "Try again" only where repeating is safe', async () => {
    const onRetry = vi.fn();
    const { rerender, user } = ui(<ErrorState error={error('timeout')} onRetry={onRetry} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    rerender(
      <UiProvider motion="staff">
        <ErrorState
          error={error('timeout', { canRetry: true })}
          onRetry={onRetry}
          headingLevel={1}
        />
      </UiProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('a 409 shows the latest', async () => {
    const onRetry = vi.fn();
    const { user } = ui(<ErrorState error={error('conflict')} onRetry={onRetry} />);
    await user.click(screen.getByRole('button', { name: 'Show the latest' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('a 429 counts down, the button waits, and the end is said once', () => {
    vi.useFakeTimers();
    ui(
      <ErrorState
        error={error('rate-limited', { canRetry: true, retryAfterSeconds: 65 })}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByRole('button', { name: 'Try again in 1:05' })).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.getByRole('button', { name: 'Try again in 0:59' })).toBeDisabled();
    expect(screen.queryByText('You can try again now.')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.getByText('You can try again now.')).toBeInTheDocument();
  });

  it('a 426 reloads the page', async () => {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      reload,
    } as Partial<Location> as Location);
    const { user } = ui(<ErrorState error={error('outdated', { requestId: undefined })} />);
    expect(screen.queryByText(/Ref:/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('ReadProblem (DS-6.4, DS-6.11)', () => {
  const route = undefined;
  const read = (isError: boolean, isLoadingError: boolean, refetch = vi.fn()) => ({
    isError,
    isLoadingError,
    error: isError
      ? new ApiError(503, 'SERVICE_UNAVAILABLE', 'It is asleep.', null, 'req_1')
      : null,
    refetch,
  });

  it('says nothing while the read is well', () => {
    ui(<ReadProblem page={read(false, false)} route={route} what="The settings" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why the first read failed, and tries again', async () => {
    const page = read(true, true);
    const { user } = ui(<ReadProblem page={page} route={route} what="The settings" />);
    expect(screen.getByText('The settings did not load')).toBeInTheDocument();
    expect(screen.getByText('It is asleep.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(page.refetch).toHaveBeenCalledOnce();
  });

  it('says that what is there is from before when a later read failed', () => {
    ui(<ReadProblem page={read(true, false)} route={route} what="The settings" />);
    expect(screen.getByText('The settings did not load again')).toBeInTheDocument();
    expect(screen.getByText('What you see is from before. It is asleep.')).toBeInTheDocument();
  });
});

describe('RefCopy', () => {
  it('copies the Ref and says so', async () => {
    const { user } = ui(<RefCopy requestId="req_9" />);
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await user.click(screen.getByRole('button', { name: 'Copy Ref' }));
    expect(writeText).toHaveBeenCalledWith('req_9');
    expect(await screen.findByRole('button', { name: 'Ref copied' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ref copied');
  });

  it('selects the Ref when the clipboard is blocked', async () => {
    const { user } = ui(<RefCopy requestId="req_9" />);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    await user.click(screen.getByRole('button', { name: 'Copy Ref' }));
    expect(await screen.findByText('Ref selected. Copy it.')).toBeInTheDocument();
    expect(window.getSelection()?.toString()).toBe('req_9');
  });
});

describe('PermissionDenied and NotFoundState', () => {
  it('names the permission and who gives it', () => {
    ui(<PermissionDenied permission="audit.entry.read" askWho="a Super Admin" />);
    expect(
      screen.getByRole('heading', { level: 1, name: "You can't open this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText('audit.entry.read')).toBeInTheDocument();
    expect(screen.getByText(/Ask a Super Admin to give it to you./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/');
  });

  it('without a permission name it still says what to do', () => {
    ui(<PermissionDenied headingLevel={2} />);
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
    expect(screen.getByText(/Ask an admin of this app/)).toBeInTheDocument();
  });

  it('the whole page: the big 404 of empty compacts, the way home, and back only with a page behind', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    const first = ui(<NotFoundState homeHref="/home" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByText('Error 404')).toBeInTheDocument();
    const art = document.querySelector('[data-error-code="404"]');
    expect(art).toHaveAttribute('aria-hidden', 'true');
    expect(art?.querySelectorAll('[data-compact="empty"]')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/home');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
    first.unmount();

    // React Router numbers the visit's pages; a page behind this one can be gone back to.
    window.history.replaceState({ idx: 1 }, '');
    const { user } = ui(<NotFoundState />);
    await user.click(screen.getByRole('button', { name: 'Go back' }));
    expect(back).toHaveBeenCalledOnce();
    window.history.replaceState(null, '');
  });

  it('a page that broke: "Oops" with a cracked compact, the server words and the Ref', () => {
    ui(
      <ErrorState
        error={error('unknown', { canRetry: true })}
        headingLevel={1}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    const art = document.querySelector('[data-error-code="Oops"]');
    expect(art?.querySelectorAll('[data-compact="cracked"]')).toHaveLength(1);
    expect(screen.getByText('The server said this.')).toBeInTheDocument();
    expect(screen.getByText('req_123')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('with reduced motion the art stands still (DS-4.12)', () => {
    const moving = ui(<NotFoundState />);
    expect(document.querySelector('[data-error-code]')?.getAttribute('style')).toMatch(/opacity/);
    moving.unmount();
    document.documentElement.dataset.motion = 'reduce';
    try {
      ui(<NotFoundState />);
      expect(document.querySelector('[data-error-code]')?.getAttribute('style') ?? '').not.toMatch(
        /opacity|transform/,
      );
    } finally {
      delete document.documentElement.dataset.motion;
    }
  });

  it('"Not found" says nothing more', () => {
    ui(<NotFoundState headingLevel={2} homeHref="/home" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Home' })).toHaveAttribute('href', '/home');
  });
});

describe('the banners (DS-6.7, DS-6.8)', () => {
  it('each says what it is, and the update reloads', async () => {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      reload,
    } as Partial<Location> as Location);
    const { user } = ui(
      <>
        <UpdateBanner />
        <PausedBanner>Checkout is paused right now. Your cart is saved.</PausedBanner>
        <OfflineBanner />
      </>,
    );
    expect(screen.getByText('A new version is available.')).toBeInTheDocument();
    expect(
      screen.getByText('Checkout is paused right now. Your cart is saved.'),
    ).toBeInTheDocument();
    expect(screen.getByText("You're offline.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
