import { toUiError, type UiError, type UiErrorKind } from '@beautinique/frontend-api-client';
import type { PermissionName } from '@beautinique/frontend-authz';
import {
  Alert,
  Button,
  IconButton,
  Link,
  buttonStyles,
  cn,
  useMotionPreset,
  useReducedMotionWish,
} from '@beautinique/frontend-components';
import {
  CheckIcon,
  CopyIcon,
  ErrorIcon,
  LockIcon,
  OfflineIcon,
  RefreshIcon,
  SearchIcon,
  WarningIcon,
} from '@beautinique/frontend-icons';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import { m } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { ErrorCode, PowderBackdrop } from './error-art.tsx';

// The error map of docs/DESIGN.md DS-6.6 (AC-FRONTEND-KIT-8): the server's message is shown, its
// `requestId` is a "Ref" that copies, and "Try again" is offered only where repeating is safe.
// A 400 or 422 belongs to its form (frontend-forms), and a 401 to the client's sign-in.

/** The title of each kind; the message under it is the server's own. */
export const ERROR_TITLES: Readonly<Record<UiErrorKind, string>> = {
  validation: 'Check the details',
  auth: 'Sign in again',
  forbidden: "You can't open this",
  'step-up': "Confirm it's you",
  'not-found': 'Not found',
  conflict: 'This changed. Showing the latest.',
  'too-large': 'This is too big',
  unprocessable: 'Check the details',
  outdated: 'A new version is available',
  'rate-limited': 'Too many tries',
  unavailable: 'Busy right now, trying again',
  paused: 'Paused right now',
  offline: "You're offline",
  timeout: 'This is taking too long',
  unknown: 'Something went wrong',
};

const KIND_ICONS: Partial<Record<UiErrorKind, ReactNode>> = {
  forbidden: <LockIcon size={24} />,
  'not-found': <SearchIcon size={24} />,
  offline: <OfflineIcon size={24} />,
  conflict: <RefreshIcon size={24} />,
  'rate-limited': <WarningIcon size={24} />,
  unavailable: <WarningIcon size={24} />,
  paused: <WarningIcon size={24} />,
};

/**
 * Seconds left of a `Retry-After` (429, 503), ticking down to 0; `undefined` stays `undefined`.
 * The number on screen changes every second; a screen reader hears only "You can try again now".
 */
export function useRetryCountdown(seconds: number | undefined, clock: Clock = systemClock): number {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil(seconds ?? 0)));
  useEffect(() => {
    if (seconds === undefined || seconds <= 0) {
      setLeft(0);
      return;
    }
    const end = clock.now().getTime() + seconds * 1000;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((end - clock.now().getTime()) / 1000));
      setLeft(remaining);
      if (remaining === 0) window.clearInterval(timer);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [seconds, clock]);
  return left;
}

const minutesAndSeconds = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

export interface RefCopyProps {
  requestId: string;
  className?: string;
}

/** "Ref: req_…" with a button that copies it, for support (docs/DESIGN.md DS-6.6). */
export function RefCopy({ requestId, className }: RefCopyProps) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const text = useRef<HTMLElement>(null);
  return (
    <p className={cn('flex flex-wrap items-center gap-1 text-sm text-foreground-muted', className)}>
      <span>
        Ref:{' '}
        <code ref={text} className="font-mono text-foreground select-all">
          {requestId}
        </code>
      </span>
      <IconButton
        size="sm"
        variant="ghost"
        label={copied === 'yes' ? 'Ref copied' : 'Copy Ref'}
        icon={copied === 'yes' ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        onPress={() => {
          navigator.clipboard.writeText(requestId).then(
            () => {
              setCopied('yes');
            },
            () => {
              // No clipboard (an old browser, a policy): the Ref is selected to copy by hand.
              const node = text.current;
              const selection = window.getSelection();
              if (node !== null && selection !== null) selection.selectAllChildren(node);
              setCopied('failed');
            },
          );
        }}
      />
      <span role="status" className="sr-only">
        {copied === 'yes' ? 'Ref copied' : copied === 'failed' ? 'Ref selected. Copy it.' : ''}
      </span>
    </p>
  );
}

export interface ErrorStateProps {
  /** The error, read by `toUiError` of `frontend-api-client`. */
  error: UiError;
  /** "Try again", shown only when `error.canRetry`; for a 409, "Show the latest". */
  onRetry?: () => void;
  /** 1 when it is the whole page (the route moves focus to it), 2 inside a page. @default 2 */
  headingLevel?: 1 | 2;
  /** More actions, such as a link home. */
  actions?: ReactNode;
  clock?: Clock;
  className?: string;
}

