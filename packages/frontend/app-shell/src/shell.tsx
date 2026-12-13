import { ApiError, PASSING_ERROR_KINDS, toUiError } from '@beautinique/frontend-api-client';
import {
  PermissionsProvider,
  usePermissions,
  type PermissionName,
} from '@beautinique/frontend-authz';
import { UiProvider } from '@beautinique/frontend-components';
import type { MotionFamily } from '@beautinique/frontend-styles';
import type { Clock } from '@beautinique/shared-clock';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  Outlet,
  isRouteErrorResponse,
  useHref,
  useLocation,
  useMatches,
  useNavigate,
  useRouteError,
} from 'react-router';

import { ActivityProvider } from './activity.tsx';
import type { ErrorReporter } from './error-reporter.ts';
import { OfflineBanner, PausedBanner, UpdateBanner } from './banners.tsx';
import { ErrorState, NotFoundState, PermissionDenied } from './errors.tsx';
import type { ShellEvents } from './events.ts';
import { pageTitle, routePermissions } from './handle.ts';
import { IdleWatcher, type IdleWatcherProps } from './idle.tsx';
import { useOnline } from './online.ts';
import { StaffLayout, type StaffLayoutProps } from './staff-layout.tsx';
import { WakeGate, type WakeGateProps } from './wake.tsx';

/** The `id` of every page's `<main>`: "Skip to content" goes there, and so does focus. */
export const MAIN_ID = 'main';

/** A URL with its own scheme, such as `https:`, `mailto:` or `otpauth:`, or one that starts with `//`. */
const OWN_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/**
 * react-router's `useHref` for react-aria's links: a path of the app goes under its base, and a
 * URL of its own (another site, an email, an authenticator app) stays as it is.
 */
function useAppHref(href: string): string {
  const routed = useHref(href);
  return OWN_URL.test(href) ? href : routed;
}

/** D-145 rule 1, DS-9.14: on top of every app, the wake screen too; it never closes. */
export function DemoStrip() {
  return (
    <p className="bg-surface-inverse px-gutter py-1.5 text-center text-xs font-medium text-foreground-inverse">
      Demo store: no real sales, payments or deliveries.
    </p>
  );
}

/** The first thing a keyboard reaches on every page (docs/DESIGN.md DS-8.4). */
export function SkipLink() {
  return (
    <a
      href={`#${MAIN_ID}`}
      className="sr-only rounded-md bg-surface px-4 py-2 font-medium text-foreground shadow-lg focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-tooltip focus-visible:focus-ring"
    >
      Skip to content
    </a>
  );
}

const noSubscribe = () => () => undefined;

const ReporterContext = createContext<ErrorReporter | undefined>(undefined);

/** The app's error reporter of `AppRoot`, if it gave one (SR-099). */
export function useErrorReporter(): ErrorReporter | undefined {
  return useContext(ReporterContext);
}

/** After a new page, focus is checked again this late, while overlays close. */
const FOCUS_AGAIN_MS = [150, 400, 800] as const;

/**
 * The tab's title "<Page> · <App>" from the routes, and on every new page focus on its `h1`, with
 * the title read out (docs/DESIGN.md DS-8.7). Not on the first load, and not when only the query
 * changes (a list's filters live in the URL).
 */
export function RouteAnnouncer({ app }: { app: string }) {
  const title = pageTitle(useMatches(), app);
  const { pathname } = useLocation();
  const [said, setSaid] = useState('');
  // The page on screen: the first load is not a new page, and React's second run is not either.
  const shown = useRef(pathname);
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    let tookOver = false;
    const focusPage = (always: boolean) => {
      const main = document.getElementById(MAIN_ID);
      const target = main?.querySelector('h1') ?? main;
      if (tookOver || !target || document.activeElement === target) return;
      if (!always && main?.contains(document.activeElement)) return;
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus();
    };
    const frame = window.requestAnimationFrame(() => {
      focusPage(true);
      setSaid(document.title);
    });
    // A menu or a sheet that led here gives focus back to its button as it closes, after the page
    // is up: then focus goes to the page again, until the person acts.
    const later = FOCUS_AGAIN_MS.map((ms) =>
      window.setTimeout(() => {
        focusPage(false);
      }, ms),
    );
    const onAct = () => {
      tookOver = true;
    };
    document.addEventListener('keydown', onAct, true);
    document.addEventListener('pointerdown', onAct, true);
    return () => {
      window.cancelAnimationFrame(frame);
      for (const timer of later) window.clearTimeout(timer);
      document.removeEventListener('keydown', onAct, true);
      document.removeEventListener('pointerdown', onAct, true);
    };
  }, [pathname]);
  return (
    <p role="status" className="sr-only">
      {said}
    </p>
  );
}

