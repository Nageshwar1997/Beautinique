import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';

import {
  PlaygroundSettingsContext,
  applyDocumentAids,
  useDocumentTheme,
  useSystemReducedMotion,
  type ThemeChoice,
} from './settings.ts';

export interface PlaygroundLink {
  href: string;
  label: string;
}

export interface PlaygroundShellProps {
  /** The package or page the playground shows, in the top bar. */
  title: string;
  /** The other pages of the same playground. */
  links?: readonly PlaygroundLink[];
  /** `page` keeps the content to the page width with the gutter; `full` gives it the whole screen. */
  layout?: 'page' | 'full';
  children: ReactNode;
}

const THEME_CHOICES: readonly { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

/**
 * Every frontend package's playground: a top bar with the theme, high contrast and reduced motion
 * switches (D-475), a "Skip to content" link (DS-8.4) and the content. Its classes come from
 * `@beautinique/frontend-styles`, so the playground imports that package's Tailwind file.
 */
export function PlaygroundShell({
  title,
  links = [],
  layout = 'page',
  children,
}: PlaygroundShellProps) {
  // The theme switch shows what is on <html> and changes it only when pressed, so it never wipes
  // the theme an app's own button picked and saved.
  const [theme, setTheme] = useDocumentTheme();
  const [highContrast, setHighContrast] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const systemReducedMotion = useSystemReducedMotion();
  const themeName = useId();

  useEffect(() => {
    applyDocumentAids(document.documentElement, { highContrast, reduceMotion });
  }, [highContrast, reduceMotion]);

  const settings = useMemo(
    () => ({ theme, highContrast, reducedMotion: reduceMotion || systemReducedMotion }),
    [theme, highContrast, reduceMotion, systemReducedMotion],
  );

  return (
    <PlaygroundSettingsContext value={settings}>
      <a
        href="#main"
        className="sr-only rounded-md bg-surface px-4 py-2 font-medium text-foreground shadow-lg focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-tooltip focus-visible:focus-ring"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-6 gap-y-3 px-gutter py-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <p className="font-semibold">{title}</p>
            {links.length > 0 && (
              <nav aria-label="Playground pages">
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        aria-current={isCurrentPage(link.href) ? 'page' : undefined}
                        className="rounded-xs text-sm font-medium text-brand-text underline-offset-4 hover:underline focus-visible:focus-ring aria-[current=page]:underline"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <fieldset className="flex gap-1.5">
              <legend className="sr-only">Theme</legend>
              {THEME_CHOICES.map((choice) => (
                <label
                  key={choice.value}
                  className="cursor-pointer rounded-full border border-border-strong px-3 py-1 text-sm font-medium transition-colors duration-fast has-checked:border-brand has-checked:bg-brand has-checked:text-brand-foreground has-focus-visible:focus-ring"
                >
                  <input
                    type="radio"
                    name={themeName}
                    value={choice.value}
                    className="sr-only"
                    checked={theme === choice.value}
                    onChange={() => {
                      setTheme(choice.value);
                    }}
                  />
                  {choice.label}
                </label>
              ))}
            </fieldset>
            <Switch label="High contrast" checked={highContrast} onChange={setHighContrast} />
            <Switch label="Reduce motion" checked={reduceMotion} onChange={setReduceMotion} />
          </div>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className={
          layout === 'page'
            ? 'mx-auto flex max-w-page flex-col gap-8 px-gutter py-8 focus:outline-none'
            : 'focus:outline-none'
        }
      >
        {children}
      </main>
    </PlaygroundSettingsContext>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="size-4 accent-brand focus-visible:focus-ring"
        checked={checked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      {label}
    </label>
  );
}

function isCurrentPage(href: string): boolean {
  return new URL(href, window.location.href).pathname === window.location.pathname;
}

export interface PlaygroundSectionProps {
  title: string;
  children: ReactNode;
}

/** A named part of a playground page, on a card. */
export function PlaygroundSection({ title, children }: PlaygroundSectionProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-xl bg-surface p-6 shadow-sm">
      <h2 id={headingId} className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}
