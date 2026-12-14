import { Alert, Button } from '@beautinique/frontend-components';
import { RefreshIcon } from '@beautinique/frontend-icons';
import type { ReactNode } from 'react';

// The notes at the top of every page: a new version (426), a paused part of the app (a kill switch,
// docs/DESIGN.md DS-6.7) and offline (DS-6.8). A banner never closes the page; the person keeps
// reading what they have. `AppRoot` puts them in one polite live region (`status`).

const BANNER = 'rounded-none border-x-0 border-t-0 px-gutter';

/** "A new version is available" after a 426; it stays until the page loads again. */
export function UpdateBanner() {
  return (
    <Alert
      tone="info"
      title="A new version is available."
      className={BANNER}
      action={
        <Button
          size="sm"
          variant="primary"
          startIcon={<RefreshIcon size={16} />}
          onPress={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
      }
    >
      Reload to keep going; what you saved stays.
    </Alert>
  );
}

export interface PausedBannerProps {
  /** The server's own words for what is paused, such as "Checkout is paused right now. Your cart is saved." */
  children: ReactNode;
}

/** A part of the app is paused by a kill switch (SR-009, docs/DESIGN.md DS-6.7). */
export function PausedBanner({ children }: PausedBannerProps) {
  return (
    <Alert tone="warning" className={BANNER}>
      {children}
    </Alert>
  );
}

/** No network: the page keeps the last data it has (docs/DESIGN.md DS-6.8). */
export function OfflineBanner() {
  return (
    <Alert tone="warning" title="You're offline." className={BANNER}>
      Showing the last saved data. You can make changes again when you're back online.
    </Alert>
  );
}