export interface AppRootProps {
  /** The app's name: "Master", in the tab's title, the header and the wake screen. */
  app: string;
  /** How much the components move (docs/DESIGN.md §4). */
  motion: MotionFamily;
  /** Render's `/wake` (SR-089). */
  wakeUrl: string;
  /** The store the API client tells (426, a sleeping server). */
  events?: ShellEvents;
  /**
   * The app's error reporter (SR-099, D-505), made and installed before the first render; the
   * route's error boundary sends what a page failed with through it.
   */
  reporter?: ErrorReporter;
  /** The demo strip (D-145); off only on the real business (D-026). @default true */
  demo?: boolean;
  /** A kill switch's message from the server (DS-6.7). */
  paused?: ReactNode;
  wakeTiming?: WakeGateProps['timing'];
  ping?: WakeGateProps['ping'];
  wake?: WakeGateProps['wake'];
  /**
   * The server's time on this device: the API client's `serverClockOf(client)` (D-507), so the idle
   * warning and the sign-out follow the server, not a device clock that is ahead or behind.
   * @default the device's clock
   */
  clock?: Clock;
  /** The routes under it. @default <Outlet /> */
  children?: ReactNode;
}

/**
 * The root route's element of every app: the providers, "Skip to content", the demo strip, the
 * wake screen, the banners, and the title and focus of each page. Sign-in and the signed-in layout
 * are routes under it.
 */
export function AppRoot({
  app,
  motion,
  wakeUrl,
  events,
  reporter,
  demo = true,
  paused,
  wakeTiming,
  ping,
  wake,
  clock,
  children,
}: AppRootProps) {
  const navigate = useNavigate();
  const outdated = useSyncExternalStore(
    events?.subscribe ?? noSubscribe,
    () => events?.snapshot().outdated ?? false,
    () => false,
  );
  const online = useOnline();
  const strip = demo ? <DemoStrip /> : null;
  return (
    <UiProvider
      motion={motion}
      navigate={(path) => {
        void navigate(path);
      }}
      useHref={useAppHref}
    >
      <ActivityProvider {...(clock ? { clock } : {})}>
        <SkipLink />
        {strip}
        <WakeGate
          url={wakeUrl}
          appName={app}
          top={strip}
          {...(events ? { events } : {})}
          {...(wakeTiming ? { timing: wakeTiming } : {})}
          {...(ping === undefined ? {} : { ping })}
          {...(wake ? { wake } : {})}
        >
          <div role="status">
            {outdated ? <UpdateBanner /> : null}
            {paused === undefined ? null : <PausedBanner>{paused}</PausedBanner>}
            {online ? null : <OfflineBanner />}
          </div>
          <RouteAnnouncer app={app} />
          <ReporterContext.Provider value={reporter}>
            {children ?? <Outlet />}
          </ReporterContext.Provider>
        </WakeGate>
      </ActivityProvider>
    </UiProvider>
  );
}

/** A route's permission, checked before its page shows; the server decides on every call. */
function RouteGuard({ askWho, children }: { askWho?: string; children: ReactNode }) {
  const check = usePermissions();
  const missing = routePermissions(useMatches()).find((permission) => !check.can(permission));
  if (missing === undefined) return <>{children}</>;
  return <PermissionDenied permission={missing} {...(askWho ? { askWho } : {})} />;
}

export interface StaffShellProps extends Omit<StaffLayoutProps, 'mainId' | 'children'> {
  /** The person's permissions in this app, from the session route (kept only in memory). */
  permissions: Iterable<PermissionName>;
  /** The idle warning (DS-6.10), once the session route gives its end time. */
  idle?: IdleWatcherProps;
  /** Who gives a missing permission, on PermissionDenied. */
  askWho?: string;
  /** The pages. @default <Outlet /> */
  children?: ReactNode;
}

/** The signed-in layout route of a staff app: permissions, header, sidebar, guard and idle. */
export function StaffShell({ permissions, idle, askWho, children, ...layout }: StaffShellProps) {
  return (
    <PermissionsProvider permissions={permissions}>
      <StaffLayout {...layout} mainId={MAIN_ID}>
        <RouteGuard {...(askWho ? { askWho } : {})}>{children ?? <Outlet />}</RouteGuard>
      </StaffLayout>
      {idle ? <IdleWatcher {...idle} /> : null}
    </PermissionsProvider>
  );
}

/**
 * The `errorElement` of a pathless route around the pages of a layout, so the header and the nav
 * stay: a page that failed to load shows the error map (DS-6.6), and a 404 response shows
 * "Not found". Never the error's own text.
 */
export function RouteError() {
  const error = useRouteError();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const reporter = useErrorReporter();
  useEffect(() => {
    // A server's answer is in the server's own logs; a page that broke is not, so it is sent.
    if (!(error instanceof ApiError) && !isRouteErrorResponse(error)) reporter?.report(error);
  }, [error, reporter]);
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundState />;
  // A loader only reads, so trying again is safe wherever the error can pass.
  const ui = toUiError(error);
  return (
    <ErrorState
      error={{ ...ui, canRetry: PASSING_ERROR_KINDS.has(ui.kind) }}
      headingLevel={1}
      onRetry={() => {
        // The same page again, as a new location: react-router keeps a boundary's error until the
        // location changes, and a quick revalidation can pass without the boundary seeing it.
        void navigate(`${pathname}${search}${hash}`, { replace: true, preventScrollReset: true });
      }}
    />
  );
}
