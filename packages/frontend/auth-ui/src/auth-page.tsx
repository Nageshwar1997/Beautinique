import { Compact, MAIN_ID, PowderBackdrop } from '@beautinique/frontend-app-shell';
import { cn, useMotionPreset, useReducedMotionWish } from '@beautinique/frontend-components';
import { CheckIcon, LockIcon } from '@beautinique/frontend-icons';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

import { useDashboardAuth, type AuthPitch } from './config.tsx';

export interface AuthPageProps {
  /** The page's heading, such as "Sign in to Master". */
  title: string;
  /** A line under it, such as "Step 1 of 2: your password". */
  subtitle?: string;
  /** The step on screen: a new key slides the card's content in. */
  stepKey?: string;
  /** The setup's card holds a QR code: a little wider. */
  wide?: boolean;
  /** Links under the card. */
  footer?: ReactNode;
  children: ReactNode;
}

/** What Beautinique is, the same in every app, under the app's own pitch (D-516). */
const BRAND_LINE =
  'is a beauty marketplace: every product with its expiry, from sellers checked before they sell.';
const BRAND_POINTS = ['Expiry on every product', 'Sellers checked first', 'Every charge shown'];

/**
 * A new step takes the focus on the page's heading (DS-8.9), unless a field of it has it already. It
 * is a part of the step, not an effect of the page: the old step leaves first, and until then the
 * button that was pressed still has the focus.
 */
function StepFocus({
  step,
  shown,
  heading,
}: {
  step: string | undefined;
  /** The step the page showed last. */
  shown: RefObject<string | undefined>;
  heading: RefObject<HTMLElement | null>;
}) {
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    const { activeElement, body } = document;
    if (activeElement === null || activeElement === body) heading.current?.focus();
  }, [step, shown, heading]);
  return null;
}

/**
 * The page of the sign-in, the setup and the reset (D-516). From 1024 px a brand panel on the left
 * (the powder compact over drifting powder, the app's headline and points, then what Beautinique is)
 * and the form on the right, which scrolls on its own; below that the form alone. The card keeps
 * the app's name and its own address under it, so a page that only looks like it is easier to spot
 * (DS-5.10, SR-012). It is the page's `<main>`, where "Skip to content" and a new page's focus go.
 */
export function AuthPage({ title, subtitle, stepKey, wide, footer, children }: AuthPageProps) {
  const { appName, host, pitch } = useDashboardAuth();
  const preset = useMotionPreset();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(stepKey);
  return (
    <main
      id={MAIN_ID}
      className="min-h-dvh bg-background lg:grid lg:h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:overflow-hidden xl:grid-cols-[minmax(0,1fr)_minmax(0,42rem)]"
    >
      <BrandPanel appName={appName} {...(pitch === undefined ? {} : { pitch })} />
      <div className="relative isolate flex min-h-dvh flex-col overflow-hidden lg:h-dvh lg:min-h-0 lg:overflow-y-auto">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 size-144 -translate-x-1/2 rounded-full bg-brand-gradient opacity-15 blur-3xl"
        />
        {/* Auto margins centre the form while it is short and let it scroll from the top when not. */}
        <div className="relative m-auto flex w-full flex-col items-center gap-6 px-gutter py-10">
          <m.section
            aria-labelledby="auth-title"
            initial={{ opacity: 0, y: preset.rise }}
            animate={{ opacity: 1, y: 0 }}
            transition={preset.enter}
            className={cn(
              'flex w-full flex-col gap-6 rounded-xl border border-border bg-surface p-6 shadow-xl inset-shadow-highlight sm:p-8',
              wide ? 'max-w-144' : 'max-w-dialog',
            )}
          >
            <header className="flex items-center gap-3">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-brand-foreground shadow-md shadow-brand/30 inset-shadow-highlight">
                <LockIcon size={20} />
              </span>
              <div className="min-w-0">
                {/* A new page's focus lands here for the screen reader (DS-8.7): no ring, as on every page. */}
                <h1
                  ref={heading}
                  id="auth-title"
                  tabIndex={-1}
                  {...(subtitle === undefined ? {} : { 'aria-describedby': 'auth-step' })}
                  className="font-display text-xl font-semibold text-balance focus:outline-none"
                >
                  {title}
                </h1>
                {subtitle === undefined ? null : (
                  <p id="auth-step" className="text-sm text-foreground-muted">
                    {subtitle}
                  </p>
                )}
              </div>
            </header>
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={stepKey ?? 'only'}
                initial={{ opacity: 0, x: preset.rise }}
                animate={{ opacity: 1, x: 0, transition: preset.enter }}
                exit={{ opacity: 0, x: -preset.rise, transition: preset.exit }}
                className="flex flex-col gap-5"
              >
                {children}
                <StepFocus step={stepKey} shown={shown} heading={heading} />
              </m.div>
            </AnimatePresence>
          </m.section>
          <p className="max-w-dialog text-center text-sm text-foreground-muted">
            Beautinique {appName} is only at{' '}
            <span className="font-mono font-medium wrap-anywhere text-foreground">{host}</span>.
            Check the address before you type your password.
          </p>
          {footer}
        </div>
      </div>
    </main>
  );
}

