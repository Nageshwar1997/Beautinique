import { describe, expect, it } from 'vitest';

import {
  createPermissionCheck,
  filterNav,
  type NavNode,
  type PermissionName,
} from '../src/index.ts';

interface Item extends NavNode<Item> {
  id: string;
}

const NAV: readonly Item[] = [
  { id: 'home' },
  { id: 'staff', permission: 'identity.staff.read' },
  {
    id: 'security',
    children: [
      { id: 'audit', permission: 'audit.entry.read' },
      { id: 'logs', permission: 'logs.request.read' },
    ],
  },
  {
    id: 'settings',
    permission: 'identity.setting.read',
    children: [{ id: 'kill-switches', permission: 'identity.switch.read' }],
  },
];

const ids = (items: readonly Item[]): unknown =>
  items.map((item) => (item.children ? { [item.id]: ids(item.children) } : item.id));

describe('filterNav', () => {
  it('keeps only what the person can open, in order', () => {
    const kept = filterNav(NAV, createPermissionCheck(['identity.staff.read', 'audit.entry.read']));
    expect(ids(kept)).toEqual(['home', 'staff', { security: ['audit'] }]);
  });

  it('hides a group that keeps no item, and one without its own permission', () => {
    const kept = filterNav(NAV, createPermissionCheck(['identity.switch.read']));
    expect(ids(kept)).toEqual(['home']);
  });

  it('keeps the same objects when nothing is lost, and new groups when items are', () => {
    const all = createPermissionCheck([
      'identity.staff.read',
      'audit.entry.read',
      'logs.request.read',
      'identity.setting.read',
      'identity.switch.read',
    ]);
    const kept = filterNav(NAV, all);
    expect(kept).toEqual(NAV);
    kept.forEach((item, index) => {
      expect(item).toBe(NAV[index]);
    });
    const some = filterNav(NAV, createPermissionCheck(['logs.request.read']));
    expect(some[1]).not.toBe(NAV[2]);
    expect(some[1]?.children).toEqual([{ id: 'logs', permission: 'logs.request.read' }]);
  });

  it('shows nothing that needs a permission without a provider', () => {
    expect(ids(filterNav(NAV, createPermissionCheck([])))).toEqual(['home']);
  });

  it('goes through 10,000 items in one pass (docs/RULES.md CR-40)', () => {
    const groups: Item[] = Array.from({ length: 100 }, (_, group) => ({
      id: `g${String(group)}`,
      children: Array.from({ length: 100 }, (_, item) => ({
        id: `g${String(group)}-${String(item)}`,
        permission: `catalog.p${String(item % 10)}.read` as PermissionName,
      })),
    }));
    const granted: PermissionName[] = ['catalog.p0.read', 'catalog.p5.read'];
    const started = performance.now();
    const kept = filterNav(groups, createPermissionCheck(granted));
    const took = performance.now() - started;
    expect(kept).toHaveLength(100);
    expect(kept.every((group) => group.children?.length === 20)).toBe(true);
    expect(took).toBeLessThan(200);
  });
});