/** A page or a section that could not load: what happened, the server's words and the Ref. */
export function ErrorState({
  error,
  onRetry,
  headingLevel = 2,
  actions,
  clock,
  className,
}: ErrorStateProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const waitsFor = error.kind === 'rate-limited' || error.kind === 'unavailable';
  const left = useRetryCountdown(waitsFor ? error.retryAfterSeconds : undefined, clock);
  const canRetry = onRetry !== undefined && (error.canRetry || error.kind === 'conflict');
  const buttons = (
    <>
      {canRetry ? (
        <Button
          variant={headingLevel === 1 ? 'gradient' : 'primary'}
          startIcon={<RefreshIcon size={20} />}
          isDisabled={left > 0}
          onPress={onRetry}
        >
          {error.kind === 'conflict'
            ? 'Show the latest'
            : left > 0
              ? `Try again in ${minutesAndSeconds(left)}`
              : 'Try again'}
        </Button>
      ) : null}
      {error.kind === 'outdated' ? (
        <Button
          variant={headingLevel === 1 ? 'gradient' : 'primary'}
          onPress={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
      ) : null}
      {actions}
    </>
  );
  const countdownEnd =
    waitsFor && error.retryAfterSeconds !== undefined ? (
      <span role="status" className="sr-only">
        {left === 0 ? 'You can try again now.' : ''}
      </span>
    ) : null;
  if (headingLevel === 1) {
    return (
      <FullPageState
        code="Oops"
        cracked
        className={className}
        title={<PageHeading>{ERROR_TITLES[error.kind]}</PageHeading>}
        body={
          <>
            <p className="max-w-prose text-pretty text-foreground-muted md:text-lg">
              {error.message}
            </p>
            {error.requestId === undefined ? null : (
              <RefCopy requestId={error.requestId} className="justify-center" />
            )}
          </>
        }
        actions={buttons}
        after={countdownEnd}
      />
    );
  }
  return (
    <section
      className={cn(
        'mx-auto flex w-full max-w-reading flex-col items-center gap-3 px-gutter py-section text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-12 items-center justify-center rounded-full bg-error-subtle text-error-subtle-foreground"
      >
        {KIND_ICONS[error.kind] ?? <ErrorIcon size={24} />}
      </span>
      <Heading tabIndex={-1} className="text-2xl font-semibold text-foreground focus:outline-none">
        {ERROR_TITLES[error.kind]}
      </Heading>
      <p className="text-foreground-muted">{error.message}</p>
      {error.requestId === undefined ? null : <RefCopy requestId={error.requestId} />}
      <div className="mt-2 flex flex-wrap justify-center gap-3">{buttons}</div>
      {countdownEnd}
    </section>
  );
}

export interface ReadProblemProps {
  /** The read, as TanStack Query's `useQuery` gives it. */
  page: {
    isError: boolean;
    /** It failed, and no earlier read gave anything. */
    isLoadingError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  /** The route of the read. */
  route: Parameters<typeof toUiError>[1];
  /** What was read, to start the title with: "The settings". */
  what: string;
}

/**
 * A read that failed, above what it is for, with a way to try again; nothing while it is well. What
 * an earlier read gave stays on the page (DS-6.4), and with it a dialog and its typed values
 * (DS-6.11), so the message says that it is from before.
 */
export function ReadProblem({ page, route, what }: ReadProblemProps) {
  if (!page.isError) return null;
  const { message } = toUiError(page.error, route);
  return (
    <Alert
      tone="error"
      title={`${what} did not load${page.isLoadingError ? '' : ' again'}`}
      action={
        <Button variant="secondary" size="sm" onPress={() => void page.refetch()}>
          Try again
        </Button>
      }
    >
      {page.isLoadingError ? message : `What you see is from before. ${message}`}
    </Alert>
  );
}

export interface PermissionDeniedProps {
  /** The permission the page needs: shown, so the person knows what to ask for. */
  permission?: PermissionName;
  /** Who gives it, in "Ask <who> to give it to you." @default 'an admin of this app' */
  askWho?: string;
  /** The page or the section it stands for. @default 1 */
  headingLevel?: 1 | 2;
  homeHref?: string;
  className?: string;
}

/**
 * A page this person cannot open (a 403, or a route guard). It names the permission and who gives
 * it (docs/DESIGN.md DS-6.6); the server decides, the screen only says so.
 */
export function PermissionDenied({
  permission,
  askWho = 'an admin of this app',
  headingLevel = 1,
  homeHref = '/',
  className,
}: PermissionDeniedProps) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <section
      className={cn(
        'mx-auto flex w-full max-w-reading flex-col items-center gap-3 px-gutter py-section text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-12 items-center justify-center rounded-full bg-warning-subtle text-warning-subtle-foreground"
      >
        <LockIcon size={24} />
      </span>
      <Heading tabIndex={-1} className="text-2xl font-semibold text-foreground focus:outline-none">
        {"You can't open this page"}
      </Heading>
      <p className="text-foreground-muted">
        {permission === undefined ? (
          <>Your account does not have the permission for it. Ask {askWho} to give it to you.</>
        ) : (
          <>
            It needs the permission <code className="font-mono text-foreground">{permission}</code>.
            Ask {askWho} to give it to you.
          </>
        )}
      </p>
      <Link href={homeHref} variant="standalone">
        Go to Home
      </Link>
    </section>
  );
}

export interface NotFoundStateProps {
  headingLevel?: 1 | 2;
  homeHref?: string;
  className?: string;
}

/**
 * A page or a thing that is not there. Something outside the person's scope looks the same, and
 * says nothing more (docs/DESIGN.md DS-6.6).
 */
export function NotFoundState({ headingLevel = 1, homeHref = '/', className }: NotFoundStateProps) {
  const canGoBack = useCanGoBack();
  if (headingLevel === 1) {
    return (
      <FullPageState
        code="404"
        cracked={false}
        badge="Error 404"
        className={className}
        title={<PageHeading>Not found</PageHeading>}
        body={
          <p className="max-w-prose text-pretty text-foreground-muted md:text-lg">
            There is nothing at this address.
          </p>
        }
        actions={
          <>
            <Link
              href={homeHref}
              className={cn(
                buttonStyles({ variant: 'gradient' }),
                'text-gradient-foreground no-underline',
              )}
            >
              Go to Home
            </Link>
            {canGoBack ? (
              <Button
                variant="outline"
                onPress={() => {
                  window.history.back();
                }}
              >
                Go back
              </Button>
            ) : null}
          </>
        }
      />
    );
  }
  return (
    <section
      className={cn(
        'mx-auto flex w-full max-w-reading flex-col items-center gap-3 px-gutter py-section text-center',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-12 items-center justify-center rounded-full bg-neutral-subtle text-foreground-muted"
      >
        <SearchIcon size={24} />
      </span>
      <h2 tabIndex={-1} className="text-2xl font-semibold text-foreground focus:outline-none">
        Not found
      </h2>
      <p className="text-foreground-muted">There is nothing at this address.</p>
      <Link href={homeHref} variant="standalone">
        Go to Home
      </Link>
    </section>
  );
}

/**
 * Whether this tab has a page of this app behind the current one. React Router numbers its entries
 * in `history.state.idx` (0 is the first page of the visit, where going back would leave the app),
 * and the number survives a reload.
 */
function hasPageBehind(): boolean {
  const state: unknown = window.history.state;
  return (
    typeof state === 'object' &&
    state !== null &&
    'idx' in state &&
    typeof state.idx === 'number' &&
    state.idx > 0
  );
}

function subscribeHistory(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
  };
}

/** Read again on every render too: a page moved to with the router fires no `popstate`. */
function useCanGoBack(): boolean {
  return useSyncExternalStore(subscribeHistory, hasPageBehind, () => false);
}

/** The `h1` of a full page; a new page's focus lands here for the screen reader (DS-8.7). */
function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1
      tabIndex={-1}
      className="font-display text-3xl font-semibold text-balance text-foreground focus:outline-none md:text-4xl"
    >
      {children}
    </h1>
  );
}

interface FullPageStateProps {
  /** The big code, its zeros drawn as compacts. */
  code: string;
  /** Cracked compacts spilling powder (an error), or empty ones (not found). */
  cracked: boolean;
  /** A small pill above the title, such as "Error 404". */
  badge?: string;
  title: ReactNode;
  body: ReactNode;
  actions: ReactNode;
  /** Out of the motion, such as a live region. */
  after?: ReactNode | undefined;
  className?: string | undefined;
}

/**
 * A whole page that is not there or did not load (D-511): powder clouds behind, the big code, then
 * the title, the words and the ways out, rising one after another. With reduced motion everything
 * is there at once (DS-4.12).
 */
function FullPageState({
  code,
  cracked,
  badge,
  title,
  body,
  actions,
  after,
  className,
}: FullPageStateProps) {
  const preset = useMotionPreset();
  const still = useReducedMotionWish();
  const rise = (order: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: Math.max(preset.rise, 4) * 3 },
          animate: {
            opacity: 1,
            y: 0,
            transition: { ...preset.enter, duration: 0.4, delay: 0.15 + order * 0.08 },
          },
        };
  return (
    <section
      className={cn(
        // The rest of the page's height (`flex-1` in the staff layout's `<main>`, `self-stretch` in a
        // centring one), and never less than this alone.
        'relative isolate grid min-h-[min(46rem,calc(100dvh-8rem))] w-full flex-1 place-items-center self-stretch overflow-hidden px-gutter py-section',
        className,
      )}
    >
      <PowderBackdrop />
      <div className="relative flex w-full max-w-reading flex-col items-center text-center">
        <ErrorCode code={code} cracked={cracked} />
        <m.div className="mt-6 flex flex-col items-center gap-3" {...rise(0)}>
          {badge === undefined ? null : (
            <p className="rounded-full bg-brand-subtle px-3 py-1 text-xs font-semibold tracking-wider text-brand-subtle-foreground uppercase">
              {badge}
            </p>
          )}
          {title}
          {body}
        </m.div>
        <m.div
          className="mt-8 flex w-full max-w-80 flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center"
          {...rise(1)}
        >
          {actions}
        </m.div>
        {after}
      </div>
    </section>
  );
}
