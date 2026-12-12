import type { UiError, UiErrorKind } from '@beautinique/frontend-api-client';
import type { PermissionName } from '@beautinique/frontend-authz';
import { Button, IconButton, Link, cn } from '@beautinique/frontend-components';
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
import { useEffect, useRef, useState, type ReactNode } from 'react';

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
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {canRetry ? (
          <Button
            variant="primary"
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
            variant="primary"
            onPress={() => {
              window.location.reload();
            }}
          >
            Reload
          </Button>
        ) : null}
        {actions}
      </div>
      {waitsFor && error.retryAfterSeconds !== undefined ? (
        <span role="status" className="sr-only">
          {left === 0 ? 'You can try again now.' : ''}
        </span>
      ) : null}
    </section>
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
        className="inline-flex size-12 items-center justify-center rounded-full bg-neutral-subtle text-foreground-muted"
      >
        <SearchIcon size={24} />
      </span>
      <Heading tabIndex={-1} className="text-2xl font-semibold text-foreground focus:outline-none">
        Not found
      </Heading>
      <p className="text-foreground-muted">There is nothing at this address.</p>
      <Link href={homeHref} variant="standalone">
        Go to Home
      </Link>
    </section>
  );
}
