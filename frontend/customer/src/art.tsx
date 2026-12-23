import { Compact } from '@beautinique/frontend-app-shell';
import { cn, useReducedMotionWish } from '@beautinique/frontend-components';
import { m, type Transition } from 'motion/react';
import type { ReactNode } from 'react';

// The store's own art (D-542 rule 4), in the world of the shell's powder compact (D-511): drawn with
// CSS shapes, not SVG (CR-26), in theme colours alone, so it follows light, dark and high contrast.
// All of it is decoration: hidden from screen readers, moving only with `transform` and `opacity`,
// and still with reduced motion (DS-4.12). A piece is sized by the font size around it: 1em a side.

const float = (duration: number, delay = 0): Transition => ({
  duration,
  delay,
  repeat: Infinity,
  ease: 'easeInOut',
});

/** A piece that floats up and down a little, each at its own pace. */
function Float({
  className,
  by = 0.04,
  turn = 0,
  seconds,
  delay = 0,
  children,
}: {
  className?: string;
  /** How far it rises, in em. */
  by?: number;
  /** How far it turns on the way, in degrees. */
  turn?: number;
  seconds: number;
  delay?: number;
  children: ReactNode;
}) {
  const still = useReducedMotionWish();
  return (
    <m.span
      className={cn('absolute', className)}
      {...(still
        ? {}
        : {
            animate: {
              y: ['0em', `${String(-by)}em`, '0em'],
              rotate: [0, turn, 0],
            },
            transition: float(seconds, delay),
          })}
    >
      {children}
    </m.span>
  );
}

const SHEEN =
  'bg-[linear-gradient(100deg,transparent_30%,rgb(var(--white-rgb)/0.45)_45%,transparent_60%)]';
const GOLD =
  'bg-[linear-gradient(90deg,rgb(var(--accent-rgb))_0%,rgb(var(--surface-rgb))_35%,rgb(var(--accent-rgb))_70%,rgb(var(--accent-rgb)/0.7)_100%)]';
const INK =
  'bg-[linear-gradient(90deg,rgb(var(--foreground-rgb))_0%,rgb(var(--foreground-rgb)/0.72)_30%,rgb(var(--foreground-rgb))_62%)]';
const GROUND =
  'absolute inset-x-[12%] bottom-0 h-[0.09em] rounded-full bg-[radial-gradient(closest-side,rgb(var(--shadow-color-rgb)/0.35),transparent)]';

/** A lipstick, open: the case, the ring and the slanted bullet. 0.34em wide, 1em high. */
function Lipstick() {
  return (
    <span className="relative block h-[1em] w-[0.34em]">
      <span className="absolute inset-x-[16%] top-0 h-[42%] rounded-t-[0.12em] bg-brand-gradient [clip-path:polygon(0_34%,100%_0,100%_100%,0_100%)]">
        <span className={cn('absolute inset-0', SHEEN)} />
      </span>
      <span className={cn('absolute inset-x-[9%] top-[38%] h-[16%] rounded-[0.02em]', GOLD)} />
      <span className={cn('absolute inset-x-0 top-[52%] bottom-0 rounded-[0.045em]', INK)} />
    </span>
  );
}

/** A map pin whose head is a drop of powder. 0.72em wide, 1em high. */
function Pin() {
  return (
    <span className="relative block h-[1em] w-[0.72em]">
      <span className="absolute inset-x-0 top-0 aspect-square rotate-45 rounded-[50%_50%_6%_50%] bg-brand-gradient shadow-lg shadow-brand/40" />
      <span className="absolute inset-x-[27%] top-[19.5%] aspect-square rounded-full bg-surface inset-shadow-xs" />
      <span className="absolute inset-x-[36%] top-[26%] aspect-square rounded-full bg-accent" />
    </span>
  );
}

/** Home's art on a wide screen: the compact, a lipstick leaning on it, and the pin of the place. */
export function HomeArt({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-art="home"
      className={cn('relative size-[1em] leading-none select-none', className)}
    >
      <span className={GROUND} />
      <span className="absolute inset-s-[4%] top-[16%] text-[0.76em]">
        <Compact cracked={false} />
      </span>
      <Float className="inset-e-[4%] bottom-[7%] text-[0.62em]" seconds={5} delay={0.6} turn={2}>
        <span className="block rotate-12">
          <Lipstick />
        </span>
      </Float>
      <Float className="inset-s-[34%] top-0 text-[0.34em]" by={0.16} seconds={3.2}>
        <Pin />
      </Float>
    </div>
  );
}

