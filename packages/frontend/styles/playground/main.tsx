import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { DURATIONS, SEMANTIC_TOKENS, type SemanticToken, type TEXT_SIZES } from '../src/index.ts';
import './styles.css';

type ThemeChoice = 'light' | 'dark' | 'system';

// Literal class names, so Tailwind finds them in this file.
const TEXT_CLASSES: Record<keyof typeof TEXT_SIZES, string> = {
  xs: 'text-xs',
  sm: 'text-sm',
  base: 'text-base',
  lg: 'text-lg',
  xl: 'text-xl',
  '2xl': 'text-2xl',
  '3xl': 'text-3xl',
  '4xl': 'text-4xl',
  '5xl': 'text-5xl font-display',
  '6xl': 'text-6xl font-display',
  '7xl': 'text-7xl font-display',
};
const DURATION_CLASSES = { fast: 'duration-fast', base: 'duration-base', slow: 'duration-slow' };
const SHADOW_CLASSES = ['shadow-xs', 'shadow-sm', 'shadow-md', 'shadow-lg', 'shadow-xl'];
const COLOR_TOKENS = SEMANTIC_TOKENS.filter((token) => token !== 'shadow-color');
// Whole class names, so Tailwind finds them in the source.
const FILLED_BUTTONS = {
  brand: 'bg-brand text-brand-foreground hover:bg-brand-hover',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary-hover',
  accent: 'bg-accent text-accent-foreground hover:bg-accent-hover',
  success: 'bg-success text-success-foreground hover:bg-success-hover',
  warning: 'bg-warning text-warning-foreground hover:bg-warning-hover',
  error: 'bg-error text-error-foreground hover:bg-error-hover',
  info: 'bg-info text-info-foreground hover:bg-info-hover',
  neutral: 'bg-neutral text-neutral-foreground hover:bg-neutral-hover',
};
const SUBTLE_CHIPS = {
  brand: 'bg-brand-subtle text-brand-subtle-foreground',
  secondary: 'bg-secondary-subtle text-secondary-subtle-foreground',
  accent: 'bg-accent-subtle text-accent-subtle-foreground',
  success: 'bg-success-subtle text-success-subtle-foreground',
  warning: 'bg-warning-subtle text-warning-subtle-foreground',
  error: 'bg-error-subtle text-error-subtle-foreground',
  info: 'bg-info-subtle text-info-subtle-foreground',
  neutral: 'bg-neutral-subtle text-neutral-subtle-foreground',
};

function useDocumentAttributes(theme: ThemeChoice, highContrast: boolean): void {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    if (highContrast) root.setAttribute('data-contrast', 'more');
    else root.removeAttribute('data-contrast');
  }, [theme, highContrast]);
}

function Swatch({ token }: { token: SemanticToken }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className="size-10 shrink-0 rounded-md border border-border-strong"
        style={{ backgroundColor: `rgb(var(--${token}-rgb))` }}
      />
      <code className="text-sm text-foreground-muted">{token}</code>
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-surface p-6 shadow-sm">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function App() {
  const [theme, setTheme] = useState<ThemeChoice>('system');
  const [highContrast, setHighContrast] = useState(false);
  const [moved, setMoved] = useState(false);
  useDocumentAttributes(theme, highContrast);

  return (
    <main className="mx-auto flex max-w-page flex-col gap-8 px-gutter py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-semibold">Beautinique design tokens</h1>
        <div className="flex flex-wrap items-center gap-4">
          <fieldset className="flex gap-2">
            <legend className="sr-only">Theme</legend>
            {(['light', 'dark', 'system'] as const).map((choice) => (
              <label
                key={choice}
                className="cursor-pointer rounded-full border border-border-strong px-4 py-1.5 text-sm font-medium capitalize has-checked:bg-brand has-checked:text-brand-foreground has-focus-visible:focus-ring"
              >
                <input
                  type="radio"
                  name="theme"
                  className="sr-only"
                  checked={theme === choice}
                  onChange={() => {
                    setTheme(choice);
                  }}
                />
                {choice}
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-brand"
              checked={highContrast}
              onChange={(event) => {
                setHighContrast(event.target.checked);
              }}
            />
            High contrast
          </label>
        </div>
      </header>

      <Section title="Colors">
        <ul className="grid grid-cols-1 gap-3 base:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
          {COLOR_TOKENS.map((token) => (
            <Swatch key={token} token={token} />
          ))}
        </ul>
      </Section>

      <Section title="Buttons, chips and the gradient">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap gap-3">
            {Object.entries(FILLED_BUTTONS).map(([name, className]) => (
              <button
                key={name}
                type="button"
                className={`${className} rounded-md px-4 py-2 text-sm font-semibold capitalize transition-colors duration-fast focus-visible:focus-ring`}
              >
                {name}
              </button>
            ))}
          </div>
          <ul className="flex flex-wrap gap-2">
            {Object.entries(SUBTLE_CHIPS).map(([name, className]) => (
              <li
                key={name}
                className={`${className} rounded-full px-3 py-1 text-xs font-medium capitalize`}
              >
                {name}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              className="rounded-full bg-brand-gradient px-6 py-3 font-semibold shadow-md focus-visible:focus-ring"
            >
              Shop the edit
            </button>
            <p className="font-display text-5xl font-semibold text-brand-gradient">
              Glow, made easy
            </p>
          </div>
          <div className="relative overflow-hidden rounded-lg border border-border p-6">
            <p className="text-foreground-muted">The page behind a dialog.</p>
            <div className="absolute inset-0 flex items-center justify-center bg-overlay/60">
              <p className="rounded-xl bg-surface px-4 py-2 text-sm shadow-lg">
                Dialog on bg-overlay/60
              </p>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Type">
        <ul className="flex flex-col gap-3">
          {Object.entries(TEXT_CLASSES).map(([name, className]) => (
            <li key={name} className="flex items-baseline gap-4">
              <code className="w-10 shrink-0 text-xs text-foreground-subtle">{name}</code>
              <span className={`${className} truncate`}>Lip Tint, Ruby · ₹1,299</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Shadows and radius">
        <div className="grid grid-cols-2 gap-6 md:grid-cols-5">
          {SHADOW_CLASSES.map((className) => (
            <div key={className} className={`${className} rounded-lg bg-surface p-4 text-sm`}>
              {className}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Motion">
        <button
          type="button"
          className="mb-4 rounded-md bg-brand px-4 py-2 font-semibold text-brand-foreground transition-colors hover:bg-brand-hover focus-visible:focus-ring"
          onClick={() => {
            setMoved((value) => !value);
          }}
        >
          Move
        </button>
        <ul className="flex flex-col gap-3">
          {Object.entries(DURATION_CLASSES).map(([name, className]) => (
            <li key={name} className="flex items-center gap-4">
              <code className="w-24 shrink-0 text-xs text-foreground-subtle">
                {name} {DURATIONS[name as keyof typeof DURATIONS]} ms
              </code>
              <span
                className={`size-8 rounded-full bg-secondary transition-transform ease-standard ${className} ${moved ? 'translate-x-40' : ''}`}
              />
            </li>
          ))}
        </ul>
      </Section>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
