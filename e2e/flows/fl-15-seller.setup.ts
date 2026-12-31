// FL-15's first step (docs/FLOWS.md, AC-IDENTITY-11, D-551): a seller makes their own account at one
// go: the name and email with two ticks, the email's code, the password with an authenticator, and 10
// recovery codes; then a code at sign-in. Its setup project runs before Seller's flows (D-530): the
// session of this sign-in and the authenticator are kept for them.
import { expect, test } from '@playwright/test';

import { clearInboxOf, emailCodeOf } from '../harness/inbox.ts';
import { cspBlocksOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { allowSignUpOf } from '../harness/seed-seller.ts';
import {
  accountOf,
  APP_NAMES,
  authenticatorOf,
  saveAuthenticator,
  sessionFileOf,
  signIn,
} from '../harness/staff.ts';

const APP = 'seller';
const NAME = 'Asha Patil';

test.beforeEach(async () => {
  await clearRateLimits();
});

test('a seller signs up: the two ticks, the email code, the authenticator and the recovery codes, then a code at sign-in', async ({
  page,
}) => {
  const { email, password } = accountOf(APP);
  const cspBlocks = await cspBlocksOf(page);
  await allowSignUpOf(email);
  await clearInboxOf(email);

  // From sign-in, as a new seller comes.
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Create your account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Create your account' })).toBeVisible();
  await expect(page).toHaveURL(/\/sign-up$/);

  // Nothing goes out without both ticks, and reading the notice is not agreeing to it.
  await page.getByLabel('Your full name').fill(NAME);
  await page.getByLabel('Email', { exact: true }).fill(email);
  const adult = page.getByRole('checkbox', { name: 'I am 18 or older' });
  const agreed = page.getByRole('checkbox', { name: /^I have read the Data notice/ });
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Data notice' }).click();
  const notice = await opened;
  await expect(notice.getByRole('heading', { level: 1, name: 'Data notice' })).toBeVisible();
  await expect(notice.getByText('No licensed lawyer has checked this text yet.')).toBeVisible();
  await notice.close();
  await expect(agreed).not.toBeChecked();
  await expect(page.getByLabel('Your full name')).toHaveValue(NAME);
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await expect(agreed).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Step 1 of 4: your name and email')).toBeVisible();
  // The ticks by their words, as a finger does.
  await page.getByText('I am 18 or older').click();
  await page.getByText('and agree to it').click();
  await expect(adult).toBeChecked();
  await expect(agreed).toBeChecked();
  await page.getByRole('button', { name: 'Email me a code' }).click();

  await expect(page.getByText('Step 2 of 4: the code from the email')).toBeVisible();
  await page.getByLabel('Code from the email').fill(await emailCodeOf(email));

  await expect(page.getByText('Step 3 of 4: password and authenticator')).toBeVisible();
  await expect(
    page.getByRole('img', { name: /QR code of the key for your authenticator app/ }),
  ).toBeVisible();
  const key = await page.getByLabel(/^Key: /).getAttribute('aria-label');
  const secret = (key ?? '').replace('Key: ', '').replaceAll(' ', '');
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  saveAuthenticator(APP, secret);
  const codes = authenticatorOf(APP);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Code from your authenticator app').fill(await codes.next());
  await page.getByRole('button', { name: 'Create my account' }).click();

  await expect(page.getByText('Step 4 of 4: your recovery codes')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  // No session yet (SR-011): the password and a code open it.
  await expect(
    page.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();

  await signIn(page, APP, codes);
  await expect(page).toHaveTitle(`Home · ${APP_NAMES[APP] ?? ''}`);
  await expect(page.getByRole('main')).toContainText(`Signed in as ${email}.`);
  // Home, the Inbox and Security (D-551 rule 6, D-553 rule 9), and the bell of the inbox; Help and
  // Credits are in the account menu.
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Inbox', 'Security']);
  await expect(page.getByRole('button', { name: /^Inbox/ })).toBeVisible();
  for (const [path, heading] of [
    ['/inbox', 'Inbox'],
    ['/account/security', 'Security'],
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/data-notice', 'Data notice'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(cspBlocks).toEqual([]);
  // The session every test of Seller's flows starts in.
  await page.context().storageState({ path: sessionFileOf(APP) });
});
