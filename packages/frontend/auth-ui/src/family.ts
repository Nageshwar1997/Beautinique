import { IDLE_TIMING, type IdleTiming } from '@beautinique/frontend-app-shell';
import { SIGN_UP_APPS, STAFF_APPS, type PasswordApp } from '@beautinique/shared-contracts';

// The two families of dashboard apps (docs/DESIGN.md DS-5.5 and DS-5.6, D-551 rule 7): the staff
// apps, whose accounts come from an invite, and the partner apps, such as Seller, whose people sign
// up by themselves. They share one start, one set of routes, one session and one layout; what is
// different is here, and nowhere else.

export type DashboardFamily = 'staff' | 'partner';

const STAFF: ReadonlySet<PasswordApp> = new Set(STAFF_APPS);

/** The family of a dashboard app. */
export const dashboardFamilyOf = (app: PasswordApp): DashboardFamily =>
  STAFF.has(app) ? 'staff' : 'partner';

/** A partner app: one whose people may sign up by themselves. */
export type PartnerApp = (typeof SIGN_UP_APPS)[number];

/** The partner app that a page is in; the pages that ask for it are in no other app. */
export function partnerAppOf(app: PasswordApp): PartnerApp {
  const partner = SIGN_UP_APPS.find((one) => one === app);
  if (partner === undefined) throw new Error(`${app} is not a partner app.`);
  return partner;
}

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
  /** The first step of `/setup`; how many follow in a partner app is known once the code is read. */
  setupSubtitle: string;
  /** What the password reset needs beside the email. */
  resetHint: string;
}

export const FAMILY_WORDS: Readonly<Record<DashboardFamily, FamilyWords>> = Object.freeze({
  staff: {
    emailLabel: 'Work email',
    emailPlaceholder: 'name@company.in',
    setupSubtitle: 'Step 1 of 3: your invite code',
    resetHint:
      'We will email you a code. You also need your authenticator app, or a recovery code.',
  },
  partner: {
    emailLabel: 'Email',
    emailPlaceholder: 'name@example.com',
    setupSubtitle: 'First step: your code',
    resetHint:
      'We will email you a code. If you sign in with an authenticator app, you also need its code, or a recovery code.',
  },
});
