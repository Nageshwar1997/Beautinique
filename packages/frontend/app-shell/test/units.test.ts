import { createHash } from 'node:crypto';
import { runInThisContext } from 'node:vm';

import type { UIMatch } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  THEME_BOOT_SCRIPT,
  THEME_BOOT_SCRIPT_HASH,
  createShellEvents,
  isCurrent,
  pageTitle,
  readReturnTo,
  routePermissions,
  safeReturnTo,
  signInPath,
  wakeProgress,
} from '../src/index.ts';
import { themeBoot } from '../src/vite.ts';

describe('the page to come back to after sign-in (SR-021)', () => {
  it.each([
    ['/staff', '/staff'],
    ['/staff/asha?tab=roles#audit', '/staff/asha?tab=roles#audit'],
    ['/a/../b', '/b'],
  ])('keeps a path of this app: %s', (value, kept) => {
    expect(safeReturnTo(value)).toBe(kept);
  });

  it.each([
    'https://evil.example/staff',
    '//evil.example/staff',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    'staff',
    '/sta\nff',
    '/sign-in',
    '',
  ])('never keeps another host or a strange path: %j', (value) => {
    expect(safeReturnTo(value)).toBe('/');
  });

  it('reads nothing as home', () => {
    expect(safeReturnTo(null)).toBe('/');
    expect(safeReturnTo(undefined)).toBe('/');
  });

  it('builds and reads the sign-in link', () => {
    expect(signInPath('/staff?page=2')).toBe('/sign-in?returnTo=%2Fstaff%3Fpage%3D2');
    expect(signInPath('/')).toBe('/sign-in');
    expect(signInPath('https://evil.example')).toBe('/sign-in');
    expect(readReturnTo('?returnTo=%2Fstaff%3Fpage%3D2')).toBe('/staff?page=2');
    expect(readReturnTo('?returnTo=%2F%2Fevil.example')).toBe('/');
    expect(readReturnTo('', '/login')).toBe('/');
    expect(signInPath('/login', '/login')).toBe('/login');
  });
});

const match = (handle: unknown): UIMatch => ({
  id: 'r',
  pathname: '/',
  params: {},
  loaderData: undefined,
  handle,
});

describe('the route handles (DS-8.7)', () => {
  it('titles the tab from the deepest route with a title', () => {
    expect(
      pageTitle([match({ title: 'Staff' }), match({}), match({ title: 'Asha' })], 'Master'),
    ).toBe('Asha · Master');
    expect(pageTitle([match({ title: 'Staff' }), match(null)], 'Master')).toBe('Staff · Master');
    expect(pageTitle([match('nonsense'), match({ title: '' })], 'Master')).toBe('Master');
  });

  it('collects every permission of the matched routes, each once', () => {
    expect(
      routePermissions([
        match({ permission: 'identity.staff.read' }),
        match({ permission: 'identity.staff.read' }),
        match({ permission: 'audit.entry.read', title: 'Audit' }),
        match({ permission: 7 }),
      ]),
    ).toEqual(['identity.staff.read', 'audit.entry.read']);
  });

  it('marks a nav item current for its page and the pages under it', () => {
    expect(isCurrent('/staff', '/staff')).toBe(true);
    expect(isCurrent('/staff', '/staff/asha')).toBe(true);
    expect(isCurrent('/staff', '/staffing')).toBe(false);
    expect(isCurrent('/', '/staff')).toBe(false);
    expect(isCurrent('/', '/')).toBe(true);
  });
});

describe('the theme before the first paint (SR-005)', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    vi.restoreAllMocks();
  });

  it("the CSP hash is the script's own", () => {
    const hash = createHash('sha256').update(THEME_BOOT_SCRIPT, 'utf8').digest('base64');
    expect(THEME_BOOT_SCRIPT_HASH).toBe(`sha256-${hash}`);
  });

  it('puts a saved pick on <html>, and nothing without one', () => {
    localStorage.setItem('bq-theme', 'dark');
    runInThisContext(THEME_BOOT_SCRIPT);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    document.documentElement.removeAttribute('data-theme');
    localStorage.setItem('bq-theme', 'purple');
    runInThisContext(THEME_BOOT_SCRIPT);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('does not throw when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => {
      runInThisContext(THEME_BOOT_SCRIPT);
    }).not.toThrow();
  });

  it('the Vite plugin puts it first in <head>, inline', () => {
    const plugin = themeBoot();
    expect(plugin.name).toBe('beautinique-theme-boot');
    expect(plugin.transformIndexHtml.order).toBe('pre');
    expect(plugin.transformIndexHtml.handler()).toEqual([
      { tag: 'script', children: THEME_BOOT_SCRIPT, injectTo: 'head-prepend' },
    ]);
  });
});

describe('the shell events', () => {
  it('tells a 426 once, and every sleeping server', () => {
    const events = createShellEvents();
    const listener = vi.fn();
    const stop = events.subscribe(listener);
    events.appOutdated();
    events.appOutdated();
    events.serverAsleep();
    events.serverAsleep();
    expect(events.snapshot()).toEqual({ outdated: true, asleep: 2 });
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    events.serverAsleep();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe('the wake progress', () => {
  it('moves fast, then slower, and never reaches the end', () => {
    expect(wakeProgress(0)).toBe(0);
    expect(wakeProgress(60_000)).toBeGreaterThanOrEqual(85);
    expect(wakeProgress(60_000)).toBeLessThan(95);
    expect(wakeProgress(10 * 60_000)).toBeLessThanOrEqual(95);
  });
});
