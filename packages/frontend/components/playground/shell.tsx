import {
  HomeIcon,
  MenuIcon,
  NotificationsIcon,
  PlusIcon,
  SecurityIcon,
  SettingsIcon,
  SignOutIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import { PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogTrigger,
  Divider,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuSection,
  MenuSeparator,
  MenuTrigger,
  Sheet,
  Skeleton,
  TextField,
  ThemeToggle,
  ToastRegion,
  Tooltip,
  TooltipTrigger,
  UiProvider,
  createToastQueue,
  type BadgeTone,
} from '../src/index.ts';
import './styles.css';

// A mock of the Master app's shell (CR-25): only this package's components and the tokens. The
// real shell, with the router, the session and the permissions, is `frontend-app-shell` (ST-7).

const LINKS = [
  { href: '/', label: 'Components' },
  { href: '/shell.html', label: 'Master shell mock' },
];

const toasts = createToastQueue();

const NAV: readonly { href: string; label: string; icon: ReactNode; current?: boolean }[] = [
  { href: '#home', label: 'Home', icon: <HomeIcon size={20} />, current: true },
  { href: '#staff', label: 'Staff', icon: <UserIcon size={20} /> },
  { href: '#security', label: 'Security', icon: <SecurityIcon size={20} /> },
  { href: '#settings', label: 'Settings', icon: <SettingsIcon size={20} /> },
];

const STAFF: readonly { name: string; role: string; status: string; tone: BadgeTone }[] = [
  { name: 'Asha Verma', role: 'Catalog admin', status: 'Active', tone: 'success' },
  { name: 'Rohan Mehta', role: 'Finance admin', status: 'Setup pending', tone: 'warning' },
  { name: 'Kavya Iyer', role: 'Support lead', status: 'Locked', tone: 'error' },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {NAV.map((item) => (
        <li key={item.href}>
          <Link
            href={item.href}
            variant="quiet"
            {...(item.current ? { 'aria-current': 'page' as const } : {})}
            className="flex items-center gap-3 rounded-md px-3 py-2 font-medium no-underline data-hovered:bg-neutral-subtle data-hovered:no-underline aria-[current=page]:bg-brand-subtle aria-[current=page]:text-brand-subtle-foreground"
            {...(onNavigate ? { onPress: onNavigate } : {})}
          >
            {item.icon}
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TopBar() {
  return (
    <div className="flex items-center gap-2 border-b border-border bg-surface px-gutter py-2">
      <DialogTrigger>
        <IconButton label="Open menu" icon={<MenuIcon size={20} />} className="lg:hidden" />
        <Sheet side="start" title="Beautinique Master">
          {(close) => (
            <nav aria-label="Main">
              <NavLinks onNavigate={close} />
            </nav>
          )}
        </Sheet>
      </DialogTrigger>
      <p className="font-display text-lg font-semibold text-brand-text">Master</p>
      <div className="ms-auto flex items-center gap-1">
        <ThemeToggle />
        <TooltipTrigger>
          <div className="relative">
            <IconButton label="Notifications, 3 new" icon={<NotificationsIcon size={20} />} />
            <Badge
              tone="brand"
              aria-hidden="true"
              className="pointer-events-none absolute -inset-e-0.5 -top-0.5 px-1.5"
            >
              3
            </Badge>
          </div>
          <Tooltip>3 new since you last looked</Tooltip>
        </TooltipTrigger>
        <MenuTrigger>
          <IconButton label="Account" icon={<UserIcon size={20} />} />
          <Menu
            onAction={(key) => {
              toasts.add({
                title: key === 'sign-out' ? 'Signed out (mock)' : `Opened ${String(key)} (mock)`,
              });
            }}
          >
            <MenuSection title="Asha Verma">
              <MenuItem id="profile" icon={<UserIcon size={20} />}>
                Profile
              </MenuItem>
              <MenuItem id="security" icon={<SecurityIcon size={20} />}>
                Security
              </MenuItem>
            </MenuSection>
            <MenuSeparator />
            <MenuItem id="sign-out" tone="destructive" icon={<SignOutIcon size={20} />}>
              Sign out
            </MenuItem>
          </Menu>
        </MenuTrigger>
      </div>
    </div>
  );
}

function InviteDialog() {
  return (
    <DialogTrigger>
      <Button variant="gradient" startIcon={<PlusIcon size={20} />}>
        Invite staff
      </Button>
      <Dialog
        title="Invite staff"
        description="They get an email to set a password and an authenticator."
      >
        {(close) => (
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              close();
              toasts.add({ title: 'Invite sent (mock)', tone: 'success' });
            }}
          >
            <TextField label="Work email" type="email" isRequired autoComplete="off" />
            <div className="flex flex-wrap justify-end gap-3">
              <Button variant="ghost" onPress={close}>
                Cancel
              </Button>
              <Button type="submit">Send invite</Button>
            </div>
          </form>
        )}
      </Dialog>
    </DialogTrigger>
  );
}

function StaffList({ loading }: { loading: boolean }) {
  if (loading) {
    return (
      <ul className="flex flex-col divide-y divide-border">
        {STAFF.map((person) => (
          <li key={person.name} className="flex items-center gap-4 py-3">
            <Skeleton shape="circle" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="w-40 max-w-full" />
              <Skeleton className="w-24 max-w-full" />
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-border">
      {STAFF.map((person) => (
        <li key={person.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <span
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-subtle font-semibold text-brand-subtle-foreground"
          >
            {person.name
              .split(' ')
              .map((part) => part[0])
              .join('')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{person.name}</p>
            <p className="text-sm text-foreground-muted">{person.role}</p>
          </div>
          <Badge tone={person.tone} dot>
            {person.status}
          </Badge>
          <DialogTrigger>
            <Button variant="outline" size="sm">
              Lock
            </Button>
            <Dialog
              role="alertdialog"
              title={`Lock ${person.name}?`}
              description="They are signed out everywhere at once and can't sign in until unlocked."
            >
              {(close) => (
                <div className="flex flex-wrap justify-end gap-3">
                  <Button variant="outline" onPress={close}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onPress={() => {
                      close();
                      toasts.add({ title: `${person.name} locked (mock)`, tone: 'success' });
                    }}
                  >
                    Lock account
                  </Button>
                </div>
              )}
            </Dialog>
          </DialogTrigger>
        </li>
      ))}
    </ul>
  );
}

function App() {
  const [loading, setLoading] = useState(false);
  return (
    <UiProvider motion="staff">
      <PlaygroundShell title="Master shell mock" links={LINKS} layout="full">
        <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-background">
          <TopBar />
          <div className="mx-auto flex w-full max-w-max flex-1">
            <nav
              aria-label="Main"
              className="hidden w-64 shrink-0 border-e border-border bg-surface p-4 lg:block"
            >
              <NavLinks />
            </nav>
            <div className="flex min-w-0 flex-1 flex-col gap-6 px-gutter py-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-3xl font-semibold">Staff</h1>
                  <p className="text-foreground-muted">Who can sign in to the staff apps.</p>
                </div>
                <InviteDialog />
              </div>
              <Alert tone="warning" title="1 person has not finished setup">
                Rohan Mehta has not set an authenticator yet. The invite ends in 2 days.
              </Alert>
              <section
                aria-labelledby="staff-heading"
                aria-busy={loading}
                className="rounded-xl border border-border bg-surface p-4 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="staff-heading" className="text-xl font-semibold">
                    Team
                  </h2>
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => {
                      setLoading((value) => !value);
                    }}
                  >
                    {loading ? 'Show the list' : 'Show loading'}
                  </Button>
                </div>
                <Divider className="my-3" />
                <StaffList loading={loading} />
              </section>
            </div>
          </div>
        </div>
      </PlaygroundShell>
      <ToastRegion queue={toasts} />
    </UiProvider>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
