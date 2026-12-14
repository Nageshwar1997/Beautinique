import type { PermissionCheck, PermissionName } from './permissions.tsx';

/** An item of a nav: a link, or a group with its own items. */
export interface NavNode<T> {
  /** The permission the item needs. Leave it out for an item everyone sees, like Home. */
  readonly permission?: PermissionName | undefined;
  /** The items of a group. A group shows only when at least one of them shows. */
  readonly children?: readonly T[] | undefined;
}

/**
 * The items this person can open, in the same order: an item shows with its permission, and a
 * group only when it keeps at least one item (docs/DESIGN.md DS-5.6). One pass over the tree, O(n).
 * Items that show keep their object; a group that loses items is a new object with those it keeps.
 */
export function filterNav<T extends NavNode<T>>(items: readonly T[], check: PermissionCheck): T[] {
  const kept: T[] = [];
  for (const item of items) {
    if (item.permission !== undefined && !check.can(item.permission)) continue;
    if (item.children === undefined) {
      kept.push(item);
      continue;
    }
    const children = filterNav(item.children, check);
    if (children.length === 0) continue;
    kept.push(children.length === item.children.length ? item : { ...item, children });
  }
  return kept;
}
