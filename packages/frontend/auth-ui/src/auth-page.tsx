import { MAIN_ID } from '@beautinique/frontend-app-shell';
import { cn, useMotionPreset } from '@beautinique/frontend-components';
import { LockIcon } from '@beautinique/frontend-icons';
import { AnimatePresence, m } from 'motion/react';
import type { ReactNode } from 'react';

import { useStaffAuth } from './config.tsx';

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

/**
 * The page of the sign-in, the setup and the reset: one card on the brand's light, the app's name
 * and its own address under it, so a page that only looks like it is easier to spot (DS-5.10,
 * SR-012). It is the page's `<main>`, where "Skip to content" and a new page's focus go.
 */
export function AuthPage({ title, subtitle, stepKey, wide, footer, children }: AuthPageProps) {
  const { appName, host } = useStaffAuth();
  const preset = useMotionPreset();
  return (
    <main
      id={MAIN_ID}
      className="relative isolate flex min-h-dvh flex-col items-center justify-center gap-6 overflow-hidden bg-background px-gutter py-10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 size-144 -translate-x-1/2 rounded-full bg-brand-gradient opacity-15 blur-3xl"
      />
      <div className="relative flex w-full flex-col items-center gap-6">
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
                id="auth-title"
                className="font-display text-xl font-semibold text-balance focus:outline-none"
              >
                {title}
              </h1>
              {subtitle === undefined ? null : (
                <p className="text-sm text-foreground-muted">{subtitle}</p>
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
            </m.div>
          </AnimatePresence>
        </m.section>
        <p className="max-w-dialog text-center text-sm text-foreground-muted">
          Beautinique {appName} is only at{' '}
          <span className="font-mono font-medium wrap-anywhere text-foreground">{host}</span>. Check
          the address before you type your password.
        </p>
        {footer}
      </div>
    </main>
  );
}
