import { Link, ThemeButton, cn } from '@beautinique/frontend-components';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';

import { isCurrent } from './nav.ts';
import { useScrollRoom } from './scroll-room.ts';

// The layout of the Customer app (docs/DESIGN.md DS-5.4, D-542): a 64 px header with the logo, a
// place for the app's own controls and the theme; the pages up to 1440 px wide; a quiet footer; and
// below `lg` the tabs in a 64 px bar at the bottom, above the phone's home bar. From `lg` up the
// same pages are links in the header, and the bar is gone. It is in the app's first load, so it
// imports nothing of the API client, the permissions or an overlay (D-542 rule 1).

/** A page of the bottom bar and, on a wide screen, of the header. */
export interface StoreNavItem {
  id: string;
  label: string;
  href: string;
  /** From `@beautinique/frontend-icons`, 24 px. */
  icon: ReactNode;
}

export interface StoreLayoutProps {
  /** The tabs, Home first. Home is only in the bottom bar: the logo leads there on a wide screen. */
  nav: readonly StoreNavItem[];
  /** The first tab, and where the logo leads. @default '/' */
  homeHref?: string;
  /** The app's own controls in the header, after the logo, such as the delivery place. */
  controls?: ReactNode;
  creditsHref: string;
  /** The `id` of the page's `<main>`, the target of "Skip to content". */
  mainId: string;
  children: ReactNode;
}

/** Room on the page for the sticky header and the bottom bar, so nothing focused hides under them. */
const ROOM = [
  'scroll-pt-16',
  'scroll-pb-[calc(--spacing(16)+env(safe-area-inset-bottom))]',
  'lg:scroll-pb-0',
];

/** Clear of a notch or a rounded corner when the phone is on its side. */
const SIDES = 'ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)]';

/** The layout route of the Customer app: header, page, footer and the bottom bar. */
export function StoreLayout({
  nav,
  homeHref = '/',
  controls,
  creditsHref,
  mainId,
  children,
}: StoreLayoutProps) {
  const { pathname } = useLocation();
  // Home is only its own page; another tab is also the pages under it.
  const open = nav.find(({ href }) =>
    href === homeHref ? pathname === href : isCurrent(href, pathname),
  )?.id;
  useScrollRoom(ROOM);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header
        className={cn(
          'sticky top-0 z-header border-b border-border bg-surface/90 backdrop-blur-md',
          SIDES,
        )}
      >
        <div className="mx-auto flex h-16 w-full max-w-page items-center gap-2 px-gutter sm:gap-4">
          <Link
            href={homeHref}
            variant="quiet"
            aria-label="Beautinique, home"
            className="group/logo inline-flex h-11 shrink-0 items-center gap-2.5 font-display text-2xl font-semibold tracking-tight no-underline data-hovered:no-underline"
          >
            {/* The brand's mark: drawn, not text, so the link's name is the words beside it. A phone
                has room for the mark alone (DS-7.3). */}
            <span
              aria-hidden="true"
              className="inline-flex size-9 items-center justify-center rounded-md bg-brand-gradient text-xl text-gradient-foreground shadow-sm transition-[rotate] duration-base ease-spring group-data-hovered/logo:-rotate-6 before:content-['B']"
            />
            <span className="hidden text-brand-gradient sm:inline">Beautinique</span>
          </Link>
          <div className="flex min-w-0 flex-1 items-center">{controls}</div>
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {nav
                .filter((item) => item.href !== homeHref)
                .map((item) => (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      variant="quiet"
                      {...currentPage(item.id === open)}
                      className="flex h-11 items-center gap-2 rounded-full px-4 font-medium text-foreground no-underline data-hovered:bg-neutral-subtle data-hovered:no-underline aria-[current=page]:bg-brand-subtle aria-[current=page]:text-brand-subtle-foreground"
                    >
                      <span aria-hidden="true" className="inline-flex">
                        {item.icon}
                      </span>
                      {item.label}
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
          <ThemeButton className="shrink-0" />
        </div>
      </header>
      <main
        id={mainId}
        tabIndex={-1}
        className={cn('flex min-w-0 flex-1 flex-col focus:outline-none', SIDES)}
      >
        {children}
      </main>
      <footer
        className={cn(
          'border-t border-border bg-surface pb-[calc(--spacing(16)+env(safe-area-inset-bottom))] lg:pb-0',
          SIDES,
        )}
      >
        <div className="mx-auto flex w-full max-w-page flex-wrap items-center justify-between gap-x-6 px-gutter py-4 text-sm text-foreground-muted">
          <p>Beautinique</p>
          <Link href={creditsHref} variant="quiet" className="inline-flex min-h-11 items-center">
            Credits
          </Link>
        </div>
      </footer>
      <BottomBar nav={nav} {...(open === undefined ? {} : { open })} />
    </div>
  );
}

const currentPage = (current: boolean) => (current ? { 'aria-current': 'page' as const } : {});

/**
 * The tabs of a phone. The mark behind the open one glides from tab to tab: one element moved by its
 * own width with a CSS transition, so it needs none of motion's layout features, and the reduced
 * motion of the tokens stops it (DS-4.12).
 */
function BottomBar({ nav, open }: { nav: readonly StoreNavItem[]; open?: string }) {
  const at = nav.findIndex((item) => item.id === open);
  return (
    <nav
      aria-label="Tabs"
      className={cn(
        'fixed inset-x-0 bottom-0 z-header border-t border-border bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden',
        SIDES,
      )}
    >
      <ul className="relative mx-auto flex h-16 max-w-dialog">
        <li
          aria-hidden="true"
          data-tab-mark=""
          className={cn(
            'pointer-events-none absolute inset-y-0 inset-s-0 flex items-start justify-center pt-1.5 transition-[translate,opacity] duration-slow ease-spring',
            at < 0 && 'opacity-0',
          )}
          style={{
            width: `${String(100 / Math.max(nav.length, 1))}%`,
            translate: `${String(Math.max(at, 0) * 100)}% 0`,
          }}
        >
          <span className="h-8 w-16 rounded-full bg-brand-subtle" />
        </li>
        {nav.map((item) => (
          <li key={item.id} className="relative min-w-0 flex-1">
            <Link
              href={item.href}
              variant="quiet"
              {...currentPage(item.id === open)}
              className="group/tab flex h-full flex-col items-center gap-1 rounded-md pt-2 text-xs font-medium text-foreground-muted no-underline data-focus-visible:-outline-offset-4 data-hovered:text-foreground data-hovered:no-underline data-pressed:scale-96 aria-[current=page]:font-semibold aria-[current=page]:text-brand-subtle-foreground"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-7 items-center justify-center transition-[scale] duration-base ease-spring group-aria-[current=page]/tab:scale-110"
              >
                {item.icon}
              </span>
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
