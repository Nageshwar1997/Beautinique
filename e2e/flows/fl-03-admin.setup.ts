// FL-3's first step for Admin (docs/FLOWS.md): in phase 2 the owner's Master account signs in to
// Admin (D-527), with the authenticator of Master's setup, which runs first. Its setup project runs
// before Admin's flows (D-530): the session of this sign-in is kept for them.
import { expect, test } from '@playwright/test';

import { cspBlocksOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { APP_NAMES, authenticatorOf, sessionFileOf, signIn } from '../harness/staff.ts';

const APP = 'admin';

test.beforeEach(async () => {
  await clearRateLimits();
});

test("Master's account signs in to Admin with a code: its first page, its nav, Help, Credits and Not found", async ({
  page,
}) => {
  const cspBlocks = await cspBlocksOf(page);
  await signIn(page, APP, authenticatorOf(APP));
  await expect(page).toHaveTitle(`Home · ${APP_NAMES[APP] ?? ''}`);
  // D-534, D-549, D-553: the sub-district, the sellers (Master reads them), the Inbox and Security in
  // the nav (Help and Credits in the account menu), and the bell of the inbox.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText([
    /^Sub-district/,
    /^Sellers/,
    /^Inbox/,
    /^Security/,
  ]);
  await expect(page.getByRole('button', { name: /^Inbox/ })).toBeVisible();
  for (const [path, heading] of [
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(cspBlocks).toEqual([]);
  // The session every test of Admin's flows starts in.
  await page.context().storageState({ path: sessionFileOf(APP) });
});
