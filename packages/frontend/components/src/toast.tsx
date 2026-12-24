import {
  CloseIcon,
  ErrorIcon,
  InfoIcon,
  SuccessIcon,
  WarningIcon,
} from '@beautinique/frontend-icons';
import { AnimatePresence, m, useDragControls } from 'motion/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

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
 * always shows, and past `max` the oldest that would close on its own anyway goes, else the oldest.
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
        // Only the ones already on screen: a new toast never pushes itself out.
        const goes = toasts.find((toast) => toastTimeout(toast) > 0) ?? toasts[0];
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
    card: 'pointer-events-auto relative flex w-full touch-pan-y items-start gap-3 overflow-hidden rounded-xl border border-border bg-surface/95 p-4 shadow-xl backdrop-blur-md',
    icon: 'flex size-8 shrink-0 items-center justify-center rounded-full',
    text: 'min-w-0 flex-1 pt-1 wrap-anywhere',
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
      // The warning color itself is too light on its pale box for an icon (3:1, WCAG 1.4.11).
      warning: { icon: 'bg-warning-subtle text-warning-subtle-foreground', timer: 'bg-warning' },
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

/** A sideways swipe this far (px), or this fast (px/s), closes a toast. */
const SWIPE_DISTANCE = 80;
const SWIPE_SPEED = 500;
/** px a new toast rises from, below the others: enough to read as coming up in every family. */
const RISE = 24;

function ToastCard({
  toast,
  paused,
  onClose,
  hold,
}: {
  toast: Toast;
  paused: boolean;
  onClose: () => void;
  /** Holds the timers while the pointer is on this toast (also while it is dragged), or lets go. */
  hold: (key: string, on: boolean) => void;
}) {
  const tone = toast.tone ?? 'neutral';
  const styles = toastStyles({ tone });
  const preset = useMotionPreset();
  const timeout = toastTimeout(toast);
  const swipe = useDragControls();
  // Which way a swipe threw it: it leaves that way; closed any other way it fades in place.
  const [thrown, setThrown] = useState(0);
  useCountdown(timeout, paused, onClose);
  // A toast that goes from under the pointer gets no pointerleave, so it lets go as it goes.
  useEffect(
    () => () => {
      hold(toast.id, false);
    },
    [hold, toast.id],
  );
  return (
    <m.li
      data-toast={toast.id}
      onPointerEnter={() => {
        hold(toast.id, true);
      }}
      onPointerLeave={() => {
        hold(toast.id, false);
      }}
      // The others move up for a new toast, and close up once a closed one has faded, smoothly.
      layout="position"
      className={styles.card()}
      initial={{ opacity: 0, y: Math.max(RISE, preset.rise * 3), scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: preset.enter }}
      exit={
        thrown === 0
          ? { opacity: 0, scale: 0.96, transition: preset.exit }
          : { opacity: 0, x: `${String(thrown * 110)}%`, transition: preset.exit }
      }
      transition={{ layout: preset.layout }}
      // A sideways swipe closes it (touch or mouse); the close button does the same for everyone.
      drag="x"
      // It starts on the card, not on its buttons: a press there stays a press (a swipe that began
      // on Undo would undo).
      dragControls={swipe}
      dragListener={false}
      onPointerDown={(event) => {
        if (event.target instanceof Element && event.target.closest('button') === null) {
          swipe.start(event);
        }
      }}
      dragSnapToOrigin
      dragElastic={0.6}
      onDragEnd={(_event, info) => {
        if (Math.abs(info.offset.x) > SWIPE_DISTANCE || Math.abs(info.velocity.x) > SWIPE_SPEED) {
          setThrown(Math.sign(info.offset.x || info.velocity.x));
          onClose();
        }
      }}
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
        data-toast-dismiss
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

const URGENCIES = [
  ['assertive', true],
  ['polite', false],
] as const;

const words = (toast: Toast) =>
  toast.description === undefined ? toast.title : `${toast.title}. ${toast.description}`;

/** What keyboard focus in the region holds the timers as, beside the ids of the toasts hovered. */
const FOCUS = 'focus';

/**
 * Where the toasts show: the bottom of the screen on a phone, the bottom end on a wide one. They
 * stack in the order they came: a new one rises in at the bottom and the others move up; a closed
 * one fades in place before the rest close up; a sideways swipe closes one. Two live regions that
 * are always there read each new toast once, as a new node of its own (so the same words twice are
 * read twice, and a closed toast's node goes unread): errors at once, the rest when it is free.
 * The pointer on a toast, or keyboard focus in the region, pauses the timers; when a toast with
 * focus in it closes, focus goes to the next toast's close button, else back where it came from.
 */
export function ToastRegion({ queue }: ToastRegionProps) {
  const toasts = useToasts(queue);
  const section = useRef<HTMLElement>(null);
  // Where focus came from into the region, to go back to when no toast is left for it.
  const cameFrom = useRef<HTMLElement | null>(null);
  // What holds the timers: the toasts under the pointer, by id, and keyboard focus in the region
  // (someone reading them; a mouse press on a button is not). Each lets go on its own.
  const [holds, setHolds] = useState<ReadonlySet<string>>(() => new Set());
  const paused = holds.size > 0;
  const hold = useCallback((key: string, on: boolean) => {
    setHolds((current) => {
      if (current.has(key) === on) return current;
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const close = (id: string) => {
    hold(id, false);
    const active = document.activeElement;
    const card = section.current?.querySelector(`[data-toast="${id}"]`);
    if (active instanceof HTMLElement && card?.contains(active) === true) {
      // Focus never stays in a toast that is going: the next one's close button, else back.
      const index = toasts.findIndex((toast) => toast.id === id);
      const neighbour = toasts[index + 1] ?? toasts[index - 1];
      const target =
        neighbour === undefined
          ? cameFrom.current
          : section.current?.querySelector<HTMLElement>(
              `[data-toast="${neighbour.id}"] [data-toast-dismiss]`,
            );
      if (target?.isConnected === true) target.focus({ preventScroll: true });
      else active.blur();
    }
    queue.close(id);
  };
  return (
    <section
      ref={section}
      aria-label="Notifications"
      // An open dialog or popover hides and blocks the rest of the page; the toasts stay read out
      // and pressable over it, and a press on them does not close it (react-aria's top layer).
      data-react-aria-top-layer="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-toast flex flex-col gap-2 p-4 sm:inset-s-auto sm:w-96"
      onFocus={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          cameFrom.current =
            event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
        }
        hold(FOCUS, event.target.matches(':focus-visible'));
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) hold(FOCUS, false);
      }}
    >
      <ol className="flex flex-col gap-2">
        <AnimatePresence
          initial={false}
          // A toast closed from outside, or pushed out, may take the focus with it, without a blur.
          onExitComplete={() => {
            if (section.current?.contains(document.activeElement) !== true) hold(FOCUS, false);
          }}
        >
          {toasts.map((toast) => (
            <ToastCard
              key={toast.id}
              toast={toast}
              paused={paused}
              hold={hold}
              onClose={() => {
                close(toast.id);
              }}
            />
          ))}
        </AnimatePresence>
      </ol>
      {URGENCIES.map(([urgency, urgent]) => (
        <div key={urgency} aria-live={urgency} className="sr-only">
          {toasts
            .filter((toast) => (toast.tone === 'error') === urgent)
            .map((toast) => (
              <p key={toast.id}>{words(toast)}</p>
            ))}
        </div>
      ))}
    </section>
  );
}
