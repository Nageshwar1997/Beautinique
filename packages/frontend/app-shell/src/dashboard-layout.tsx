import { filterNav, usePermissions, type NavNode } from '@beautinique/frontend-authz';
import {
  DialogTrigger,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuSection,
  MenuSeparator,
  MenuTrigger,
  Sheet,
  ThemeToggle,
  Tooltip,
  TooltipTrigger,
  cn,
} from '@beautinique/frontend-components';
import {
  BrandMark,
  ChevronLeftIcon,
  ChevronRightIcon,
  HelpIcon,
  InfoIcon,
  MenuIcon,
  SecurityIcon,
  SignOutIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation } from 'react-router';

import { isCurrent } from './nav.ts';
import { useScrollRoom } from './scroll-room.ts';

// The layout of the staff apps (docs/DESIGN.md DS-5.6, D-503) and of the partner apps, such as
// Seller (DS-5.5, D-551): a 64 px header with the logo and the app's name, which lead home
// (DS-5.9, DS-7.3), the theme and the account menu; a sidebar of 256 px that folds to 72 px of icons; and
// below `lg` a top bar with the nav in a Sheet. The sidebar shows only what the person can open.

/** An item of the nav: a page, or a group of pages. */
export interface ShellNavItem extends NavNode<ShellNavItem> {
  id: string;
  label: string;
  /** A page of the app. A group has `children` instead. */
  href?: string;
  /** Other pages of the item, outside its `href`, such as `['/orders']` of an item at `/`. */
  under?: readonly string[];
  /** An icon from `@beautinique/frontend-icons`, 20 px; the folded sidebar shows it alone. */
  icon?: ReactNode;
  /** After the label, such as how many wait: a `Badge`, whose words are in the link's name. */
  badge?: ReactNode;
}

export interface ShellAccount {
  /** The person's name; without it the menu says "Signed in as" above the email. */
  name?: string;
  email: string;
}

/** The localStorage key of the folded sidebar: a choice of the screen, never the person's data. */
export const SIDEBAR_STORAGE_KEY = 'bq-sidebar';

const sidebarListeners = new Set<() => void>();
/** Only when storage is blocked: then the choice lasts for this page. */
let foldedInMemory = false;

function readFolded(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'folded';
  } catch {
    return foldedInMemory;
  }
}

function setFolded(folded: boolean): void {
  foldedInMemory = folded;
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, folded ? 'folded' : 'open');
  } catch {
    // Storage is blocked: the memory above keeps it.
  }
  for (const listener of sidebarListeners) listener();
}

// Every sidebar of the page, and the other tabs through the storage event.
function subscribeFolded(listener: () => void): () => void {
  sidebarListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === SIDEBAR_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function useFolded(): boolean {
  return useSyncExternalStore(subscribeFolded, readFolded, () => false);
}

const initials = (label: string) =>
  label
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

interface NavListProps {
  items: readonly ShellNavItem[];
  folded: boolean;
  onNavigate?: () => void;
}

function NavList({ items, folded, onNavigate }: NavListProps) {
  const { pathname } = useLocation();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) =>
        item.children ? (
          <li key={item.id} className="mt-3 flex flex-col gap-1 first:mt-0">
            <p
              className={cn(
                'px-3 text-xs font-semibold tracking-wide text-foreground-muted uppercase',
                folded && 'sr-only',
              )}
            >
              {item.label}
            </p>
            <NavList
              items={item.children}
              folded={folded}
              {...(onNavigate ? { onNavigate } : {})}
            />
          </li>
        ) : item.href === undefined ? null : (
          <li key={item.id}>
            <NavLink
              item={item}
              href={item.href}
              current={[item.href, ...(item.under ?? [])].some((each) => isCurrent(each, pathname))}
              folded={folded}
              {...(onNavigate ? { onNavigate } : {})}
            />
          </li>
        ),
      )}
    </ul>
  );
}

interface NavLinkProps {
  item: ShellNavItem;
  href: string;
  current: boolean;
  folded: boolean;
  onNavigate?: () => void;
}

function NavLink({ item, href, current, folded, onNavigate }: NavLinkProps) {
  const link = (
    <Link
      href={href}
      variant="quiet"
      {...(current ? { 'aria-current': 'page' as const } : {})}
      {...(onNavigate ? { onPress: onNavigate } : {})}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-md px-3 py-2 font-medium text-foreground no-underline transition-colors duration-fast data-hovered:bg-neutral-subtle data-hovered:no-underline aria-[current=page]:bg-brand-subtle aria-[current=page]:text-brand-subtle-foreground',
        folded && 'relative justify-center px-0',
      )}
    >
      <span aria-hidden="true" className="inline-flex size-5 shrink-0 items-center justify-center">
        {item.icon ?? <span className="text-xs font-semibold">{initials(item.label)}</span>}
      </span>
      <span className={folded ? 'sr-only' : 'truncate'}>{item.label}</span>
      {item.badge === undefined ? null : (
        <>
          {/* The space keeps the words apart in the link's name: "Sellers 3 to answer". */}{' '}
          <span
            className={cn(
              'inline-flex shrink-0 empty:hidden',
              folded ? 'pointer-events-none absolute inset-e-0 top-0' : 'ms-auto',
            )}
          >
            {item.badge}
          </span>
        </>
      )}
    </Link>
  );
  if (!folded) return link;
  return (
    <TooltipTrigger>
      {link}
      <Tooltip placement="end">{item.label}</Tooltip>
    </TooltipTrigger>
  );
}

