import { tv, cn } from './merge.ts';

const spinnerStyles = tv({
  base: 'inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent',
  variants: {
    size: { sm: 'size-4', md: 'size-5', lg: 'size-8 border-3' },
  },
  defaultVariants: { size: 'md' },
});

export interface SpinnerProps {
  /** @default 'md' */
  size?: 'sm' | 'md' | 'lg';
  /**
   * What is loading, for screen readers. Left out, the spinner is decorative: a button's pending
   * state already says it (DS-6.4: a spinner only inside a button or a small piece of work).
   */
  label?: string;
  className?: string;
}

/** A turning ring in the text's color; it stands still with reduced motion (DS-4.12). */
export function Spinner({ size, label, className }: SpinnerProps) {
  if (label === undefined) {
    return <span aria-hidden="true" className={spinnerStyles({ size, className })} />;
  }
  return (
    <span role="status" className={cn('inline-flex items-center', className)}>
      <span aria-hidden="true" className={spinnerStyles({ size })} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
