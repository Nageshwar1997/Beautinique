import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  THEME_CHOICES,
  THEME_STORAGE_KEY,
  ThemeToggle,
  readThemeChoice,
  setThemeChoice,
} from '../src/theme.tsx';
import { renderWithUi } from './render.tsx';

const html = document.documentElement;

afterEach(() => {
  setThemeChoice('system');
  localStorage.clear();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'startViewTransition');
  delete html.dataset.motion;
});

describe('ThemeToggle', () => {
  it('moves from the system theme to dark, light and back with one button', async () => {
    const { getByRole, user } = renderWithUi(<ThemeToggle />);
    expect(THEME_CHOICES).toEqual(['system', 'dark', 'light']);
    expect(html).not.toHaveAttribute('data-theme');

    await user.click(getByRole('button', { name: 'System theme. Change to dark theme' }));
    expect(html).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(getByRole('status')).toHaveTextContent('Dark theme on');

    await user.click(getByRole('button', { name: 'Dark theme. Change to light theme' }));
    expect(html).toHaveAttribute('data-theme', 'light');
    expect(getByRole('status')).toHaveTextContent('Light theme on');

    await user.click(getByRole('button', { name: 'Light theme. Change to system theme' }));
    expect(html).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('follows a choice made in another tab of the same app', () => {
    const { getByRole } = renderWithUi(<ThemeToggle variant="outline" />);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
    });
    expect(html).not.toHaveAttribute('data-theme');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY }));
    });
    expect(html).toHaveAttribute('data-theme', 'light');
    expect(getByRole('button', { name: 'Light theme. Change to system theme' })).toHaveClass(
      'border-border-strong',
    );
  });

  it('fades the page with a view transition, but not with reduced motion (DS-4.12)', async () => {
    const startViewTransition = vi.fn((update: () => void) => {
      update();
    });
    Object.defineProperty(document, 'startViewTransition', {
      value: startViewTransition,
      configurable: true,
    });
    const { getByRole, user } = renderWithUi(<ThemeToggle />);
    await user.click(getByRole('button'));
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(html).toHaveAttribute('data-theme', 'dark');

    act(() => {
      html.dataset.motion = 'reduce';
    });
    await user.click(getByRole('button'));
    expect(startViewTransition).toHaveBeenCalledOnce();
    expect(html).toHaveAttribute('data-theme', 'light');
  });
});

describe('the saved choice', () => {
  it('is system when there is none, or it is not a theme', () => {
    expect(readThemeChoice()).toBe('system');
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(readThemeChoice()).toBe('dark');
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readThemeChoice()).toBe('system');
  });

  it('changes the theme for the page even when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readThemeChoice()).toBe('system');
    setThemeChoice('dark');
    expect(html).toHaveAttribute('data-theme', 'dark');
  });
});
