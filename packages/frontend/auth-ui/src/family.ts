import { IDLE_TIMING, type IdleTiming } from '@beautinique/frontend-app-shell';
import { STAFF_APPS, type PasswordApp } from '@beautinique/shared-contracts';

// The two families of dashboard apps (docs/DESIGN.md DS-5.5 and DS-5.6, D-551 rule 7): the staff
// apps, whose accounts come from an invite, and the partner apps, such as Seller, whose people sign
// up by themselves. They share one start, one set of routes, one session and one layout; what is
// different is here, and nowhere else.

export type DashboardFamily = 'staff' | 'partner';

const STAFF: ReadonlySet<PasswordApp> = new Set(STAFF_APPS);

/** The family of a dashboard app. */
export const dashboardFamilyOf = (app: PasswordApp): DashboardFamily =>
  STAFF.has(app) ? 'staff' : 'partner';

const HOUR_MS = 3_600_000;

/** How the shell waits for the end of a session without an act: identity's lives of it (D-181). */
export const IDLE_TIMING_OF: Readonly<Record<DashboardFamily, IdleTiming>> = Object.freeze({
  staff: IDLE_TIMING,
  // A seller's session lives 7 days without an act: one call an hour is enough to say it is used.
  partner: { ...IDLE_TIMING, touchEveryMs: HOUR_MS, idleMs: 7 * 24 * HOUR_MS },
});

/** The words of the sign-in pages that are not the same in both families. */
export interface FamilyWords {
  emailLabel: string;
  /** An example address in the email's field, on sign-in and on the reset. */
  emailPlaceholder: string;
  /** The first step of `/setup`: what the person has in hand, and its field. */
  setupSubtitle: string;
  setupHint: string;
  setupLabel: string;
}

export const FAMILY_WORDS: Readonly<Record<DashboardFamily, FamilyWords>> = Object.freeze({
  staff: {
    emailLabel: 'Work email',
    emailPlaceholder: 'name@company.in',
    setupSubtitle: 'Step 1 of 3: your invite code',
    setupHint:
      'Paste the invite code from your email, or the setup token you were given. It works once, for 72 hours.',
    setupLabel: 'Invite code or setup token',
  },
  partner: {
    emailLabel: 'Email',
    emailPlaceholder: 'name@example.com',
    setupSubtitle: 'Step 1 of 3: your setup token',
    setupHint:
      'Lost your authenticator and your recovery codes? Paste the setup token that Beautinique gave you. It works once, for 72 hours.',
    setupLabel: 'Setup token',
  },
});
