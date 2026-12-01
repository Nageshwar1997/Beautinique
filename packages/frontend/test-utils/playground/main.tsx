import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
  PlaygroundSection,
  PlaygroundShell,
  usePlaygroundSettings,
} from '../src/playground/index.ts';
import './styles.css';

function Settings() {
  const settings = usePlaygroundSettings();
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      <dt className="font-medium">Theme</dt>
      <dd className="text-foreground-muted">{settings.theme}</dd>
      <dt className="font-medium">High contrast</dt>
      <dd className="text-foreground-muted">{settings.highContrast ? 'On' : 'Off'}</dd>
      <dt className="font-medium">Reduced motion</dt>
      <dd className="text-foreground-muted">{settings.reducedMotion ? 'On' : 'Off'}</dd>
    </dl>
  );
}

function SampleForm() {
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="flex max-w-dialog flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setSaved(true);
      }}
    >
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <input
          type="email"
          name="email"
          autoComplete="email"
          className="rounded-md border border-border-strong bg-surface px-3 py-2 text-base font-normal focus-visible:focus-ring"
        />
      </label>
      <button
        type="submit"
        className="self-start rounded-md bg-brand px-4 py-2 font-semibold text-brand-foreground transition-colors duration-fast hover:bg-brand-hover focus-visible:focus-ring"
      >
        Save
      </button>
      <p role="status" className="text-sm text-foreground-muted">
        {saved ? 'Saved.' : ''}
      </p>
    </form>
  );
}

function App() {
  return (
    <PlaygroundShell title="@beautinique/frontend-test-utils">
      <h1 className="font-display text-4xl font-semibold">Playground shell</h1>
      <PlaygroundSection title="What the switches set">
        <Settings />
      </PlaygroundSection>
      <PlaygroundSection title="A sample form">
        <SampleForm />
      </PlaygroundSection>
    </PlaygroundShell>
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
