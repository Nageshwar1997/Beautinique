import {
  PermissionsProvider,
  usePermissions,
  type PermissionName,
} from '@beautinique/frontend-authz';
import type { ReactNode } from 'react';
import { Outlet, useMatches } from 'react-router';

import { PermissionDenied } from './errors.tsx';
import { routePermissions } from './handle.ts';
import { IdleWatcher, type IdleWatcherProps } from './idle.tsx';
import { MAIN_ID } from './root.tsx';
import { DashboardLayout, type DashboardLayoutProps } from './dashboard-layout.tsx';

/** A route's permission, checked before its page shows; the server decides on every call. */
function RouteGuard({ askWho, children }: { askWho?: string; children: ReactNode }) {
  const check = usePermissions();
  const missing = routePermissions(useMatches()).find((permission) => !check.can(permission));
  if (missing === undefined) return <>{children}</>;
  return <PermissionDenied permission={missing} {...(askWho ? { askWho } : {})} />;
}

export interface DashboardShellProps extends Omit<DashboardLayoutProps, 'mainId' | 'children'> {
  /** The person's permissions in this app, from the session route (kept only in memory). */
  permissions: Iterable<PermissionName>;
  /** The idle warning (DS-6.10), once the session route gives its end time. */
  idle?: IdleWatcherProps;
  /** Who gives a missing permission, on PermissionDenied. */
  askWho?: string;
  /** The pages. @default <Outlet /> */
  children?: ReactNode;
}

/** The signed-in layout route of a dashboard app: permissions, header, sidebar, guard and idle. */
export function DashboardShell({
  permissions,
  idle,
  askWho,
  children,
  ...layout
}: DashboardShellProps) {
  return (
    <PermissionsProvider permissions={permissions}>
      <DashboardLayout {...layout} mainId={MAIN_ID}>
        <RouteGuard {...(askWho ? { askWho } : {})}>{children ?? <Outlet />}</RouteGuard>
      </DashboardLayout>
      {idle ? <IdleWatcher {...idle} /> : null}
    </PermissionsProvider>
  );
}
