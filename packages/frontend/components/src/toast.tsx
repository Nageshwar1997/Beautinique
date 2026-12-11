import {
  CloseIcon,
  ErrorIcon,
  InfoIcon,
  SuccessIcon,
  WarningIcon,
} from '@beautinique/frontend-icons';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { Button, IconButton } from './button.tsx';
import { tv } from './merge.ts';
import { useMotionPreset, useReducedMotionWish } from './provider.tsx';

// Short notes after an action ("Saved", "Couldn't save"). react-aria's toast is still unstable, so
// the queue is our own (D-498): a plain store that React reads with `useSyncExternalStore`.

export type ToastTone = 'neutral' | 'success' | 'info' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface ToastContent {
  title: string;
  description?: string;
  /** @default 'neutral' */
  tone?: ToastTone;
  /** One action, such as "Undo"; a toast with an action stays until it is closed (WCAG 2.2.1). */
  action?: ToastAction;
  /**
   * Milliseconds before it closes on its own; 0 keeps it. Errors and toasts with an action stay
   * by default, the rest close after 5 seconds.
   */
  timeout?: number;
}

export interface Toast extends ToastContent {
  id: string;
}

export interface ToastQueue {
  /** Shows a toast and returns its id. */
  add: (content: ToastContent) => string;
  close: (id: string) => void;
  subscribe: (listener: () => void) => () => void;
  /** The toasts on screen, the oldest first. */
  getSnapshot: () => readonly Toast[];
}

export const DEFAULT_TOAST_TIMEOUT = 5000;

/** How long a toast stays: errors and toasts with an action wait to be closed. */
export function toastTimeout(toast: ToastContent): number {
  if (toast.timeout !== undefined) return Math.max(0, toast.timeout);
  return toast.tone === 'error' || toast.action !== undefined ? 0 : DEFAULT_TOAST_TIMEOUT;
}

/**
 * A queue of toasts; one per app, beside its `ToastRegion`. At most `max` are on screen; a new one
 * past that closes the oldest that would close on its own anyway, else the oldest.
 */
export function createToastQueue({ max = 3 }: { max?: number } = {}): ToastQueue {
  let toasts: readonly Toast[] = [];
  let count = 0;
  const listeners = new Set<() => void>();
  const publish = (next: readonly Toast[]) => {
    toasts = next;
    for (const listener of listeners) listener();
  };
  return {
    add(content) {
      count += 1;
      const id = `toast-${String(count)}`;
      let next = [...toasts, { ...content, id }];
      if (next.length > max) {
        const goes = next.find((toast) => toastTimeout(toast) > 0) ?? next[0];
        next = next.filter((toast) => toast !== goes);
      }
      publish(next);
      return id;
    },
    close(id) {
      if (toasts.some((toast) => toast.id === id)) {
        publish(toasts.filter((toast) => toast.id !== id));
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => toasts,
  };
}

const toastStyles = tv({
  slots: {
    card: 'pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-xl border border-border bg-surface/95 p-4 shadow-xl backdrop-blur-md',
    icon: 'flex size-8 shrink-0 items-center justify-center rounded-full',
    text: 'min-w-0 flex-1 pt-1',
    title: 'text-sm font-semibold text-foreground',
    description: 'mt-0.5 text-sm text-foreground-muted',
    timer: 'absolute inset-x-0 bottom-0 h-0.5 origin-left opacity-60 rtl:origin-right',
  },
  variants: {
    tone: {
      neutral: {
        icon: 'bg-neutral-subtle text-neutral-subtle-foreground',
        timer: 'bg-foreground-muted',
      },
      success: { icon: 'bg-success-subtle text-success', timer: 'bg-success' },
      info: { icon: 'bg-info-subtle text-info', timer: 'bg-info' },
      warning: { icon: 'bg-warning-subtle text-warning', timer: 'bg-warning' },
      error: { card: 'border-error/40', icon: 'bg-error-subtle text-error', timer: 'bg-error' },
    },
  },
});

const TONE_ICONS: Record<ToastTone, ReactNode> = {
  neutral: <InfoIcon size={20} />,
  success: <SuccessIcon size={20} />,
  info: <InfoIcon size={20} />,
  warning: <WarningIcon size={20} />,
  error: <ErrorIcon size={20} />,
};

/**
 * The time a toast has left, as a thin bar that shrinks along its width (`transform`, DS-4.11) and
 * stops with the countdown. Not drawn with reduced motion (DS-4.12).
 */
function TimerBar({
  timeout,
  paused,
  className,
}: {
  timeout: number;
  paused: boolean;
  className: string;
}) {
  const reduced = useReducedMotionWish();
  const bar = useRef<HTMLSpanElement>(null);
  const running = useRef<Animation | undefined>(undefined);
  useEffect(() => {
    const element = bar.current;
    if (element === null || typeof element.animate !== 'function') return undefined;
    const animation = element.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
      duration: timeout,
      easing: 'linear',
      fill: 'forwards',
    });
    running.current = animation;
    return () => {
      animation.cancel();
    };
  }, [timeout, reduced]);
  useEffect(() => {
    if (paused) running.current?.pause();
    else running.current?.play();
  }, [paused]);
  return reduced ? null : <span ref={bar} aria-hidden="true" className={className} />;
}