export interface DashboardLayoutProps {
  /** The app's name in the header, such as "Master" (DS-5.9). */
  appName: string;
  /** The whole nav; the sidebar keeps only what the person can open (DS-5.6). */
  nav: readonly ShellNavItem[];
  account: ShellAccount;
  /** The one place for help (DS-8.10). */
  helpHref: string;
  creditsHref: string;
  /** The person's own security page, such as new recovery codes (D-504). */
  securityHref?: string;
  /** The app's own buttons in the header, before the theme, such as Master's alerts (D-508). */
  actions?: ReactNode;
  onSignOut: () => void;
  /** The `id` of the page's `<main>`, the target of "Skip to content". */
  mainId: string;
  children: ReactNode;
}

/** Room on the page for the sticky header, as tall as it is (`h-16`). */
const HEADER_ROOM = ['scroll-pt-16'];

/** Header, sidebar and the page. */
export function DashboardLayout({
  appName,
  nav,
  account,
  helpHref,
  creditsHref,
  securityHref,
  actions,
  onSignOut,
  mainId,
  children,
}: DashboardLayoutProps) {
  const items = filterNav(nav, usePermissions());
  const folded = useFolded();
  const [menuOpen, setMenuOpen] = useState(false);
  useScrollRoom(HEADER_ROOM);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-header flex h-16 shrink-0 items-center gap-1 border-b border-border bg-surface px-gutter sm:gap-2">
        <DialogTrigger isOpen={menuOpen} onOpenChange={setMenuOpen}>
          <IconButton label="Open menu" icon={<MenuIcon size={20} />} className="lg:hidden" />
          <Sheet side="start" title={`Beautinique ${appName}`}>
            <nav aria-label="Main">
              <NavList
                items={items}
                folded={false}
                onNavigate={() => {
                  setMenuOpen(false);
                }}
              />
            </nav>
          </Sheet>
        </DialogTrigger>
        <Link
          href="/"
          variant="standalone"
          aria-label={`Beautinique ${appName}, home`}
          className="inline-flex h-11 min-w-0 items-center gap-2 font-display text-base leading-tight font-semibold data-hovered:no-underline sm:gap-2.5 sm:text-lg"
        >
          <BrandMark />
          {/* On a phone a name of two words takes two lines beside the buttons, and is never cut. */}
          <span className="min-w-0">{appName}</span>
        </Link>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          {actions}
          <ThemeToggle />
          <MenuTrigger>
            <IconButton label="Account" icon={<UserIcon size={20} />} />
            <Menu
              onAction={(key) => {
                if (key === 'sign-out') onSignOut();
              }}
            >
              <MenuSection title={account.name ?? 'Signed in as'}>
                <MenuItem id="email" isDisabled textValue={account.email}>
                  <span className="text-foreground-muted">{account.email}</span>
                </MenuItem>
              </MenuSection>
              <MenuSeparator />
              {securityHref === undefined ? null : (
                <MenuItem id="security" href={securityHref} icon={<SecurityIcon size={20} />}>
                  Security
                </MenuItem>
              )}
              <MenuItem id="help" href={helpHref} icon={<HelpIcon size={20} />}>
                Help
              </MenuItem>
              <MenuItem id="credits" href={creditsHref} icon={<InfoIcon size={20} />}>
                Credits
              </MenuItem>
              <MenuSeparator />
              <MenuItem id="sign-out" tone="destructive" icon={<SignOutIcon size={20} />}>
                Sign out
              </MenuItem>
            </Menu>
          </MenuTrigger>
        </div>
      </header>
      <div className="flex w-full flex-1">
        <aside
          className={cn(
            'sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col border-e border-border bg-surface transition-[width] duration-base ease-standard lg:flex',
            folded ? 'w-18' : 'w-64',
          )}
        >
          <nav aria-label="Main" className="flex-1 overflow-y-auto p-3">
            <NavList items={items} folded={folded} />
          </nav>
          <div
            className={cn(
              'flex border-t border-border p-3',
              folded ? 'justify-center' : 'justify-end',
            )}
          >
            <IconButton
              variant="ghost"
              label={folded ? 'Open the sidebar' : 'Fold the sidebar'}
              icon={
                folded ? (
                  <ChevronRightIcon size={20} className="rtl:-scale-x-100" />
                ) : (
                  <ChevronLeftIcon size={20} className="rtl:-scale-x-100" />
                )
              }
              onPress={() => {
                setFolded(!folded);
              }}
            />
          </div>
        </aside>
        <main id={mainId} tabIndex={-1} className="flex min-w-0 flex-1 flex-col focus:outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
