// FL-3's first step for Admin (docs/FLOWS.md): in phase 2 the owner's Master account signs in to
// Admin (D-527), with the authenticator of Master's setup, which runs first. Its setup project runs
// before Admin's flows (D-530): the session of this sign-in is kept for them.
import { expect, test, type Page } from '@playwright/test';

import { clearRateLimits } from '../harness/rate-limits.ts';
import { accountOf, APP_NAMES, authenticatorOf, sessionFileOf, signIn } from '../harness/staff.ts';

const APP = 'admin';

test.beforeEach(async () => {
  await clearRateLimits();
});

/** Every CSP block the page saw: none is the only right count. */
async function watchViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __violations: string[] }).__violations = seen;
    window.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
}

test("Master's account signs in to Admin with a code: Home, its nav, Help, Credits and Not found", async ({
  page,
}) => {
  const violations = await watchViolations(page);
  await signIn(page, APP, authenticatorOf(APP));
  await expect(page).toHaveTitle(`Home · ${APP_NAMES[APP] ?? ''}`);
  await expect(page.getByText(accountOf(APP).email)).toBeVisible();
  await expect(page.getByText(/at the latest, and sooner if you leave Admin idle/)).toBeVisible();
  // D-532: Home and Security in the nav (Help and Credits in the account menu), and no inbox bell.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Security']);
  await expect(page.getByRole('button', { name: /Inbox/ })).toHaveCount(0);
  for (const [path, heading] of [
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(await violations()).toEqual([]);
  // The session every test of Admin's flows starts in.
  await page.context().storageState({ path: sessionFileOf(APP) });
});
