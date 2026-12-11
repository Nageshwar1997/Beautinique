import type { HTMLAttributes, Ref } from 'react';

import { tv } from './merge.ts';

/** A soft fill with a thin ring of the same tone, so a badge keeps its edge on any surface. */
const badgeStyles = tv({
  slots: {
    root: 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums ring-1 ring-inset',
    dot: 'size-1.5 shrink-0 rounded-full',
  },
  variants: {
    tone: {
      neutral: {
        root: 'bg-neutral-subtle text-neutral-subtle-foreground ring-border-strong/40',
        dot: 'bg-foreground-muted',
      },
      brand: {
        root: 'bg-brand-subtle text-brand-subtle-foreground ring-brand/25',
        dot: 'bg-brand',
      },
      success: {
        root: 'bg-success-subtle text-success-subtle-foreground ring-success/25',
        dot: 'bg-success',
      },
      warning: {
        root: 'bg-warning-subtle text-warning-subtle-foreground ring-warning/30',
        dot: 'bg-warning',
      },
      error: {
        root: 'bg-error-subtle text-error-subtle-foreground ring-error/25',
        dot: 'bg-error',
      },
      info: { root: 'bg-info-subtle text-info-subtle-foreground ring-info/25', dot: 'bg-info' },
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** @default 'neutral' */
  tone?: BadgeTone;
  /** A small dot of the tone before the words, for a status ("Active", "Locked"). */
  dot?: boolean;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * A short label (a status, a count). 12 px text, only for badges and captions (DS-4.2). The words
 * carry the meaning; the color and the dot only help.
 */
export function Badge({ tone, dot = false, className, children, ...props }: BadgeProps) {
  const styles = badgeStyles({ tone });
  return (
    <span {...props} className={styles.root({ className })}>
      {dot ? <span aria-hidden="true" className={styles.dot()} /> : null}
      {children}
    </span>
  );
}