/** Counts down while the region is not paused; the time left survives a pause. */
function useCountdown(timeout: number, paused: boolean, onEnd: () => void) {
  const left = useRef(timeout);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (timeout === 0 || paused) return undefined;
    const started = performance.now();
    const timer = window.setTimeout(() => {
      end.current();
    }, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(0, left.current - (performance.now() - started));
    };
  }, [timeout, paused]);
}

function ToastCard({
  toast,
  paused,
  onClose,
}: {
  toast: Toast;
  paused: boolean;
  onClose: () => void;
}) {
  const tone = toast.tone ?? 'neutral';
  const styles = toastStyles({ tone });
  const preset = useMotionPreset();
  const timeout = toastTimeout(toast);
  useCountdown(timeout, paused, onClose);
  return (
    <m.li
      className={styles.card()}
      initial={{ opacity: 0, y: preset.rise * 2, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: preset.enter }}
      exit={{ opacity: 0, scale: 0.96, transition: preset.exit }}
    >
      <span className={styles.icon()} aria-hidden="true">
        {TONE_ICONS[tone]}
      </span>
      <div className={styles.text()}>
        <p className={styles.title()}>{toast.title}</p>
        {toast.description === undefined ? null : (
          <p className={styles.description()}>{toast.description}</p>
        )}
        {toast.action === undefined ? null : (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onPress={() => {
              toast.action?.onAction();
              onClose();
            }}
          >
            {toast.action.label}
          </Button>
        )}
      </div>
      <IconButton
        label={`Dismiss: ${toast.title}`}
        icon={<CloseIcon size={16} />}
        size="sm"
        className="-me-2 -mt-2"
        onPress={onClose}
      />
      {timeout === 0 ? null : (
        <TimerBar timeout={timeout} paused={paused} className={styles.timer()} />
      )}
    </m.li>
  );
}

/** The toasts of a queue, for a component that shows them its own way. */
export function useToasts(queue: ToastQueue): readonly Toast[] {
  return useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
}

export interface ToastRegionProps {
  queue: ToastQueue;
}

/**
 * Where the toasts show: the bottom of the screen on a phone, the bottom end on a wide one. The
 * lists are live regions that are always there, so a screen reader reads each new toast: errors at
 * once, the rest when it is free. Hovering or focusing the region pauses the timers.
 */
export function ToastRegion({ queue }: ToastRegionProps) {
  const toasts = useToasts(queue);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const list = (items: readonly Toast[]) => (
    <AnimatePresence initial={false}>
      {items.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          paused={paused}
          onClose={() => {
            queue.close(toast.id);
          }}
        />
      ))}
    </AnimatePresence>
  );
  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-toast flex flex-col gap-2 p-4 sm:inset-s-auto sm:w-96"
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
      onFocus={() => {
        setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <ol aria-live="assertive" aria-relevant="additions" className="flex flex-col gap-2">
        {list(toasts.filter((toast) => toast.tone === 'error'))}
      </ol>
      <ol aria-live="polite" aria-relevant="additions" className="flex flex-col gap-2">
        {list(toasts.filter((toast) => toast.tone !== 'error'))}
      </ol>
    </section>
  );
}
