import type { ReactNode, Ref } from 'react';
import {
  Button as AriaButton,
  composeRenderProps,
  type ButtonProps as AriaButtonProps,
} from 'react-aria-components';

import { cn, tv } from './merge.ts';
import { Spinner } from './spinner.tsx';

/**
 * A control drawn smaller than 44 px is still pressed over 44 × 44 px (DS-8.5): an unseen part
 * around it, centred. The control must be positioned (`relative` or `absolute`) and not cut its
 * overflow.
 */
export const TOUCH_TARGET =
  'after:absolute after:top-1/2 after:left-1/2 after:size-[max(100%,44px)] after:-translate-1/2';

/** A filled button rises a pixel on hover and settles back as it is pressed. */
const RAISED = 'data-hovered:-translate-y-px data-pressed:translate-y-0';

/**
 * DS-6.2 and D-498: six looks and three heights (36, 44, 48 px). `gradient` is the brand's own
 * main action (DS-2.11): the brand gradient, a glow of its own color, a light top edge, and a band
 * of light that crosses it on hover. The filled looks have the same depth, without the sheen.
 * Hover, focus and press are CSS transitions of `translate`, `scale`, shadow and color (DS-4.11),
 * and stand still with reduced motion (DS-4.12). The focus ring shows for the keyboard only and
 * never goes without its own style (CR-32). The border is there in every look, so a button keeps
 * its edge in forced colors.
 */
export const buttonStyles = tv({
  base: [
    'group/button relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent font-semibold tracking-[-0.01em] whitespace-nowrap select-none',
    'transition-[background-color,border-color,color,box-shadow,translate,scale,filter] duration-base ease-standard',
    'outline-none data-focus-visible:focus-ring data-pressed:scale-98',
    'data-disabled:cursor-not-allowed data-disabled:opacity-50 data-disabled:shadow-none data-pending:cursor-wait',
  ],
  variants: {
    variant: {
      gradient: [
        'bg-brand-gradient bg-origin-border shadow-md shadow-brand/40 inset-shadow-highlight',
        'data-hovered:shadow-lg data-hovered:shadow-brand/45 data-hovered:brightness-110',
        'data-pressed:shadow-sm data-pressed:brightness-100',
        RAISED,
      ],
      primary: [
        'bg-brand text-brand-foreground shadow-sm shadow-brand/25 inset-shadow-highlight',
        'data-hovered:bg-brand-hover data-hovered:shadow-md data-hovered:shadow-brand/30',
        'data-pressed:shadow-xs',
        RAISED,
      ],
      secondary: [
        'bg-secondary text-secondary-foreground shadow-sm shadow-secondary/25 inset-shadow-highlight',
        'data-hovered:bg-secondary-hover data-hovered:shadow-md data-hovered:shadow-secondary/30',
        'data-pressed:shadow-xs',
        RAISED,
      ],
      outline: [
        'border-border-strong bg-surface text-foreground shadow-xs',
        'data-hovered:border-foreground-muted data-hovered:bg-surface-muted',
        'data-pressed:bg-neutral-subtle',
      ],
      ghost: [
        'bg-transparent text-foreground',
        'data-hovered:bg-neutral-subtle data-hovered:text-neutral-subtle-foreground',
        'data-pressed:bg-neutral-subtle',
      ],
      destructive: [
        'bg-error text-error-foreground shadow-sm shadow-error/25 inset-shadow-highlight',
        'data-hovered:bg-error-hover data-hovered:shadow-md data-hovered:shadow-error/30',
        'data-pressed:shadow-xs',
        RAISED,
      ],
    },
    size: {
      // 36 px drawn, 44 px pressed (DS-8.5, D-500).
      sm: ['h-9 gap-1.5 px-3.5 text-sm', TOUCH_TARGET],
      md: 'h-11 gap-2 px-5 text-base',
      lg: 'h-12 gap-2 px-6 text-base',
    },
    fullWidth: { true: 'w-full' },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

export type ButtonVariant =
  'gradient' | 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends AriaButtonProps {
  /** @default 'primary' */
  variant?: ButtonVariant;
  /** 36, 44 or 48 px high. @default 'md' */
  size?: ButtonSize;
  /** Takes the whole width of its row. */
  fullWidth?: boolean;
  /** An icon before the label, from `@beautinique/frontend-icons`; the label says it all. */
  startIcon?: ReactNode;
  /** An icon after the label. It moves a little toward where the button leads, on hover. */
  endIcon?: ReactNode;
  /** The button's element, such as to move the focus to it. */
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The button of every app. `isPending` keeps the width and the label (read by screen readers, and
 * kept in the layout), shows a spinner and takes no second press, while the focus stays (DS-6.2).
 */
export function Button({
  variant,
  size,
  fullWidth,
  startIcon,
  endIcon,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <AriaButton
      {...props}
      className={composeRenderProps(className, (outside) =>
        buttonStyles({ variant, size, fullWidth, className: outside }),
      )}
    >
      {composeRenderProps(children, (content, { isPending }) => (
        <>
          {variant === 'gradient' ? (
            // The sheen (DS-2.11) is cut to the button's shape by a box of its own, not by the
            // button, so a small button's press area can reach past its edge (DS-8.5). It sits under
            // the label, which comes later and is positioned too.
            <span
              aria-hidden
              data-sheen
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
            >
              <span className="absolute inset-0 -translate-x-full bg-sheen transition-transform duration-slow ease-standard group-data-hovered/button:translate-x-full" />
            </span>
          ) : null}
          <span
            className={cn(
              'relative inline-flex items-center gap-[inherit] transition-opacity duration-fast',
              isPending && 'opacity-0',
            )}
          >
            {startIcon === undefined ? null : (
              <span className="inline-flex shrink-0">{startIcon}</span>
            )}
            {content}
            {endIcon === undefined ? null : (
              <span className="inline-flex shrink-0 transition-transform duration-base ease-standard group-data-hovered/button:translate-x-0.5">
                {endIcon}
              </span>
            )}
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
    size: { sm: ['size-9 px-0', TOUCH_TARGET], md: 'size-11 px-0', lg: 'size-12 px-0' },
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
      {({ isPending }) => (
        <span className="relative inline-flex">
          {isPending ? <Spinner size={size === 'sm' ? 'sm' : 'md'} /> : icon}
        </span>
      )}
    </AriaButton>
  );
}
