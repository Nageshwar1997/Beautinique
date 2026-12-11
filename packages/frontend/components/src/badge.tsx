import type { HTMLAttributes, Ref } from 'react';

import { tv } from './merge.ts';

const badgeStyles = tv({
  base: 'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap tabular-nums',
  variants: {
    tone: {
      neutral: 'bg-neutral-subtle text-neutral-subtle-foreground',
      brand: 'bg-brand-subtle text-brand-subtle-foreground',
      success: 'bg-success-subtle text-success-subtle-foreground',
      warning: 'bg-warning-subtle text-warning-subtle-foreground',
      error: 'bg-error-subtle text-error-subtle-foreground',
      info: 'bg-info-subtle text-info-subtle-foreground',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** @default 'neutral' */
  tone?: BadgeTone;
  ref?: Ref<HTMLSpanElement>;
}

/**
 * A short label (a status, a count). 12 px text, only for badges and captions (DS-4.2). The words
 * carry the meaning; the color only helps.
 */
export function Badge({ tone, className, ...props }: BadgeProps) {
  return <span {...props} className={badgeStyles({ tone, className })} />;
}
