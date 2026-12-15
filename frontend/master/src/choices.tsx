import { Badge, Link, cn, useMotionPreset } from '@beautinique/frontend-components';
import { m } from 'motion/react';

/** The tabs and the filter: links, so the address keeps them and Back goes back (DS-5.6). */
export function Choices({
  label,
  items,
}: {
  label: string;
  items: { id: string; label: string; href: string; active: boolean; count?: number }[];
}) {
  const preset = useMotionPreset();
  return (
    <nav aria-label={label}>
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
                <Badge tone="brand">
                  {item.count}
                  <span className="sr-only"> unread</span>
                </Badge>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
