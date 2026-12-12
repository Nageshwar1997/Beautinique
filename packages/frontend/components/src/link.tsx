import { ExternalLinkIcon } from '@beautinique/frontend-icons';
import {
  Link as AriaLink,
  composeRenderProps,
  type LinkProps as AriaLinkProps,
} from 'react-aria-components';

import { tv } from './merge.ts';

export const linkStyles = tv({
  base: 'cursor-pointer rounded-xs underline-offset-4 transition-[color,text-decoration-color] duration-base ease-standard outline-none data-focus-visible:focus-ring',
  variants: {
    variant: {
      /** Inside a sentence: always underlined, so it is not told by color alone. */
      inline:
        'text-brand-text underline decoration-brand-text/40 decoration-1 data-hovered:decoration-brand-text',
      /** On its own line (like "Forgot password?"): medium weight, underlined on hover. */
      standalone: 'font-medium text-brand-text data-hovered:underline',
      /** A quiet link in a footer or a list. */
      quiet: 'text-foreground-muted data-hovered:text-foreground data-hovered:underline',
    },
  },
  defaultVariants: { variant: 'inline' },
});

export interface LinkProps extends AriaLinkProps {
  /** @default 'inline' */
  variant?: 'inline' | 'standalone' | 'quiet';
}

/**
 * A link. Inside the app it moves with the router of `UiProvider`. A link that opens a new page
 * (`target="_blank"`) says so with an icon and keeps `noopener noreferrer`, joined with any `rel`.
 */
export function Link({ variant, className, children, ...props }: LinkProps) {
  const external = props.target === '_blank';
  const rel = external
    ? [...new Set([...(props.rel ?? '').split(/\s+/), 'noopener', 'noreferrer'])]
        .filter(Boolean)
        .join(' ')
    : props.rel;
  return (
    <AriaLink
      {...props}
      {...(rel === undefined ? {} : { rel })}
      className={composeRenderProps(className, (outside) =>
        linkStyles({ variant, className: outside }),
      )}
    >
      {composeRenderProps(children, (content) => (
        <>
          {content}
          {external ? (
            <ExternalLinkIcon
              size={16}
              label="Opens a new page"
              className="ms-1 inline-block align-[-0.125em]"
            />
          ) : null}
        </>
      ))}
    </AriaLink>
  );
}
