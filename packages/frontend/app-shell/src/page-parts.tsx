import { Badge, Link, cn, useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';
import { useId, type ReactNode } from 'react';

// The parts the staff apps' pages are made of (DS-5.6): a card with its heading, and the choices of
// a list or a tab as links.

export interface CardProps {
  title: string;
  /** Its place on the page, from 0: each card rises in after the one before it. */
  index: number;
  /** The heading's own id, for a link to the card. @default an id of its own */
  id?: string;
  /** 2 where the card stands right under the page's `h1`. @default 3 */
  headingLevel?: 2 | 3;
  /** Next to the heading: a badge or a button. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A card of a page, rising in after the one before it. */
export function Card({
  title,
  index,
  id,
  headingLevel = 3,
  aside,
  className,
  children,
}: CardProps) {
  const preset = useMotionPreset();
  const ownId = useId();
  const headingId = id ?? ownId;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <m.section
      aria-labelledby={headingId}
      initial={{ opacity: 0, y: preset.rise }}
      animate={{ opacity: 1, y: 0, transition: { ...preset.enter, delay: index * preset.stagger } }}
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-sm sm:p-6',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading id={headingId} className="min-w-0 text-lg font-semibold wrap-anywhere">
          {title}
        </Heading>
        {aside}
      </div>
      {children}
    </m.section>
  );
}

export interface ChoiceItem {
  id: string;
  label: string;
  href: string;
  active: boolean;
  /** A badge after the label; none for 0. */
  count?: number;
}

export interface ChoicesProps {
  /** What is chosen, such as "Boxes": the nav's accessible name. */
  label: string;
  items: readonly ChoiceItem[];
  /** What a count counts, for a screen reader. @default 'unread' */
  countLabel?: string;
}

/** The tabs or the filter of a page: links, so the address keeps them and Back goes back (DS-5.6). */
export function Choices({ label, items, countLabel = 'unread' }: ChoicesProps) {
  const preset = useMotionPreset();
  return (
    // Narrower than its tabs when it has to be, in a row too: a flex item is not by itself.
    <nav aria-label={label} className="min-w-0">
      {/* Each label on one line; on a phone too narrow for all, the tabs scroll, not the page. */}
      <ul className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-surface-muted p-1 [scrollbar-width:none]">
        {items.map((item) => (
          <li key={item.id} className="relative">
            {item.active ? (
              <m.span
                layoutId={`${label}-active`}
                transition={preset.layout}
                aria-hidden="true"
                className="absolute inset-0 rounded-lg bg-surface shadow-sm"
              />
            ) : null}
            <Link
              href={item.href}
              variant="quiet"
              {...(item.active ? { 'aria-current': 'page' as const } : {})}
              className={cn(
                'relative inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap sm:px-4',
                item.active ? 'text-foreground' : 'text-foreground-muted',
              )}
            >
              {item.label}
              {item.count === undefined || item.count === 0 ? null : (
                <>
                  {/* The spaces keep the words apart in the link's name: "Needs a look 12 pincodes". */}{' '}
                  <Badge tone="brand">
                    {item.count} <span className="sr-only">{countLabel}</span>
                  </Badge>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
