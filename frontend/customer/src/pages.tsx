import { CreditsPage, PowderBackdrop } from '@beautinique/frontend-app-shell';
import { Button } from '@beautinique/frontend-components';
import { MapPointIcon } from '@beautinique/frontend-icons';
import { IconCredits } from '@beautinique/frontend-icons/credits';
import type { ReactNode } from 'react';

import { BagArt, MirrorArt, ParcelArt } from './art.tsx';
import { RiseIn } from './rise.tsx';
import { useOpenPlacePanel } from './store.tsx';

// The tabs whose features come later (D-542 rule 2): each says in one line what is not there yet,
// with no date and no button that does nothing.

function NotYet({ title, line, art }: { title: string; line: string; art: ReactNode }) {
  const openPlacePanel = useOpenPlacePanel();
  return (
    <section className="relative isolate flex flex-1 items-center justify-center overflow-hidden px-gutter py-section">
      <PowderBackdrop />
      <div className="relative flex w-full max-w-reading flex-col items-center gap-8 text-center">
        <RiseIn className="flex text-[clamp(9rem,32vw,13rem)] leading-none">{art}</RiseIn>
        <RiseIn order={1} className="flex flex-col items-center gap-3">
          <h1
            tabIndex={-1}
            className="font-display text-4xl font-semibold tracking-tight text-foreground focus:outline-none"
          >
            {title}
          </h1>
          <p className="text-lg text-pretty text-foreground-muted">{line}</p>
        </RiseIn>
        <RiseIn order={2}>
          <Button
            variant="gradient"
            size="lg"
            startIcon={<MapPointIcon size={20} />}
            onPress={openPlacePanel}
          >
            Check your pincode
          </Button>
        </RiseIn>
      </div>
    </section>
  );
}

export const Orders = () => (
  <NotYet
    title="No orders yet"
    line="Products are not on sale yet, so there is nothing to order."
    art={<ParcelArt />}
  />
);

export const Cart = () => (
  <NotYet
    title="Your cart is empty"
    line="Products are not on sale yet, so there is nothing to add."
    art={<BagArt />}
  />
);

export const Account = () => (
  <NotYet
    title="Accounts are not open yet"
    line="You don't need one to see if we deliver to you."
    art={<MirrorArt />}
  />
);

export const Credits = () => (
  <CreditsPage>
    <IconCredits headingLevel={2} />
  </CreditsPage>
);
