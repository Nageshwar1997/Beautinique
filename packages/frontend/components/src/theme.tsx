import { MoonIcon, SunIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import { useState, useSyncExternalStore } from 'react';

import { IconButton, type IconButtonProps } from './button.tsx';
import { Tooltip, TooltipTrigger } from './popover.tsx';
import { useMotionPreset, useReducedMotionWish } from './provider.tsx';

// The theme of an app (DS-3.1, D-498): dark or light. Until the person picks one it is the
// system's: light when the system says light, dark when it says dark or nothing; and it follows the
// system as that changes. Once picked, the theme stays. `frontend-styles` reads the pick from
// `<html data-theme>`, and with no attribute does the same with the system. The pick is kept per
// app host, so each app remembers its own.

export type ThemeChoice = 'dark' | 'light';

/** The two themes; a press of the toggle moves to the other. */
export const THEME_CHOICES = ['dark', 'light'] as const satisfies readonly ThemeChoice[];

/** The localStorage key of the pick; a script before the first paint reads the same one. */
export const THEME_STORAGE_KEY = 'bq-theme';

const LIGHT_SYSTEM = '(prefers-color-scheme: light)';

const isChoice = (value: unknown): value is ThemeChoice => value === 'dark' || value === 'light';

/** The saved pick; null before the first one, or when storage is blocked (private mode, policies). */
export function readThemeChoice(): ThemeChoice | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isChoice(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** The system's theme: light only when the system says so, dark otherwise (DS-3.1). */
export function systemTheme(): ThemeChoice {
  return typeof window.matchMedia === 'function' && window.matchMedia(LIGHT_SYSTEM).matches
    ? 'light'
    : 'dark';
}

const listeners = new Set<() => void>();

/**
 * The theme on screen: the pick on `<html>` (whoever put it there: this button, the script before
 * the first paint, another tab), or the system's before there is one.
 */
function currentTheme(): ThemeChoice {
  const picked = document.documentElement.getAttribute('data-theme');
  return isChoice(picked) ? picked : systemTheme();
}

function applyAttribute(choice: ThemeChoice | null): void {
  const html = document.documentElement;
  if (choice === null) html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', choice);
}

/**
 * Calls `listener` when the theme changes: a pick on this page, in another tab of the same app or
 * by anything else on `<html>`, or the system's theme while nothing is picked. It also puts a saved
 * pick on `<html>`, for a page whose script before the first paint did not.
 */
function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  const html = document.documentElement;
  const saved = readThemeChoice();
  if (saved !== null && !html.hasAttribute('data-theme')) applyAttribute(saved);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    applyAttribute(readThemeChoice());
    listener();
  };
  const observer = new MutationObserver(listener);
  observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  const system = typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_SYSTEM) : null;
  window.addEventListener('storage', onStorage);
  system?.addEventListener('change', listener);
  return () => {
    listeners.delete(listener);
    observer.disconnect();
    window.removeEventListener('storage', onStorage);
    system?.removeEventListener('change', listener);
  };
}

/**
 * Puts the pick on `<html>` and saves it (with storage blocked it lasts for this page). With
 * `animate`, where the browser has view transitions, the whole page fades from one theme to the
 * other at once, instead of each color on its own time.
 */
export function setThemeChoice(choice: ThemeChoice, { animate = false } = {}): void {
  const apply = () => {
    applyAttribute(choice);
    for (const listener of listeners) listener();
  };
  if (animate && typeof document.startViewTransition === 'function') {
    document.startViewTransition(apply);
  } else {
    apply();
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Private mode or blocked storage: the theme still changes for this page.
  }
}

/**
 * The theme on screen and a way to pick one. The server and the first render say dark (the server
 * cannot know the system or the pick), then the real one, so hydration always matches. A pick fades
 * the page, unless motion is reduced (DS-4.12).
 */
export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const reduced = useReducedMotionWish();
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, (): ThemeChoice => 'dark');
  return [
    theme,
    (next) => {
      setThemeChoice(next, { animate: !reduced });
    },
  ];
}

const NAMES: Readonly<Record<ThemeChoice, string>> = { dark: 'Dark theme', light: 'Light theme' };

const ICONS = { dark: MoonIcon, light: SunIcon } as const;

export type ThemeToggleProps = Omit<IconButtonProps, 'label' | 'icon' | 'onPress'>;

/**
 * The theme in one round button: its icon shows the theme on screen (a moon or a sun), and a press
 * moves to the other one, which then stays. Its name says the theme and what a press does, and a
 * screen reader hears the new one. It has no tooltip, and so none of the overlays' code: for a first
 * load that must stay small (D-542 rule 1). Elsewhere, `ThemeToggle`.
 */
export function ThemeButton({ variant = 'ghost', ...props }: ThemeToggleProps) {
  const [theme, setTheme] = useThemeChoice();
  const preset = useMotionPreset();
  const [heard, setHeard] = useState('');
  const next: ThemeChoice = theme === 'dark' ? 'light' : 'dark';
  const Icon = ICONS[theme];
  return (
    <>
      <IconButton
        {...props}
        variant={variant}
        label={`${NAMES[theme]}. Change to ${NAMES[next].toLowerCase()}`}
        icon={
          <m.span
            key={theme}
            className="inline-flex"
            initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            transition={preset.pop}
          >
            <Icon size={20} />
          </m.span>
        }
        onPress={() => {
          setTheme(next);
          setHeard(`${NAMES[next]} on`);
        }}
      />
      <span role="status" className="sr-only">
        {heard}
      </span>
    </>
  );
}

/** The `ThemeButton` with a tooltip that says the theme on screen. */
export function ThemeToggle(props: ThemeToggleProps) {
  const [theme] = useThemeChoice();
  return (
    <TooltipTrigger>
      <ThemeButton {...props} />
      <Tooltip>{NAMES[theme]}</Tooltip>
    </TooltipTrigger>
  );
}
