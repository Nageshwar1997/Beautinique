import { Alert, Button, Checkbox, Link, UiProvider } from '@beautinique/frontend-components';
import { HomeIcon, LockIcon, PlusIcon, SecurityIcon, UserIcon } from '@beautinique/frontend-icons';
import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import {
  Can,
  PermissionsProvider,
  RequirePermission,
  filterNav,
  usePermissions,
  type NavNode,
  type PermissionName,
} from '../src/index.ts';
import './styles.css';

// A mock of a staff app's nav, buttons and a guarded page (CR-25). The permissions come from the
// switches here; in an app they come from the identity session route (ST-8).

const PERMISSIONS: readonly { name: PermissionName; label: string }[] = [
  { name: 'identity.staff.read', label: 'See staff' },
  { name: 'identity.staff.invite', label: 'Invite staff' },
  { name: 'audit.entry.read', label: 'Read the audit trail' },
  { name: 'logs.request.read', label: 'Read request logs' },
];

interface Item extends NavNode<Item> {
  id: string;
  label: string;
  icon: ReactNode;
}

const NAV: readonly Item[] = [
  { id: 'home', label: 'Home', icon: <HomeIcon size={20} /> },
  { id: 'staff', label: 'Staff', icon: <UserIcon size={20} />, permission: 'identity.staff.read' },
  {
    id: 'security',
    label: 'Security',
    icon: <SecurityIcon size={20} />,
    children: [
      { id: 'audit', label: 'Audit trail', icon: null, permission: 'audit.entry.read' },
      { id: 'logs', label: 'Request logs', icon: null, permission: 'logs.request.read' },
    ],
  },
];

function Nav() {
  const items = filterNav(NAV, usePermissions());
  return (
    <nav aria-label="Main" className="rounded-xl border border-border bg-surface p-3">
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id}>
            <span className="flex items-center gap-3 rounded-md px-3 py-2 font-medium">
              {item.icon}
              {item.label}
            </span>
            {item.children ? (
              <ul className="ms-11 flex flex-col gap-1">
                {item.children.map((child) => (
                  <li key={child.id}>
                    <Link href={`#${child.id}`} variant="quiet">
                      {child.label}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </nav>
  );
}

function AuditPage() {
  return (
    <RequirePermission
      permission="audit.entry.read"
      fallback={
        <Alert tone="warning" title="You can't open the audit trail">
          It needs the permission audit.entry.read. Ask a Super Admin to give it to you.
        </Alert>
      }
    >
      <Alert tone="success" title="Audit trail">
        The page opens: the server still checks the permission on every call.
      </Alert>
    </RequirePermission>
  );
}

function App() {
  const [granted, setGranted] = useState<ReadonlySet<PermissionName>>(
    () => new Set<PermissionName>(['identity.staff.read']),
  );
  return (
    <UiProvider motion="staff">
      <PlaygroundShell title="@beautinique/frontend-authz">
        <h1 className="font-display text-3xl font-semibold">Permissions</h1>
        <PlaygroundSection title="The person's permissions">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-sm text-foreground-muted">
              In an app these come from the session; the server decides on every call.
            </legend>
            {PERMISSIONS.map((permission) => (
              <Checkbox
                key={permission.name}
                isSelected={granted.has(permission.name)}
                onChange={(selected) => {
                  setGranted((current) => {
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
        </PlaygroundSection>
        <PermissionsProvider permissions={granted}>
          <PlaygroundSection title="Nav">
            <Nav />
          </PlaygroundSection>
          <PlaygroundSection title="Buttons">
            <div className="flex flex-wrap gap-3">
              <Button variant="outline">Export list</Button>
              <Can permission="identity.staff.invite">
                <Button variant="gradient" startIcon={<PlusIcon size={20} />}>
                  Invite staff
                </Button>
              </Can>
              <Can
                anyOf={['audit.entry.read', 'logs.request.read']}
                fallback={
                  <p className="flex items-center gap-2 text-sm text-foreground-muted">
                    <LockIcon size={16} /> No security pages for you.
                  </p>
                }
              >
                <Button variant="secondary">Open security</Button>
              </Can>
            </div>
          </PlaygroundSection>
          <PlaygroundSection title="A guarded page">
            <AuditPage />
          </PlaygroundSection>
        </PermissionsProvider>
      </PlaygroundShell>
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
