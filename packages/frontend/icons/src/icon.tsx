import type { ComponentPropsWithRef, ReactElement } from 'react';

/** The sizes of an icon in px (DESIGN DS-7.1); every icon is drawn on a 24 px grid. */
export const ICON_SIZES = [16, 20, 24, 32] as const;
export type IconSize = (typeof ICON_SIZES)[number];

/**
 * The props of every icon. The drawing, its grid and its colors are the icon's own, so the props
 * that would change them are left out: an icon always draws in `currentColor` with its 1.5 px
 * stroke, and a text class (`text-brand`) colors it.
 */
export interface IconProps extends Omit<
  ComponentPropsWithRef<'svg'>,
  | 'children'
  | 'viewBox'
  | 'width'
  | 'height'
  | 'fill'
  | 'stroke'
  | 'strokeWidth'
  | 'role'
  | 'focusable'
  | 'aria-label'
  | 'aria-labelledby'
  | 'aria-hidden'
> {
  /** 16, 20, 24 or 32 px; 24 by default. */
  size?: IconSize;
  /**
   * What the icon means, for an icon that stands alone (DESIGN DS-7.2). Without it the icon is
   * decorative and hidden from screen readers, as it should be next to its own words.
   */
  label?: string;
}

export type IconComponent = ((props: IconProps) => ReactElement) & { displayName: string };

/** Makes an icon component from its drawing; the copy script writes one call per icon. */
export function createIcon(displayName: string, drawing: ReactElement): IconComponent {
  function Icon({ size = 24, label, ...props }: IconProps): ReactElement {
    const name = label?.trim();
    const meaning =
      name === undefined || name === ''
        ? ({ 'aria-hidden': true, focusable: 'false' } as const)
        : ({ role: 'img', 'aria-label': name } as const);
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        {...props}
        {...meaning}
      >
        {drawing}
      </svg>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}
