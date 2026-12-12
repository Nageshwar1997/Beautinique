import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderUi } from '../src/index.ts';
import {
  PlaygroundSection,
  PlaygroundShell,
  applyDocumentSettings,
  usePlaygroundSettings,
} from '../src/playground/index.ts';

function Settings() {
  const settings = usePlaygroundSettings();
  return <output>{JSON.stringify(settings)}</output>;
}

const root = document.documentElement;
const settingsShown = () => JSON.parse(screen.getByRole('status').textContent) as unknown;

// jsdom has no matchMedia; a test that needs the system's setting brings its own.
function fakeReducedMotion(initially: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: initially,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    listeners,
    change(matches: boolean) {
      query.matches = matches;
      for (const listener of listeners) listener();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const name of ['data-theme', 'data-contrast', 'data-motion']) root.removeAttribute(name);
});

describe('applyDocumentSettings', () => {
  it('sets the attributes frontend-styles reads, and removes them again', () => {
    applyDocumentSettings(root, { theme: 'dark', highContrast: true, reduceMotion: true });
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(root).toHaveAttribute('data-contrast', 'more');
    expect(root).toHaveAttribute('data-motion', 'reduce');
    applyDocumentSettings(root, { theme: 'system', highContrast: false, reduceMotion: false });
    expect(root).not.toHaveAttribute('data-theme');
    expect(root).not.toHaveAttribute('data-contrast');
    expect(root).not.toHaveAttribute('data-motion');
  });
});

describe('PlaygroundShell', () => {
  it('follows the system by default, with nothing set on <html>', () => {
    renderUi(
      <PlaygroundShell title="Demo">
        <Settings />
      </PlaygroundShell>,
    );
    expect(root).not.toHaveAttribute('data-theme');
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
    expect(settingsShown()).toEqual({ theme: 'system', highContrast: false, reducedMotion: false });
  });

  it('shows a theme already on <html> and leaves it, and follows when the page changes it', async () => {
    root.setAttribute('data-theme', 'dark');
    renderUi(
      <PlaygroundShell title="Demo">
        <Settings />
      </PlaygroundShell>,
    );
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    act(() => {
      root.setAttribute('data-theme', 'light');
    });
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
    });
    expect(settingsShown()).toMatchObject({ theme: 'light' });
  });

  it('switches the theme, high contrast and reduced motion on <html> and for the demo', async () => {
    const { user } = renderUi(
      <PlaygroundShell title="Demo">
        <Settings />
      </PlaygroundShell>,
    );
    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    await user.click(screen.getByRole('checkbox', { name: 'High contrast' }));
    await user.click(screen.getByRole('checkbox', { name: 'Reduce motion' }));
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(root).toHaveAttribute('data-contrast', 'more');
    expect(root).toHaveAttribute('data-motion', 'reduce');
    expect(settingsShown()).toEqual({ theme: 'dark', highContrast: true, reducedMotion: true });

    await user.click(screen.getByRole('radio', { name: 'Light' }));
    await user.click(screen.getByRole('checkbox', { name: 'High contrast' }));
    expect(root).toHaveAttribute('data-theme', 'light');
    expect(root).not.toHaveAttribute('data-contrast');
  });

  it('counts the system asking for less motion as reduced motion, as it changes', () => {
    const system = fakeReducedMotion(true);
    const { unmount } = renderUi(
      <PlaygroundShell title="Demo">
        <Settings />
      </PlaygroundShell>,
    );
    expect(settingsShown()).toMatchObject({ reducedMotion: true });
    act(() => {
      system.change(false);
    });
    expect(settingsShown()).toMatchObject({ reducedMotion: false });
    expect(root).not.toHaveAttribute('data-motion');
    unmount();
    expect(system.listeners.size).toBe(0);
  });

  it('has a skip link to the content and names its pages, marking the current one', () => {
    renderUi(
      <PlaygroundShell
        title="Demo"
        links={[
          { href: '/', label: 'Tokens' },
          { href: '/showcase.html', label: 'Showcase' },
        ]}
      >
        <p>Content</p>
      </PlaygroundShell>,
    );
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    const nav = screen.getByRole('navigation', { name: 'Playground pages' });
    expect(within(nav).getByRole('link', { name: 'Tokens' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Showcase' })).not.toHaveAttribute('aria-current');
  });

  it('gives the content the page width, or the whole screen with layout="full"', () => {
    const { rerender } = renderUi(
      <PlaygroundShell title="Demo">
        <p>Content</p>
      </PlaygroundShell>,
    );
    expect(screen.getByRole('main')).toHaveClass('max-w-page', 'px-gutter');
    rerender(
      <PlaygroundShell title="Demo" layout="full">
        <p>Content</p>
      </PlaygroundShell>,
    );
    expect(screen.getByRole('main')).not.toHaveClass('max-w-page');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('PlaygroundSection', () => {
  it('is a region named by its heading', () => {
    renderUi(
      <PlaygroundSection title="Colors">
        <p>Swatches</p>
      </PlaygroundSection>,
    );
    expect(screen.getByRole('region', { name: 'Colors' })).toContainElement(
      screen.getByText('Swatches'),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Colors' })).toBeInTheDocument();
  });
});

describe('usePlaygroundSettings', () => {
  it('outside a shell gives the defaults', () => {
    renderUi(<Settings />);
    expect(settingsShown()).toEqual({ theme: 'system', highContrast: false, reducedMotion: false });
  });
});
