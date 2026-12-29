// FL-3's first step for Support Desk (docs/FLOWS.md): until its own roles come, the owner's Master
// account signs in to it (D-550), with the authenticator of Master's setup, which runs first. Its
// setup project runs before Support Desk's flows (D-530): the session of this sign-in is kept for
// them.
import { expect, test } from '@playwright/test';

import { cspBlocksOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { accountOf, APP_NAMES, authenticatorOf, sessionFileOf, signIn } from '../harness/staff.ts';

const APP = 'support-desk';

test.beforeEach(async () => {
  await clearRateLimits();
});

test("Master's account signs in to Support Desk with a code: its Home, its nav, Help, Credits and Not found", async ({
  page,
}) => {
  const cspBlocks = await cspBlocksOf(page);
  await signIn(page, APP, authenticatorOf(APP));
  await expect(page).toHaveTitle(`Home · ${APP_NAMES[APP] ?? ''}`);
  await expect(page.getByRole('main')).toContainText(`Signed in as ${accountOf(APP).email}.`);
  // Home and Security alone (D-550): no Inbox and no bell before its first message; Help and Credits
  // are in the account menu.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Security']);
  await expect(page.getByRole('button', { name: /^Inbox/ })).toHaveCount(0);
  await page
    .getByRole('region', { name: 'Your session' })
    .getByRole('link', { name: 'Security' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
  for (const [path, heading] of [
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(cspBlocks).toEqual([]);
  // The session every test of Support Desk's flows starts in.
  await page.context().storageState({ path: sessionFileOf(APP) });
});
