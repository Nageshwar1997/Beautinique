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
import { Outlet, useHref, useLocation, useMatches, useNavigate } from 'react-router';

import { ActivityProvider } from './activity.tsx';
import type { ErrorReporter } from './error-reporter.ts';
import { OfflineBanner, PausedBanner, UpdateBanner } from './banners.tsx';
import type { ShellEvents } from './events.ts';
import { pageTitle } from './handle.ts';
import { useOnline } from './online.ts';
import { WakeGate, type WakeGateProps } from './wake.tsx';

// The root of every app. The first load of the Customer app is this file and what it imports, so
// nothing here brings the API client, the contracts or zod (D-542 rule 1).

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
 * The root route's element of every app: the providers, "Skip to content", the wake screen, the
 * banners, and the title and focus of each page. Sign-in and the signed-in layout are routes under
 * it. No demo strip on top: a sign-up says the store is a demo (D-515).
 */
export function AppRoot({
  app,
  motion,
  wakeUrl,
  events,
  reporter,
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
        <WakeGate
          url={wakeUrl}
          appName={app}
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