/** Orders: a parcel with its ribbon. */
export function ParcelArt() {
  return (
    <span aria-hidden="true" data-art="orders" className="relative block size-[1em]">
      <span className={GROUND} />
      <Float className="inset-0" seconds={4}>
        <span className="absolute inset-x-[15%] top-[38%] bottom-[8%] overflow-hidden rounded-b-[0.06em] border-[0.012em] border-brand/30 bg-brand-subtle">
          <span className="absolute inset-y-0 inset-s-[42%] w-[16%] bg-accent" />
          <span className="absolute inset-s-[8%] bottom-[12%] h-[26%] w-[26%] rounded-[0.02em] bg-surface shadow-xs" />
          <span className="absolute inset-s-[12%] bottom-[28%] h-[4%] w-[18%] rounded-full bg-border-strong" />
          <span className="absolute inset-s-[12%] bottom-[19%] h-[4%] w-[12%] rounded-full bg-border-strong" />
        </span>
        <span className="absolute inset-x-[10%] top-[27%] h-[14%] overflow-hidden rounded-[0.03em] bg-brand-gradient shadow-md">
          <span className="absolute inset-y-0 inset-s-[43%] w-[14%] bg-accent" />
          <span className={cn('absolute inset-0', SHEEN)} />
        </span>
        <span className="absolute inset-s-[29%] top-[12%] h-[15%] w-[22%] rotate-[24deg] rounded-[70%_30%_40%_60%] border-[0.035em] border-accent" />
        <span className="absolute inset-e-[29%] top-[12%] h-[15%] w-[22%] -rotate-[24deg] rounded-[30%_70%_60%_40%] border-[0.035em] border-accent" />
        <span className="absolute inset-s-[45%] top-[20%] size-[10%] rounded-full bg-accent shadow-xs" />
      </Float>
    </span>
  );
}

/** Cart: a shopping bag with a lipstick and a compact looking out of it. */
export function BagArt() {
  return (
    <span aria-hidden="true" data-art="cart" className="relative block size-[1em]">
      <span className={GROUND} />
      <span className="absolute inset-s-[31%] top-[4%] h-[44%] w-[38%] rounded-t-full border-[0.035em] border-b-0 border-brand" />
      <Float className="inset-s-[24%] top-[8%] text-[0.42em]" seconds={3.6}>
        <span className="block -rotate-12">
          <Lipstick />
        </span>
      </Float>
      <Float className="inset-e-[18%] top-[14%] text-[0.36em]" seconds={4.4} delay={0.8}>
        <Compact cracked={false} />
      </Float>
      <span className="absolute inset-x-[14%] top-[38%] bottom-[7%] rounded-[0.05em] bg-brand-gradient shadow-lg shadow-brand/30 [clip-path:polygon(5%_0,95%_0,100%_100%,0_100%)]">
        <span className={cn('absolute inset-0', SHEEN)} />
        <span className="absolute inset-0 flex items-center justify-center font-display text-[0.26em] font-semibold text-gradient-foreground">
          B
        </span>
      </span>
    </span>
  );
}

/** Account: a vanity mirror, with someone in it. */
export function MirrorArt() {
  const still = useReducedMotionWish();
  return (
    <span aria-hidden="true" data-art="account" className="relative block size-[1em]">
      <span className={GROUND} />
      <span className={cn('absolute inset-x-[46%] top-[70%] bottom-[8%]', GOLD)} />
      <span className={cn('absolute inset-x-[31%] bottom-[5%] h-[7%] rounded-full', GOLD)} />
      <span className="absolute inset-x-[14%] top-[3%] aspect-square rounded-full bg-brand-gradient shadow-lg shadow-brand/30">
        <span className="absolute inset-[8%] overflow-hidden rounded-full bg-surface-muted inset-shadow-sm">
          <span className="absolute inset-x-[34%] top-[22%] aspect-square rounded-full bg-accent" />
          <span className="absolute inset-x-[18%] top-[60%] h-[60%] rounded-t-full bg-secondary" />
          <m.span
            className={cn('absolute inset-0', SHEEN)}
            {...(still
              ? {}
              : {
                  animate: { x: ['-60%', '60%'] },
                  transition: { ...float(3.4), repeatType: 'mirror' as const },
                })}
          />
        </span>
      </span>
    </span>
  );
}
