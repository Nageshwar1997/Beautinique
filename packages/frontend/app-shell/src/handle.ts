import type { PermissionName } from '@beautinique/frontend-authz';
import type { UIMatch } from 'react-router';

/** What a route tells the shell, in its `handle` (D-503). */
export interface ShellRouteHandle {
  /** The page's name: the tab says "<title> · <App>" (docs/DESIGN.md DS-8.7). */
  title?: string;
  /**
   * The permission the page needs. Without it the shell shows PermissionDenied; the server still
   * decides on every call (docs/RULES.md CR-29). A child route needs its parents' permissions too.
   */
  permission?: PermissionName;
}

function handleOf(match: UIMatch): ShellRouteHandle {
  const { handle } = match;
  if (typeof handle !== 'object' || handle === null) return {};
  const { title, permission } = handle as Record<string, unknown>;
  return {
    ...(typeof title === 'string' && title !== '' ? { title } : {}),
    ...(typeof permission === 'string' ? { permission: permission as PermissionName } : {}),
  };
}

/** "<Page> · <App>" from the deepest route with a title; the app's name alone without one. */
export function pageTitle(matches: readonly UIMatch[], app: string): string {
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const title = match === undefined ? undefined : handleOf(match).title;
    if (title !== undefined) return `${title} · ${app}`;
  }
  return app;
}

/** Every permission the matched routes need, parents first, each once. */
export function routePermissions(matches: readonly UIMatch[]): PermissionName[] {
  const seen = new Set<PermissionName>();
  for (const match of matches) {
    const { permission } = handleOf(match);
    if (permission !== undefined) seen.add(permission);
  }
  return [...seen];
}
