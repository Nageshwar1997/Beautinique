import { ErrorIcon, InfoIcon, SuccessIcon, WarningIcon } from '@beautinique/frontend-icons';
import type { HTMLAttributes, ReactNode } from 'react';
import {
  Label,
  ProgressBar as AriaProgressBar,
  type ProgressBarProps as AriaProgressBarProps,
} from 'react-aria-components';

import { cn, tv } from './merge.ts';

const skeletonStyles = tv({
  base: [
    'block bg-surface-muted',
    'bg-[linear-gradient(90deg,transparent_0%,var(--color-surface)_50%,transparent_100%)] bg-size-[200%_100%] bg-no-repeat',
    'animate-shimmer',
  ],
  variants: {
    shape: {
      line: 'h-4 w-full rounded-sm',
      block: 'h-24 w-full rounded-lg',
      circle: 'size-10 rounded-full',
    },
  },
  defaultVariants: { shape: 'line' },
});

export interface SkeletonProps {
  /** @default 'line' */
  shape?: 'line' | 'block' | 'circle';
  /** The size, to match what is loading (`h-6 w-40`). */
  className?: string;
}

/**
 * The shape of content that is loading, so the page does not jump when it comes (DS-6.4). Hidden
 * from screen readers: the part that loads says `aria-busy`, and its heading stays in sight.
 */
export function Skeleton({ shape, className }: SkeletonProps) {
  return <span aria-hidden="true" className={skeletonStyles({ shape, className })} />;
}

export interface ProgressBarProps extends Omit<AriaProgressBarProps, 'children' | 'className'> {
  /** What is moving forward, shown above the bar. */
  label: string;
  /** Show the value ("40%") beside the label. @default true when the value is known */
  showValue?: boolean;
  className?: string;
}

/**
 * Progress of something that takes a while, such as an upload. Without a value it is
 * indeterminate: a light moves along the bar, and stands still with reduced motion.
 */
export function ProgressBar({ label, showValue, className, ...props }: ProgressBarProps) {
  return (
    <AriaProgressBar {...props} className={cn('flex w-full flex-col gap-1.5', className)}>
      {({ percentage, valueText, isIndeterminate }) => (
        <>
          <div className="flex items-baseline justify-between gap-4 text-sm">
            <Label className="font-medium text-foreground">{label}</Label>
            {(showValue ?? !isIndeterminate) ? (
              <span className="text-foreground-muted tabular-nums">{valueText}</span>
            ) : null}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-subtle">
            {isIndeterminate ? (
              <div className="h-full w-full animate-shimmer bg-[linear-gradient(90deg,transparent_0%,var(--color-brand)_50%,transparent_100%)] bg-size-[200%_100%] bg-no-repeat" />
            ) : (
              <div
                className="h-full w-full origin-left rounded-full bg-brand-gradient transition-transform duration-slow ease-standard rtl:origin-right"
                style={{ transform: `scaleX(${String((percentage ?? 0) / 100)})` }}
              />
            )}
          </div>
        </>
      )}
    </AriaProgressBar>
  );
}

const alertStyles = tv({
  slots: {
    root: 'flex items-start gap-3 rounded-lg border p-4 text-sm shadow-xs',
    icon: 'mt-px shrink-0',
    title: 'font-semibold',
    body: 'min-w-0 flex-1',
  },
  variants: {
    tone: {
      info: {
        root: 'border-info/30 bg-info-subtle text-info-subtle-foreground',
        icon: 'text-info',
      },
      success: {
        root: 'border-success/30 bg-success-subtle text-success-subtle-foreground',
        icon: 'text-success',
      },
      warning: {
        root: 'border-warning/40 bg-warning-subtle text-warning-subtle-foreground',
        // The warning color itself is too light on its pale box for an icon (3:1, WCAG 1.4.11).
        icon: 'text-warning-subtle-foreground',
      },
      error: {
        root: 'border-error/30 bg-error-subtle text-error-subtle-foreground',
        icon: 'text-error',
      },
    },
  },
  defaultVariants: { tone: 'info' },
});

const ALERT_ICONS = {
  info: <InfoIcon size={20} />,
  success: <SuccessIcon size={20} />,
  warning: <WarningIcon size={20} />,
  error: <ErrorIcon size={20} />,
} as const;

export type AlertTone = keyof typeof ALERT_ICONS;

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title' | 'role'> {
  /** @default 'info' */
  tone?: AlertTone;
  title?: ReactNode;
  /**
   * The alert came after something the person did, such as a failed sign-in: a screen reader reads
   * it at once (errors and warnings) or when it is free (the rest). Leave it off for a note that is
   * there when the page opens.
   */
  live?: boolean;
  /** A button or link at the end, such as "Try again". */
  action?: ReactNode;
}

/** A note in the page: the tone's icon and words, never color alone (WCAG 1.4.1). */
export function Alert({
  tone = 'info',
  title,
  live = false,
  action,
  className,
  children,
  ...props
}: AlertProps) {
  const styles = alertStyles({ tone });
  const role = live ? (tone === 'error' || tone === 'warning' ? 'alert' : 'status') : undefined;
  return (
    <div
      {...props}
      {...(role === undefined ? {} : { role })}
      className={styles.root({ className })}
    >
      <span className={styles.icon()} aria-hidden="true">
        {ALERT_ICONS[tone]}
      </span>
      <div className={styles.body()}>
        {title === undefined ? null : <p className={styles.title()}>{title}</p>}
        {children === undefined ? null : (
          <div className={title === undefined ? '' : 'mt-0.5'}>{children}</div>
        )}
        {action === undefined ? null : <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