/**
 * The left of a wide screen (D-516): Beautinique and the app's name, the powder compact, the app's
 * headline and points, and what Beautinique is. Not on narrow screens, where the form is all.
 */
function BrandPanel({ appName, pitch }: { appName: string; pitch?: AuthPitch }) {
  const preset = useMotionPreset();
  const still = useReducedMotionWish();
  // One after another, a little slower than the staff family's own: the panel is the brand's.
  const rise = (order: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: {
            opacity: 1,
            y: 0,
            transition: { ...preset.enter, duration: 0.5, delay: 0.1 + order * 0.08 },
          },
        };
  return (
    <aside
      aria-label="About Beautinique"
      className="relative isolate hidden h-dvh flex-col overflow-hidden border-e border-border bg-surface-muted lg:flex"
    >
      <PowderBackdrop />
      <div className="relative flex min-h-full flex-col justify-between gap-8 overflow-y-auto px-12 py-10 xl:px-16">
        <m.p className="flex items-center gap-3" {...rise(0)}>
          <span className="font-display text-2xl font-semibold text-brand-gradient">
            Beautinique
          </span>
          <span className="rounded-full border border-border bg-surface/70 px-2.5 py-0.5 text-xs font-semibold text-foreground-muted">
            {appName}
          </span>
        </m.p>
        <div className="flex max-w-144 flex-col gap-8">
          <div aria-hidden="true" className="flex text-[7rem] leading-none">
            <Compact cracked={false} />
          </div>
          <m.p
            className="font-display text-4xl font-semibold text-balance text-foreground"
            {...rise(1)}
          >
            {pitch?.headline ?? 'Beauty, from sellers you can trust.'}
          </m.p>
          {pitch === undefined ? null : (
            <ul className="flex flex-col gap-5">
              {pitch.points.slice(0, 3).map((point, index) => (
                <m.li key={point.title} className="flex gap-4" {...rise(index + 2)}>
                  <span
                    aria-hidden="true"
                    className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand-subtle-foreground"
                  >
                    {point.icon}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold text-foreground">{point.title}</span>
                    <span className="text-sm text-foreground-muted">{point.text}</span>
                  </span>
                </m.li>
              ))}
            </ul>
          )}
        </div>
        <m.div className="flex max-w-144 flex-col gap-3 border-t border-border pt-6" {...rise(5)}>
          <p className="text-sm text-foreground-muted">
            <span className="font-semibold text-foreground">Beautinique</span> {BRAND_LINE}
          </p>
          <ul className="flex flex-wrap gap-2">
            {BRAND_POINTS.map((point) => (
              <li
                key={point}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface/70 px-3 py-1 text-xs font-medium text-foreground"
              >
                <CheckIcon size={16} className="text-success" />
                {point}
              </li>
            ))}
          </ul>
        </m.div>
      </div>
    </aside>
  );
}
