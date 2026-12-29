// FL-15's sign-up, what it tells and what it never does (docs/FLOWS.md, SR-018, SR-019, D-551 rule 2):
// an email with an account gets the same page as a new one, and only the inbox says more; one that is
// not on the allowlist is told of the demo. Then its pages for every reader and screen. The sign-up
// itself is Seller's setup.
import { expect, test, type Page } from '@playwright/test';

import { clearInboxOf, emailCodeOf, emailsTo, emailTo } from '../harness/inbox.ts';
import { checkPages } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { allowSignUpOf } from '../harness/seed-seller.ts';
import { accountOf } from '../harness/staff.ts';

/** On the allowlist, with no account. */
const NEW = 'new.seller@example.net';
const STRANGER = 'stranger@example.net';

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'seller', 'Only Seller has a sign-up.');
  await clearRateLimits();
  await page.context().clearCookies();
});

/** The first step, as a person fills it in. */
async function fillFirstStep(page: Page, email: string): Promise<void> {
  await page.goto('/sign-up');
  await page.getByLabel('Your full name').fill('Asha Patil');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByText('I am 18 or older').click();
  await page.getByText('and agree to it').click();
  await page.getByRole('button', { name: 'Email me a code' }).click();
}

/** The page's words once a code was asked for, with the email, the time and the wait taken out. */
async function askForCode(page: Page, email: string): Promise<string> {
  await fillFirstStep(page, email);
  await expect(page.getByText('Step 2 of 4: the code from the email')).toBeVisible();
  const words = await page.getByRole('main').innerText();
  return words
    .replaceAll(email, '<email>')
    .replace(/\d{1,2}:\d{2}\s[ap]m/gi, '<time>')
    .replace(/\d+/g, '<n>');
}

test('an email with an account and a new one: the same page, and only the inbox says more', async ({
  page,
}) => {
  const { email } = accountOf('seller');
  await allowSignUpOf(NEW);
  await clearInboxOf(email);
  await clearInboxOf(NEW);
  const fresh = await askForCode(page, NEW);
  expect(fresh).toContain("We've sent an email to <email>");
  expect(await askForCode(page, email)).toBe(fresh);

  const told = await emailTo(email);
  expect(told.subject).toBe('You already have a Seller account');
  expect(told.text).toContain('nothing was made or changed');
  expect(told.text).not.toMatch(/^\d{6}$/m);
  expect(await emailCodeOf(NEW)).toMatch(/^\d{6}$/);

  // A guess is refused in the words of a wrong code.
  await page.getByLabel('Code from the email').fill('000000');
  await expect(page.getByText('The code is not right.')).toBeVisible();
});

test('an email that is not on the allowlist is told of the demo, and gets no email (SR-018)', async ({
  page,
}) => {
  await clearInboxOf(STRANGER);
  await fillFirstStep(page, STRANGER);
  await expect(
    page.getByText('This is a demo store: only invited emails can have an account.'),
  ).toBeVisible();
  await expect(page.getByText('Step 1 of 4: your name and email')).toBeVisible();
  expect(await emailsTo(STRANGER)).toBe(0);
});

test('/sign-up and /data-notice pass axe in 4 themes, reflow, focus and reduced motion', async ({
  page,
}) => {
  expect(
    await checkPages(page, { '/sign-up': 'Create your account', '/data-notice': 'Data notice' }),
  ).toEqual([]);
});
