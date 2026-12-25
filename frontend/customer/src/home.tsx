import { PowderBackdrop } from '@beautinique/frontend-app-shell';

import { HomeArt } from './art.tsx';
import { PlaceCheck } from './place-check.tsx';
import { RiseIn } from './rise.tsx';

/**
 * Home before the products (D-542 rule 2): the one thing the store can answer now, whether we
 * deliver to a pincode, and a line that says products are coming, with no date.
 */
export function Home() {
  return (
    <section className="relative isolate flex flex-1 items-center overflow-hidden px-gutter py-section">
      <PowderBackdrop />
      {/* One column of the width there is, also for larger text: past it the section clips. */}
      <div className="relative mx-auto grid w-full max-w-page grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] xl:gap-20">
        <div className="flex w-full max-w-144 flex-col gap-8 justify-self-center lg:justify-self-end">
          <RiseIn className="flex flex-col gap-4">
            <h1
              tabIndex={-1}
              className="font-display text-5xl font-semibold tracking-tight text-balance text-foreground focus:outline-none"
            >
              Do we deliver <span className="text-brand-gradient">to you?</span>
            </h1>
            <p className="text-lg text-pretty text-foreground-muted">
              Enter your pincode to see the delivery day and the fee.
            </p>
          </RiseIn>
          <RiseIn
            order={1}
            className="rounded-2xl border border-border bg-surface p-5 shadow-xl inset-shadow-highlight sm:p-7"
          >
            <PlaceCheck headingLevel={2} />
          </RiseIn>
          <RiseIn order={2}>
            <p className="flex items-center gap-3 text-foreground-muted">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
              Products are on their way.
            </p>
          </RiseIn>
        </div>
        <RiseIn order={2} className="hidden justify-self-center lg:block xl:justify-self-start">
          <HomeArt className="text-[clamp(20rem,34vw,34rem)]" />
        </RiseIn>
      </div>
    </section>
  );
}
