import { PlaygroundSection, PlaygroundShell } from '@beautinique/frontend-test-utils/playground';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { IconCredits } from '../src/credits/index.ts';
import { ICON_LIST } from '../src/copy/icon-list.ts';
import { componentName } from '../src/copy/generate.ts';
import * as icons from '../src/index.ts';
import './styles.css';

const {
  BrandMark,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ErrorIcon,
  ExternalLinkIcon,
  InfoIcon,
  MenuIcon,
  SearchIcon,
  SuccessIcon,
  WarningIcon,
  ICON_SIZES,
} = icons;

const ALL = ICON_LIST.map(({ name }) => ({
  name,
  Icon: icons[componentName(name) as keyof typeof icons] as typeof CloseIcon,
}));

// Literal class names, so Tailwind finds them in this file.
const STATUS = [
  {
    Icon: SuccessIcon,
    text: 'Order placed',
    className: 'bg-success-subtle text-success-subtle-foreground',
  },
  {
    Icon: WarningIcon,
    text: 'Only 2 left',
    className: 'bg-warning-subtle text-warning-subtle-foreground',
  },
  {
    Icon: ErrorIcon,
    text: 'Payment failed',
    className: 'bg-error-subtle text-error-subtle-foreground',
  },
  {
    Icon: InfoIcon,
    text: 'Arrives Friday',
    className: 'bg-info-subtle text-info-subtle-foreground',
  },
];
const ICON_BUTTON =
  'inline-flex size-11 items-center justify-center rounded-full text-foreground transition-colors duration-fast hover:bg-neutral-subtle focus-visible:focus-ring';

function App() {
  return (
    <PlaygroundShell title="@beautinique/frontend-icons">
      <h1 className="font-display text-4xl font-semibold">Icons</h1>

      <PlaygroundSection title="Every icon">
        <ul className="grid grid-cols-3 gap-3 base:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
          {ALL.map(({ name, Icon }) => (
            <li
              key={name}
              className="flex flex-col items-center gap-2 rounded-lg border border-border p-3 text-center transition-colors duration-fast hover:border-border-strong hover:bg-surface-muted"
            >
              <Icon className="text-foreground" />
              <code className="text-xs break-all text-foreground-muted">{name}</code>
            </li>
          ))}
        </ul>
      </PlaygroundSection>

      <PlaygroundSection title="Sizes">
        <ul className="flex flex-wrap items-end gap-6">
          {ICON_SIZES.map((size) => (
            <li key={size} className="flex flex-col items-center gap-2">
              <SearchIcon size={size} className="text-brand" />
              <code className="text-xs text-foreground-muted">{size} px</code>
            </li>
          ))}
        </ul>
      </PlaygroundSection>

      <PlaygroundSection title="With words, alone and in buttons">
        <div className="flex flex-col gap-6">
          <ul className="flex flex-wrap gap-2">
            {STATUS.map(({ Icon, text, className }) => (
              <li
                key={text}
                className={`${className} inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium`}
              >
                <Icon size={16} />
                {text}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" aria-label="Open menu" className={ICON_BUTTON}>
              <MenuIcon />
            </button>
            <button type="button" aria-label="Close" className={ICON_BUTTON}>
              <CloseIcon />
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition-colors duration-fast hover:bg-brand-hover focus-visible:focus-ring"
            >
              <CheckIcon size={20} />
              Save address
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-md border border-border-strong px-4 py-2 text-sm font-semibold text-foreground transition-colors duration-fast hover:bg-surface-muted focus-visible:focus-ring"
            >
              <CopyIcon size={20} />
              Copy Ref
            </button>
          </div>
          <p className="flex items-center gap-2 text-sm text-foreground-muted">
            <ExternalLinkIcon size={20} label="Opens a new page" className="text-info" />
            An icon that stands alone carries its own label.
          </p>
        </div>
      </PlaygroundSection>

      <PlaygroundSection title="The logo's mark">
        <p className="flex items-center gap-2.5 font-display text-lg font-semibold text-brand-text">
          <BrandMark />
          Beautinique
        </p>
      </PlaygroundSection>

      <PlaygroundSection title="Credits">
        <IconCredits headingLevel={3} />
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
