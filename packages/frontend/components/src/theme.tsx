import { MonitorIcon, MoonIcon, SunIcon } from '@beautinique/frontend-icons';
import { m } from 'motion/react';
import { useState, useSyncExternalStore } from 'react';

import { IconButton, type IconButtonProps } from './button.tsx';
import { Tooltip, TooltipTrigger } from './popover.tsx';
import { useMotionPreset, useReducedMotionWish } from './provider.tsx';

// The theme of an app (DS-3.1, D-498): the system's own by default, or dark or light as picked.
// `frontend-styles` reads it from `<html data-theme>`, and with no attribute follows the system.
// The choice is kept per app host, so each app remembers its own.

export type ThemeChoice = 'system' | 'dark' | 'light';

/** The order a press of the toggle moves through: the system's own first (the default). */
export const THEME_CHOICES = ['system', 'dark', 'light'] as const satisfies readonly ThemeChoice[];

/** The localStorage key of the choice; a script before the first paint reads the same one. */
export const THEME_STORAGE_KEY = 'bq-theme';

const isChoice = (value: unknown): value is ThemeChoice =>
  value === 'system' || value === 'dark' || value === 'light';

/** The saved choice; `system` when there is none, or storage is blocked (private mode, policies). */
export function readThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isChoice(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

const listeners = new Set<() => void>();
// The latest choice on this page: storage alone cannot say it when storage is blocked.
let current: ThemeChoice | undefined;

function currentThemeChoice(): ThemeChoice {
  current ??= readThemeChoice();
  return current;
}

function applyAttribute(choice: ThemeChoice): void {
  const html = document.documentElement;
  if (choice === 'system') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', choice);
}

/** Calls `listener` when the choice changes on this page or in another tab of the same app. */
function subscribeThemeChoice(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    current = readThemeChoice();
    applyAttribute(current);
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Puts the choice on `<html>` and saves it (with storage blocked it lasts for this page). With
 * `animate`, where the browser has view transitions, the whole page fades from one theme to the
 * other at once, instead of each color on its own time.
 */
export function setThemeChoice(choice: ThemeChoice, { animate = false } = {}): void {
  const apply = () => {
    applyAttribute(choice);
    current = choice;
    for (const listener of listeners) listener();
  };
  if (animate && typeof document.startViewTransition === 'function') {
    document.startViewTransition(apply);
  } else {
    apply();
  }
  try {
    if (choice === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Private mode or blocked storage: the theme still changes for this page.
  }
}

/**
 * The theme choice and a way to change it. The server and the first render say `system` (the
 * server cannot know the choice), then the saved one, so hydration always matches. The change
 * fades the page, unless motion is reduced (DS-4.12).
 */
export function useThemeChoice(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const reduced = useReducedMotionWish();
  const choice = useSyncExternalStore(
    subscribeThemeChoice,
    currentThemeChoice,
    (): ThemeChoice => 'system',
  );
  return [
    choice,
    (next) => {
      setThemeChoice(next, { animate: !reduced });
    },
  ];
}

const NAMES: Readonly<Record<ThemeChoice, string>> = {
  system: 'System theme',
  dark: 'Dark theme',
  light: 'Light theme',
};

const ICONS = { system: MonitorIcon, dark: MoonIcon, light: SunIcon } as const;

export type ThemeToggleProps = Omit<IconButtonProps, 'label' | 'icon' | 'onPress'>;

/**
 * The theme in one round button: its icon shows the theme in use (a screen for the system's, a
 * moon, a sun), and each press moves to the next: system, dark, light, and round again. Its name
 * says the theme and what a press does, the tooltip shows the theme, and a screen reader hears
 * the new one.
 */
export function ThemeToggle({ variant = 'ghost', ...props }: ThemeToggleProps) {
  const [choice, setChoice] = useThemeChoice();
  const preset = useMotionPreset();
  const [heard, setHeard] = useState('');
  const next =
    THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length] ?? 'system';
  const Icon = ICONS[choice];
  return (
    <>
      <TooltipTrigger>
        <IconButton
          {...props}
          variant={variant}
          label={`${NAMES[choice]}. Change to ${NAMES[next].toLowerCase()}`}
          icon={
            <m.span
              key={choice}
              className="inline-flex"
              initial={{ opacity: 0, rotate: -90, scale: 0.5 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              transition={preset.pop}
            >
              <Icon size={20} />
            </m.span>
          }
          onPress={() => {
            setChoice(next);
            setHeard(`${NAMES[next]} on`);
          }}
        />
        <Tooltip>{NAMES[choice]}</Tooltip>
      </TooltipTrigger>
      <span role="status" className="sr-only">
        {heard}
      </span>
    </>
  );
}
