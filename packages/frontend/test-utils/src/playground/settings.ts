import { createContext, useContext, useEffect, useState } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

/** What the playground's switches set; `reducedMotion` is the switch or the system's setting. */
export interface PlaygroundSettings {
  theme: ThemeChoice;
  highContrast: boolean;
  reducedMotion: boolean;
}

export const PlaygroundSettingsContext = createContext<PlaygroundSettings>({
  theme: 'system',
  highContrast: false,
  reducedMotion: false,
});

/** The playground's settings, for a demo that moves with `motion` and must calm down with them. */
export function usePlaygroundSettings(): PlaygroundSettings {
  return useContext(PlaygroundSettingsContext);
}

export interface DocumentSettings {
  theme: ThemeChoice;
  highContrast: boolean;
  reduceMotion: boolean;
}

/**
 * Puts the settings on <html> the way `frontend-styles` reads them (docs/DESIGN.md DS-3.1, DS-3.6,
 * DS-4.12): `data-theme` (none for the system's choice), `data-contrast="more"` and
 * `data-motion="reduce"`.
 */
export function applyDocumentSettings(root: HTMLElement, settings: DocumentSettings): void {
  applyDocumentTheme(root, settings.theme);
  applyDocumentAids(root, settings);
}

/** Puts the theme on <html>: `data-theme`, none for the system's. */
export function applyDocumentTheme(root: HTMLElement, theme: ThemeChoice): void {
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
}

/** Puts high contrast and reduced motion on <html>: `data-contrast` and `data-motion`. */
export function applyDocumentAids(
  root: HTMLElement,
  settings: Pick<DocumentSettings, 'highContrast' | 'reduceMotion'>,
): void {
  if (settings.highContrast) root.setAttribute('data-contrast', 'more');
  else root.removeAttribute('data-contrast');
  if (settings.reduceMotion) root.setAttribute('data-motion', 'reduce');
  else root.removeAttribute('data-motion');
}

/** The theme on <html> now: `system` when there is no `data-theme`. */
export function readDocumentTheme(): ThemeChoice {
  const theme = document.documentElement.getAttribute('data-theme');
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/**
 * The theme on <html>, kept up to date when anything else changes it: an app's theme button or
 * the script before the first paint.
 */
export function useDocumentTheme(): [ThemeChoice, (theme: ThemeChoice) => void] {
  const [theme, setTheme] = useState(readDocumentTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setTheme(readDocumentTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    setTheme(readDocumentTheme());
    return () => {
      observer.disconnect();
    };
  }, []);
  return [
    theme,
    (next) => {
      applyDocumentTheme(document.documentElement, next);
      setTheme(next);
    },
  ];
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Whether the system asks for less motion, kept up to date when the user changes it. */
export function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matches(REDUCED_MOTION_QUERY));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => {
      setReduced(query.matches);
    };
    query.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
    };
  }, []);
  return reduced;
}

function matches(query: string): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}
