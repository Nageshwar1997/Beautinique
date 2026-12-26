// FL-3's first step for Master (docs/FLOWS.md): the first account from its setup code, the
// authenticator and 10 recovery codes, then a code at sign-in. Its setup project runs before
// Master's flows (D-530): the session of this sign-in and the authenticator are kept for them.
import { expect, test } from '@playwright/test';

import { cspBlocksOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import {
  accountOf,
  APP_NAMES,
  authenticatorOf,
  saveAuthenticator,
  seedMaster,
  sessionFileOf,
  signIn,
} from '../harness/staff.ts';

const APP = 'master';

test.beforeEach(async () => {
  await clearRateLimits();
});

test('the setup code, the authenticator and the recovery codes, then a code at sign-in', async ({
  page,
}) => {
  const { email, password } = accountOf(APP);
  const cspBlocks = await cspBlocksOf(page);
  const token = seedMaster(email);
  await page.goto('/setup');
  await page.getByLabel('Invite code or setup token').fill(token);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('img', { name: /QR code of the key for your authenticator app/ }),
  ).toBeVisible();
  const key = await page.getByLabel(/^Key: /).getAttribute('aria-label');
  const secret = (key ?? '').replace('Key: ', '').replaceAll(' ', '');
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  saveAuthenticator(APP, secret);
  const codes = authenticatorOf(APP);
  await page.getByLabel('New password', { exact: true }).fill(password);
  await page.getByLabel('Code from your authenticator app').fill(await codes.next());
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(
    page.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();

  await signIn(page, APP, codes);
  await expect(page.getByText(email)).toBeVisible();
  await expect(page).toHaveTitle(`Ops · ${APP_NAMES[APP] ?? ''}`);
  for (const [path, heading] of [
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(cspBlocks).toEqual([]);
  // The session every test of Master's flows starts in.
  await page.context().storageState({ path: sessionFileOf(APP) });
});
