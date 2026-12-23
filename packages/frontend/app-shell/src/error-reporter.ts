// The app's own errors and CSP reports, sent to logs (SR-099, D-505): what the browser saw go wrong
// (an uncaught error, a rejected promise, a blocked resource), cleaned in the browser and sent
// through the app's API client to `logs.client_errors.create`. Logs cleans it again and tells the
// owner's ops inbox of a new kind of error. The browser's own CSP report (`report-uri`) is not used:
// it sends neither the app's headers nor this body.
import type { CLIENT_ERROR_KINDS } from '@beautinique/shared-contracts';
import { systemClock, type Clock } from '@beautinique/shared-clock';

import { cleanErrorText } from './clean-text.ts';

/** The body of `logs.client_errors.create`, as the app sends it. */
export interface ClientErrorReport {
  kind: (typeof CLIENT_ERROR_KINDS)[number];
  pageLoadId: string;
  route: string;
  type: string;
  message: string;
  stack?: string;
  appVersion: string;
  deviceAt: string;
}

/**
 * `CLIENT_ERRORS_PER_PAGE_LOAD` of the contracts, written here and kept equal by a test: the
 * reporter is in the first load, the contracts and their zod may not be (D-542 rule 1).
 */
const REPORTS_MAX = 10;

/** The longest of each part (the route's schema in `shared-contracts`). */
const TYPE_MAX = 64;
const MESSAGE_MAX = 300;
const STACK_MAX = 2000;
const ROUTE_MAX = 200;

export interface ErrorReporterOptions {
  /** Sends one report: `(body) => client.clientErrors({ body })`. Its failure is dropped. */
  send: (report: ClientErrorReport) => Promise<unknown>;
  /** The app's version (`X-App-Version`). */
  appVersion: string;
  /** The template of the page now (`routeTemplate(router.state.matches)`), never its real path. */
  route: () => string;
  clock?: Clock;
  /** The most one page load sends. @default 10, as the contracts say */
  limit?: number;
  /** The page load's id. @default 16 random bytes, base64url */
  pageLoadId?: string;
}

/** What a CSP block says, from `securitypolicyviolation` (`SecurityPolicyViolationEvent`). */
export interface ViolationLike {
  effectiveDirective: string;
  blockedURI: string;
}

export interface ErrorReporter {
  /** The id of this page load: every report of it carries it. */
  readonly pageLoadId: string;
  /** An error the app caught, or one React's root tells (`onUncaughtError`, `onCaughtError`). */
  report: (error: unknown) => void;
  /** A resource the CSP blocked. */
  reportViolation: (violation: ViolationLike) => void;
  /** Listens on the window for errors, rejections and CSP blocks; returns the way to stop. */
  install: (target?: Window) => () => void;
}

function newPageLoadId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/** What was blocked, without its path or query: `inline`, `eval`, `data` or an origin. */
function blockedOf(uri: string): string {
  // The browser's own words: `inline`, `eval`, `wasm-eval`, or a scheme alone such as `data`.
  if (/^[a-z-]+$/i.test(uri)) return uri;
  try {
    const url = new URL(uri);
    // A `data:` or `blob:` URL has no origin of its own: only its scheme is said.
    return url.origin === 'null' ? url.protocol.slice(0, -1) : url.origin;
  } catch {
    return 'a resource';
  }
}

function errorParts(error: unknown): { type: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return {
      type: error.name || 'Error',
      message: error.message || 'No message.',
      ...(typeof error.stack === 'string' ? { stack: error.stack } : {}),
    };
  }
  return { type: typeof error, message: typeof error === 'string' ? error : 'A thrown value.' };
}

/**
 * The reporter of one page load, made before the first render so an early error is not missed. Each
 * error object is sent once (React's root and the route's boundary can both tell it), at most
 * `limit` in all; the send never throws and its own failure is never reported.
 */
export function createErrorReporter({
  send,
  appVersion,
  route,
  clock = systemClock,
  limit = REPORTS_MAX,
  pageLoadId = newPageLoadId(),
}: ErrorReporterOptions): ErrorReporter {
  let sent = 0;
  const seen = new WeakSet<object>();

  const deliver = (
    kind: ClientErrorReport['kind'],
    parts: { type: string; message: string; stack?: string },
  ): void => {
    if (sent >= limit) return;
    sent += 1;
    const report: ClientErrorReport = {
      kind,
      pageLoadId,
      route: route().slice(0, ROUTE_MAX) || '/',
      type: cleanErrorText(parts.type, TYPE_MAX) || 'Error',
      message: cleanErrorText(parts.message, MESSAGE_MAX) || 'No message.',
      ...(parts.stack === undefined ? {} : { stack: cleanErrorText(parts.stack, STACK_MAX) }),
      appVersion,
      deviceAt: clock.now().toISOString(),
    };
    try {
      void send(report).catch(() => undefined);
    } catch {
      // A send that throws at once is dropped too: reporting it would loop.
    }
  };

  const report = (error: unknown): void => {
    if (typeof error === 'object' && error !== null) {
      if (seen.has(error)) return;
      seen.add(error);
    }
    deliver('error', errorParts(error));
  };

  const reportViolation = ({ effectiveDirective, blockedURI }: ViolationLike): void => {
    const directive = effectiveDirective || 'unknown';
    deliver('csp', {
      type: `csp:${directive}`,
      message: `The CSP blocked ${blockedOf(blockedURI)} (${directive}).`,
    });
  };

  const install = (target: Window = window): (() => void) => {
    const onError = (event: ErrorEvent) => {
      report(event.error ?? event.message);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      report(event.reason);
    };
    const onViolation = (event: SecurityPolicyViolationEvent) => {
      reportViolation(event);
    };
    target.addEventListener('error', onError);
    target.addEventListener('unhandledrejection', onRejection);
    target.addEventListener('securitypolicyviolation', onViolation);
    return () => {
      target.removeEventListener('error', onError);
      target.removeEventListener('unhandledrejection', onRejection);
      target.removeEventListener('securitypolicyviolation', onViolation);
    };
  };

  return { pageLoadId, report, reportViolation, install };
}

/** The part of a router's match this reads: the route's own path, relative to its parent. */
export interface MatchLike {
  route: { path?: string | undefined };
}

/**
 * The template of the page from the router's matches (`router.state.matches`), such as
 * `/staff/:accountId`: the real path can hold an id or an email, the template never does.
 */
export function routeTemplate(matches: readonly MatchLike[]): string {
  const parts: string[] = [];
  for (const { route } of matches) {
    const path = route.path;
    if (path === undefined || path === '') continue;
    if (path.startsWith('/')) parts.length = 0;
    parts.push(...path.split('/').filter((part) => part !== ''));
  }
  return `/${parts.join('/')}`;
}
