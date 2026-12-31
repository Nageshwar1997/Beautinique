import { ApiError } from '@beautinique/frontend-api-client';
import type { PermissionName } from '@beautinique/frontend-authz';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogTrigger,
  Link,
  TextField,
} from '@beautinique/frontend-components';
import {
  CartIcon,
  HomeIcon,
  LockIcon,
  MapPointIcon,
  OrdersIcon,
  SecurityIcon,
  UserIcon,
} from '@beautinique/frontend-icons';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import { systemClock } from '@beautinique/shared-clock';
import {
  StrictMode,
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';

import {
  AppRoot,
  CreditsPage,
  MAIN_ID,
  NotFoundState,
  RouteError,
  DashboardShell,
  StoreLayout,
  createShellEvents,
  type ShellNavItem,
  type ShellRouteHandle,
  type StoreNavItem,
} from '../src/index.ts';
import './styles.css';

// A mock of a staff app on this shell (CR-25): the controls on Home change the permissions, the
// banners, the server's sleep and the idle warning; in an app they come from the identity session
// route (ST-8) and the API client.

const PERMISSIONS: readonly { name: PermissionName; label: string }[] = [
  { name: 'identity.staff.read', label: 'See staff' },
  { name: 'identity.staff.invite', label: 'Invite staff' },
  { name: 'audit.entry.read', label: 'Read the audit trail' },
];

const NAV: readonly ShellNavItem[] = [
  { id: 'home', label: 'Home', href: '/', icon: <HomeIcon size={20} /> },
  {
    id: 'people',
    label: 'People',
    children: [
      {
        id: 'staff',
        label: 'Staff',
        href: '/staff',
        icon: <UserIcon size={20} />,
        permission: 'identity.staff.read',
      },
      { id: 'invites', label: 'Invites', href: '/invites', permission: 'identity.staff.invite' },
    ],
  },
  {
    id: 'security',
    label: 'Security',
    children: [
      {
        id: 'audit',
        label: 'Audit trail',
        href: '/audit',
        icon: <SecurityIcon size={20} />,
        permission: 'audit.entry.read',
      },
      { id: 'locked', label: 'Locked page', href: '/locked', icon: <LockIcon size={20} /> },
    ],
  },
];

const STORE_NAV: readonly StoreNavItem[] = [
  { id: 'home', label: 'Home', href: '/store', icon: <HomeIcon size={24} /> },
  { id: 'orders', label: 'Orders', href: '/store/orders', icon: <OrdersIcon size={24} /> },
  { id: 'cart', label: 'Cart', href: '/store/cart', icon: <CartIcon size={24} /> },
  { id: 'account', label: 'Account', href: '/store/account', icon: <UserIcon size={24} /> },
];

const events = createShellEvents();
const slow = new URLSearchParams(window.location.search).has('slow');
const WAKE_URL = new URL(slow ? '/wake?delay=4000' : '/wake', window.location.origin).href;
const IDLE_MINUTES = 30;

interface Demo {
  granted: ReadonlySet<PermissionName>;
  setGranted: Dispatch<SetStateAction<ReadonlySet<PermissionName>>>;
  paused: boolean;
  setPaused: Dispatch<SetStateAction<boolean>>;
  idleAt: Date | null;
  setIdleAt: Dispatch<SetStateAction<Date | null>>;
  signedOut: boolean;
  setSignedOut: Dispatch<SetStateAction<boolean>>;
}

const DemoContext = createContext<Demo | null>(null);
function useDemo(): Demo {
  const demo = useContext(DemoContext);
  if (demo === null) throw new Error('The playground state is missing.');
  return demo;
}

const minutesFromNow = (minutes: number) =>
  new Date(systemClock.now().getTime() + minutes * 60_000);

function Root() {
  const { paused } = useDemo();
  return (
    <AppRoot
      app="Master"
      motion="staff"
      wakeUrl={WAKE_URL}
      events={events}
      {...(paused ? { paused: 'Invites are paused right now. Nothing you started is lost.' } : {})}
    />
  );
}

function Staff() {
  const { granted, idleAt, setIdleAt, setSignedOut } = useDemo();
  return (
    <DashboardShell
      appName="Master"
      nav={NAV}
      account={{ name: 'Asha Rao', email: 'asha@example.com' }}
      helpHref="/help"
      creditsHref="/credits"
      onSignOut={() => {
        setSignedOut(true);
      }}
      permissions={granted}
      askWho="a Super Admin"
      {...(idleAt
        ? {
            idle: {
              idleExpiresAt: idleAt,
              onTouch: () => minutesFromNow(IDLE_MINUTES),
              onIdleTimeout: () => {
                setIdleAt(null);
                setSignedOut(true);
              },
              onSignOut: () => {
                setIdleAt(null);
                setSignedOut(true);
              },
            },
          }
        : {})}
    />
  );
}

/** The Customer app's layout, on the same root. */
function Store() {
  return (
    <StoreLayout
      nav={STORE_NAV}
      homeHref="/store"
      creditsHref="/credits"
      mainId={MAIN_ID}
      controls={
        <Button size="sm" variant="outline" startIcon={<MapPointIcon size={16} />}>
          411001, Pune
        </Button>
      }
    >
      <Outlet />
    </StoreLayout>
  );
}

/** The next answer of `/wake` is slow, and the API's own is a 502. */
function putToSleep() {
  void fetch('/wake/sleep', { method: 'POST' }).then(() => {
    events.serverAsleep();
  });
}

function Home() {
  const demo = useDemo();
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-8 px-gutter py-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-semibold">Shell playground</h1>
        <p className="text-foreground-muted">
          The controls below change what the shell shows. Add <code>?slow</code> to the address to
          see the wake screen on the first load.
        </p>
      </header>
      {demo.signedOut ? (
        <Alert tone="info" title="Signed out.">
          An app goes to sign-in here, with the page to come back to.
        </Alert>
      ) : null}
      <section aria-labelledby="permissions" className="flex flex-col gap-3">
        <h2 id="permissions" className="text-xl font-semibold">
          Permissions
        </h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Permissions of this account</legend>
          {PERMISSIONS.map((permission) => (
            <Checkbox
              key={permission.name}
              isSelected={demo.granted.has(permission.name)}
              onChange={(selected) => {
                demo.setGranted((current) => {
                  const next = new Set(current);
                  if (selected) next.add(permission.name);
                  else next.delete(permission.name);
                  return next;
                });
              }}
            >
              {`${permission.label} (${permission.name})`}
            </Checkbox>
          ))}
        </fieldset>
      </section>
      <section aria-labelledby="notes" className="flex flex-col gap-3">
        <h2 id="notes" className="text-xl font-semibold">
          Banners and the server
        </h2>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            onPress={() => {
              events.appOutdated();
            }}
          >
            Show the update banner
          </Button>
          <Button
            variant="outline"
            onPress={() => {
              demo.setPaused((current) => !current);
            }}
          >
            {demo.paused ? 'Resume invites' : 'Pause invites'}
          </Button>
          <Button variant="outline" onPress={putToSleep}>
            Put the server to sleep
          </Button>
          <DialogTrigger>
            <Button variant="outline">Write a note</Button>
            <Dialog
              title="Write a note"
              description="The server is asleep when this is saved."
              footer={
                <Button variant="primary" onPress={putToSleep}>
                  Save
                </Button>
              }
            >
              <TextField label="Note" />
            </Dialog>
          </DialogTrigger>
        </div>
      </section>
      <section aria-labelledby="idle" className="flex flex-col gap-3">
        <h2 id="idle" className="text-xl font-semibold">
          Idle sign-out
        </h2>
        <p className="text-foreground-muted">
          The warning opens 2 minutes before the end. This sets the end 2 minutes and 5 seconds
          away.
        </p>
        <div>
          <Button
            variant="outline"
            onPress={() => {
              demo.setSignedOut(false);
              demo.setIdleAt(new Date(systemClock.now().getTime() + 125_000));
            }}
          >
            End the session soon
          </Button>
        </div>
      </section>
      <section aria-labelledby="pages" className="flex flex-col gap-3">
        <h2 id="pages" className="text-xl font-semibold">
          Pages
        </h2>
        <ul className="flex flex-col gap-2">
          <li>
            <Link href="/store">The Customer app's layout</Link>
          </li>
          <li>
            <Link href="/broken">A page whose call fails once</Link>
          </li>
          <li>
            <Link href="/nowhere">A page that is not there</Link>
          </li>
          <li>
            <Link href="/locked">A page this account cannot open</Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Page({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-3 px-gutter py-8">
      <h1 className="font-display text-3xl font-semibold">{title}</h1>
      <p className="text-foreground-muted">{body}</p>
    </div>
  );
}

const handle = (value: ShellRouteHandle) => value;

let brokenOnce = true;
const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      {
        path: 'store',
        element: <Store />,
        children: [
          {
            index: true,
            handle: handle({ title: 'Store' }),
            element: <Page title="Store" body="The tabs move to the header from 1024 px." />,
          },
          {
            path: 'orders',
            handle: handle({ title: 'Orders' }),
            element: <Page title="Orders" body="What was bought." />,
          },
          {
            path: 'cart',
            handle: handle({ title: 'Cart' }),
            element: <Page title="Cart" body="What is about to be." />,
          },
          {
            path: 'account',
            handle: handle({ title: 'Your account' }),
            element: <Page title="Your account" body="Who is here." />,
          },
        ],
      },
      {
        element: <Staff />,
        children: [
          {
            errorElement: <RouteError />,
            children: [
              { index: true, handle: handle({ title: 'Home' }), element: <Home /> },
              {
                path: 'staff',
                handle: handle({ title: 'Staff', permission: 'identity.staff.read' }),
                element: <Page title="Staff" body="The people who run the store." />,
              },
              {
                path: 'invites',
                handle: handle({ title: 'Invites', permission: 'identity.staff.invite' }),
                element: <Page title="Invites" body="Invites sent and waiting." />,
              },
              {
                path: 'audit',
                handle: handle({ title: 'Audit trail', permission: 'audit.entry.read' }),
                element: <Page title="Audit trail" body="Who did what, and when." />,
              },
              {
                path: 'locked',
                handle: handle({ title: 'Locked page', permission: 'identity.role.manage' }),
                element: <Page title="Locked page" body="Never shown to this account." />,
              },
              {
                path: 'broken',
                handle: handle({ title: 'Reports' }),
                loader: () => {
                  if (brokenOnce) {
                    brokenOnce = false;
                    throw new ApiError(
                      503,
                      'SERVICE_UNAVAILABLE',
                      'Reports are busy. Try again in a few seconds.',
                      undefined,
                      'req_01JPLAYGROUND503',
                      5,
                    );
                  }
                  return null;
                },
                element: <Page title="Reports" body="The call worked the second time." />,
              },
              {
                path: 'help',
                handle: handle({ title: 'Help' }),
                element: <Page title="Help" body="The one place for help (DS-8.10)." />,
              },
              {
                path: 'credits',
                handle: handle({ title: 'Credits' }),
                element: (
                  <CreditsPage>
                    <IconCredits headingLevel={2} />
                  </CreditsPage>
                ),
              },
              { path: '*', handle: handle({ title: 'Not found' }), element: <NotFoundState /> },
            ],
          },
        ],
      },
    ],
  },
];

const router = createBrowserRouter(routes);

function Playground() {
  const [granted, setGranted] = useState<ReadonlySet<PermissionName>>(
    () => new Set<PermissionName>(['identity.staff.read']),
  );
  const [paused, setPaused] = useState(false);
  const [idleAt, setIdleAt] = useState<Date | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const demo = useMemo<Demo>(
    () => ({ granted, setGranted, paused, setPaused, idleAt, setIdleAt, signedOut, setSignedOut }),
    [granted, paused, idleAt, signedOut],
  );
  return (
    <DemoContext.Provider value={demo}>
      <RouterProvider router={router} />
    </DemoContext.Provider>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Playground />
    </StrictMode>,
  );
}
