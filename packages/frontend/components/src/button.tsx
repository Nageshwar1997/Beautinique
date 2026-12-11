import type { ReactNode } from 'react';
import {
  Button as AriaButton,
  composeRenderProps,
  type ButtonProps as AriaButtonProps,
} from 'react-aria-components';

import { cn, tv } from './merge.ts';
import { Spinner } from './spinner.tsx';

/**
 * DS-6.2: five looks and three heights (36, 44, 48 px). Hover, focus and press are CSS transitions
 * (DS-4.11); the focus ring shows for the keyboard only and never goes without its own style
 * (CR-32).
 */
export const buttonStyles = tv({
  base: [
    'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap select-none',
    'transition-[background-color,border-color,color,box-shadow,scale] duration-fast ease-standard',
    'outline-none data-focus-visible:focus-ring data-pressed:scale-98',
    'data-disabled:cursor-not-allowed data-disabled:opacity-50 data-pending:cursor-wait',
  ],
  variants: {
    variant: {
      primary: 'bg-brand text-brand-foreground shadow-sm data-hovered:bg-brand-hover',
      secondary: 'bg-secondary text-secondary-foreground shadow-sm data-hovered:bg-secondary-hover',
      outline:
        'border border-border-strong bg-surface text-foreground data-hovered:bg-neutral-subtle data-hovered:text-neutral-subtle-foreground',
      ghost:
        'bg-transparent text-foreground data-hovered:bg-neutral-subtle data-hovered:text-neutral-subtle-foreground',
      destructive: 'bg-error text-error-foreground shadow-sm data-hovered:bg-error-hover',
    },
    size: {
      sm: 'h-9 px-3 text-sm',
      md: 'h-11 px-5 text-base',
      lg: 'h-12 px-6 text-base',
    },
    fullWidth: { true: 'w-full' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends AriaButtonProps {
  /** @default 'primary' */
  variant?: ButtonVariant;
  /** 36, 44 or 48 px high. @default 'md' */
  size?: ButtonSize;
  /** Takes the whole width of its row. */
  fullWidth?: boolean;
}

/**
 * The button of every app. `isPending` keeps the width and the label (read by screen readers, and
 * kept in the layout), shows a spinner and takes no second press, while the focus stays (DS-6.2).
 */
export function Button({ variant, size, fullWidth, className, children, ...props }: ButtonProps) {
  return (
    <AriaButton
      {...props}
      className={composeRenderProps(className, (outside) =>
        buttonStyles({ variant, size, fullWidth, className: outside }),
      )}
    >
      {composeRenderProps(children, (content, { isPending }) => (
        <>
          <span className={cn('inline-flex items-center gap-2', isPending && 'opacity-0')}>
            {content}
          </span>
          {isPending ? (
            <span className="absolute inset-0 flex items-center justify-center">
              <Spinner size={size === 'sm' ? 'sm' : 'md'} />
            </span>
          ) : null}
        </>
      ))}
    </AriaButton>
  );
}

const iconButtonStyles = tv({
  extend: buttonStyles,
  base: 'rounded-full px-0',
  variants: {
    size: { sm: 'size-9 px-0', md: 'size-11 px-0', lg: 'size-12 px-0' },
  },
  defaultVariants: { variant: 'ghost', size: 'md' },
});

export interface IconButtonProps extends Omit<
  AriaButtonProps,
  'children' | 'aria-label' | 'aria-labelledby'
> {
  /**
   * What the button does, for screen readers. Required: an icon alone says nothing (DS-7.2,
   * AC-FRONTEND-KIT-5).
   */
  label: string;
  /** The icon, from `@beautinique/frontend-icons`, without a label of its own. */
  icon: ReactNode;
  /** @default 'ghost' */
  variant?: ButtonVariant;
  /** 36, 44 or 48 px square. @default 'md' */
  size?: ButtonSize;
}

/** A round button that is only an icon. */
export function IconButton({ label, icon, variant, size, className, ...props }: IconButtonProps) {
  return (
    <AriaButton
      {...props}
      aria-label={label}
      className={composeRenderProps(className, (outside) =>
        iconButtonStyles({ variant, size, className: outside }),
      )}
    >
      {({ isPending }) => (isPending ? <Spinner size={size === 'sm' ? 'sm' : 'md'} /> : icon)}
    </AriaButton>
  );
}
