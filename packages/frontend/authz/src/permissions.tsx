import type { PermissionDefinition } from '@beautinique/shared-contracts';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** A permission's name, `<service>.<resource>.<action>` (docs/ARCHITECTURE.md §11 rule 1). */
export type PermissionName = PermissionDefinition['name'];

/**
 * The checks of one person's permissions. The screen only hides what they cannot do: the server
 * decides on every call, whatever the screen shows (docs/RULES.md CR-29).
 */
export interface PermissionCheck {
  /** They have this permission. */
  can: (name: PermissionName) => boolean;
  /** They have at least one of these. An empty list is never allowed. */
  canAny: (names: readonly PermissionName[]) => boolean;
  /** They have every one of these. An empty list is never allowed. */
  canAll: (names: readonly PermissionName[]) => boolean;
}

/** The checks of a list of permissions: a `Set`, so every check is one lookup (docs/RULES.md CR-40). */
export function createPermissionCheck(permissions: Iterable<PermissionName>): PermissionCheck {
  const granted: ReadonlySet<PermissionName> = new Set(permissions);
  const can = (name: PermissionName) => granted.has(name);
  return {
    can,
    canAny: (names) => names.some(can),
    canAll: (names) => names.length > 0 && names.every(can),
  };
}

// Without a provider nothing is allowed: a screen that forgot it shows less, never more.
const NOTHING = createPermissionCheck([]);
const PermissionsContext = createContext<PermissionCheck>(NOTHING);

export interface PermissionsProviderProps {
  /**
   * The person's permissions in this app. The app gives them: from the identity session route,
   * kept only in memory (docs/RULES.md CR-25, CR-28).
   */
  permissions: Iterable<PermissionName>;
  children: ReactNode;
}

/** Gives the permissions to the screens under it. Without it, every check says no. */
export function PermissionsProvider({ permissions, children }: PermissionsProviderProps) {
  const check = useMemo(() => createPermissionCheck(permissions), [permissions]);
  return <PermissionsContext.Provider value={check}>{children}</PermissionsContext.Provider>;
}

/** The checks of the person on this screen, for a list or a `filterNav`. */
export function usePermissions(): PermissionCheck {
  return useContext(PermissionsContext);
}

/** They have this permission. */
export function useCan(name: PermissionName): boolean {
  return usePermissions().can(name);
}

/** They have at least one of these. */
export function useCanAny(names: readonly PermissionName[]): boolean {
  return usePermissions().canAny(names);
}

/** They have every one of these. */
export function useCanAll(names: readonly PermissionName[]): boolean {
  return usePermissions().canAll(names);
}

/** One permission, any of a list, or all of a list. */
export type PermissionRule =
  | { permission: PermissionName; anyOf?: never; allOf?: never }
  | { anyOf: readonly PermissionName[]; permission?: never; allOf?: never }
  | { allOf: readonly PermissionName[]; permission?: never; anyOf?: never };

/** The rule holds for these checks. */
export function allows(check: PermissionCheck, rule: PermissionRule): boolean {
  if (rule.permission !== undefined) return check.can(rule.permission);
  if (rule.anyOf !== undefined) return check.canAny(rule.anyOf);
  return check.canAll(rule.allOf);
}

export type CanProps = PermissionRule & {
  children: ReactNode;
  /** What shows instead. Leave it out, and nothing shows: a button they cannot use is hidden. */
  fallback?: ReactNode;
};

/**
 * Shows its children only to a person with the permission. A button without the permission is
 * hidden, not disabled (docs/DESIGN.md DS-5.6): a disabled button would show the map of
 * permissions.
 */
export function Can({ children, fallback = null, ...rule }: CanProps) {
  return <>{allows(usePermissions(), rule) ? children : fallback}</>;
}

export type RequirePermissionProps = PermissionRule & {
  children: ReactNode;
  /** The page shown without the permission: the shell's PermissionDenied. */
  fallback: ReactNode;
};

/**
 * Guards a page: without the permission it shows `fallback`. The server still decides on every
 * call, so a page opened by its URL gets a 403 from the API as well (docs/RULES.md CR-29).
 */
export function RequirePermission({ children, fallback, ...rule }: RequirePermissionProps) {
  return <>{allows(usePermissions(), rule) ? children : fallback}</>;
}
