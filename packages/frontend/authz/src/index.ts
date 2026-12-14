// What a person sees by their permissions (D-503): the nav, the buttons and the pages. The screen
// only hides; the server decides on every call (docs/RULES.md CR-29).
export {
  Can,
  PermissionsProvider,
  RequirePermission,
  allows,
  createPermissionCheck,
  useCan,
  useCanAll,
  useCanAny,
  usePermissions,
  type CanProps,
  type PermissionCheck,
  type PermissionName,
  type PermissionRule,
  type PermissionsProviderProps,
  type RequirePermissionProps,
} from './permissions.tsx';
export { filterNav, type NavNode } from './nav.ts';
