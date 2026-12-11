import { Separator, type SeparatorProps } from 'react-aria-components';

import { cn } from './merge.ts';

export type DividerProps = SeparatorProps;

/** A thin line between groups; vertical in a row (react-aria's separator). */
export function Divider({ orientation = 'horizontal', className, ...props }: DividerProps) {
  return (
    <Separator
      {...props}
      orientation={orientation}
      className={cn(
        'shrink-0 border-0 bg-border',
        orientation === 'vertical' ? 'w-px self-stretch' : 'h-px w-full',
        className,
      )}
    />
  );
}
