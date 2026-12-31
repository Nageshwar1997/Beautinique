import type { ReactElement } from 'react';

import { MARK_INK, MARK_ROSE, MARK_VIEW_BOX } from './mark-paths.ts';

/**
 * The logo's mark for a header (docs/DESIGN.md DS-7.3), 34 px high: the letter in the theme's text
 * color, the hair and petals in the brand's. It is decorative: the words beside it, or the label of
 * its link, are its name.
 *
 * The span holds the text color, so that the drawing takes the system's own color where a person
 * forces one (Windows contrast themes): an `svg` keeps the color written on itself.
 */
export function BrandMark({ className = '' }: { className?: string }): ReactElement {
  return (
    <span className={`inline-flex shrink-0 text-foreground ${className}`.trimEnd()}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={MARK_VIEW_BOX}
        width={30}
        height={34}
        aria-hidden="true"
        focusable="false"
      >
        <path d={MARK_INK} fill="currentColor" fillRule="evenodd" />
        <path
          d={MARK_ROSE}
          fillRule="evenodd"
          className="fill-brand-text forced-colors:fill-current"
        />
      </svg>
    </span>
  );
}
