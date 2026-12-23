import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as theme from '../src/theme.tsx';
import { renderWithUi } from './render.tsx';

const html = document.documentElement;

afterEach(() => {
  localStorage.clear();
  html.removeAttribute('data-theme');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
  delete html.dataset.motion;
});

/** A system that says light, dark (`false`) or neither (`null`); the setter changes it later. */
function stubSystem(light: boolean | null): (next: boolean | null) => void {
  const listeners = new Set<() => void>();
  let now = light;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      if (query === '(prefers-color-scheme: light)') return now === true;
      if (query === '(prefers-color-scheme: dark)') return now === false;
      return false;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return (next) => {
    now = next;
    act(() => {
      for (const listener of listeners) listener();
    });
  };
}

describe('ThemeToggle', () => {
  it('shows the system theme before a pick: light when it says light, dark otherwise', () => {
    const setSystem = stubSystem(true);
    const { getByRole } = renderWithUi(<theme.ThemeToggle />);
    expect(theme.THEME_CHOICES).toEqual(['dark', 'light']);
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toBeVisible();
    expect(html).not.toHaveAttribute('data-theme');

    setSystem(false);
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toBeVisible();
    setSystem(null);
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toBeVisible();
    setSystem(true);
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toBeVisible();
  });

  it('is dark where the browser cannot tell the system theme', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { getByRole } = renderWithUi(<theme.ThemeToggle />);
    expect(theme.systemTheme()).toBe('dark');
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toBeVisible();
  });

  it('ThemeButton is the same button without a tooltip', async () => {
    stubSystem(true);
    const { getByRole, queryByRole, user } = renderWithUi(<theme.ThemeButton />);
    await user.tab();
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toHaveFocus();
    expect(queryByRole('tooltip')).toBeNull();
    await user.keyboard('{Enter}');
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toHaveFocus();
    expect(getByRole('status')).toHaveTextContent('Dark theme on');
  });

  it('moves between dark and light with one button, and the pick stays', async () => {
    const setSystem = stubSystem(true);
    const { getByRole, user } = renderWithUi(<theme.ThemeToggle />);

    await user.click(getByRole('button', { name: 'Light theme. Change to dark theme' }));
    expect(html).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(theme.THEME_STORAGE_KEY)).toBe('dark');
    expect(getByRole('status')).toHaveTextContent('Dark theme on');

    // The system changing no longer moves a picked theme.
    setSystem(true);
    expect(html).toHaveAttribute('data-theme', 'dark');

    await user.click(getByRole('button', { name: 'Dark theme. Change to light theme' }));
    expect(html).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(theme.THEME_STORAGE_KEY)).toBe('light');
    expect(getByRole('status')).toHaveTextContent('Light theme on');
    setSystem(false);
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toBeVisible();
  });

  it('puts a saved pick on the page as it opens, whatever the system says', () => {
    stubSystem(false);
    localStorage.setItem(theme.THEME_STORAGE_KEY, 'light');
    const { getByRole } = renderWithUi(<theme.ThemeToggle />);
    expect(html).toHaveAttribute('data-theme', 'light');
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toBeVisible();
  });

  it('follows a pick made in another tab of the same app', () => {
    stubSystem(false);
    const { getByRole } = renderWithUi(<theme.ThemeToggle variant="outline" />);
    localStorage.setItem(theme.THEME_STORAGE_KEY, 'light');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
    });
    expect(html).not.toHaveAttribute('data-theme');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: theme.THEME_STORAGE_KEY }));
    });
    expect(html).toHaveAttribute('data-theme', 'light');
    expect(getByRole('button', { name: 'Light theme. Change to dark theme' })).toHaveClass(
      'border-border-strong',
    );
    // Storage cleared in the other tab: the system's theme again.
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(html).not.toHaveAttribute('data-theme');
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toBeVisible();
  });

  it('fades the page with a view transition, but not with reduced motion (DS-4.12)', async () => {
    stubSystem(false);
    const startViewTransition = vi.fn((update: () => void) => {
      update();
    });
    Object.defineProperty(document, 'startViewTransition', {
      value: startViewTransition,
      configurable: true,
    });
    const { getByRole, user } = renderWithUi(<theme.ThemeToggle />);
    await user.click(getByRole('button'));
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(html).toHaveAttribute('data-theme', 'light');

    act(() => {
      html.dataset.motion = 'reduce';
    });
    await user.click(getByRole('button'));
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(html).toHaveAttribute('data-theme', 'dark');
  });

  it('shows a theme that something else put on the page', async () => {
    stubSystem(false);
    const { findByRole } = renderWithUi(<theme.ThemeToggle />);
    act(() => {
      html.setAttribute('data-theme', 'light');
    });
    expect(await findByRole('button', { name: 'Light theme. Change to dark theme' })).toBeVisible();
  });
});

describe('the saved pick', () => {
  it('is none before the first, or when it is not dark or light', () => {
    expect(theme.readThemeChoice()).toBeNull();
    localStorage.setItem(theme.THEME_STORAGE_KEY, 'dark');
    expect(theme.readThemeChoice()).toBe('dark');
    localStorage.setItem(theme.THEME_STORAGE_KEY, 'system');
    expect(theme.readThemeChoice()).toBeNull();
    localStorage.setItem(theme.THEME_STORAGE_KEY, 'sepia');
    expect(theme.readThemeChoice()).toBeNull();
  });

  it('changes the theme for the page even when storage is blocked', () => {
    stubSystem(true);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(theme.readThemeChoice()).toBeNull();
    const { getByRole } = renderWithUi(<theme.ThemeToggle />);
    act(() => {
      theme.setThemeChoice('dark');
    });
    expect(html).toHaveAttribute('data-theme', 'dark');
    expect(getByRole('button', { name: 'Dark theme. Change to light theme' })).toBeVisible();
  });
});
