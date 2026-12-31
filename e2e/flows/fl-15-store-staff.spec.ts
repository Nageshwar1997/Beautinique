// FL-15's staff of a store (docs/FLOWS.md, AC-SELLER-1, D-554), in Seller's own build on the real
// services. The Account Owner of an open store invites someone, whose role needs no authenticator:
// they join with a password, sign in with a code by email in a browser that is new, and see the
// record of the store alone. Another role that needs one signs them out, and the next sign-in sets it
// up. The role taken away ends their session at once. The person is the test's own.
import { expect, test, type Page } from '@playwright/test';

import { cardOf, expectSaid, heading, save } from '../harness/application.ts';
import { clearInboxOf, emailCodeOf, inviteCodeOf } from '../harness/inbox.ts';
import { authenticatorOfPage, expectFitsPhones, openStaffTab } from '../harness/invited.ts';
import { checkPages, clientErrorsOf, wakeOnce } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { clearApplicationOf, openStoreOf, STORE } from '../harness/seed-applications.ts';
import { allowSignUpOf } from '../harness/seed-seller.ts';
import { accountOf, authenticatorOf, openWithStepUp, signIn } from '../harness/staff.ts';

const { email } = accountOf('seller');
const PERSON = {
  name: 'Meera Kulkarni',
  // Long, as a real one can be: on a phone it takes more than a line.
  email: 'meera.kulkarni.catalogue.lotus.pune.store@example.org',
  password: 'saffron pebble window orchard',
};

// The flow has minutes for its many steps: one that finds nothing ends it at once all the same.
test.use({ actionTimeout: 30_000 });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'seller', 'Only a store has staff of its own.');
  await wakeOnce(page, info.project.use.baseURL ?? '');
  await clearRateLimits();
  await openStoreOf(email);
  // On the allowlist, with no account left of an earlier run.
  await allowSignUpOf(PERSON.email);
  await clearInboxOf(PERSON.email);
});

test.afterEach(async () => {
  if (test.info().project.name === 'seller') await clearApplicationOf(email);
});

/** The first step of the person's sign-in. */
async function givePassword(page: Page): Promise<void> {
  await expect(page.getByText('Step 1 of 2: your password')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(PERSON.email);
  await page.getByLabel('Password', { exact: true }).fill(PERSON.password);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

test('AC-SELLER-1, D-554: someone joins a store, gets a role that needs an authenticator, and is out once it is taken away', async ({
  page,
  browser,
}, info) => {
  // Two people use an authenticator, and no code of one is given twice.
  test.setTimeout(600_000);
  const clientErrors = clientErrorsOf(page);

  // A session of its own: the run's one is of before the store.
  await page.context().clearCookies();
  const codes = authenticatorOf('seller');
  await signIn(page, 'seller', codes);
  await openWithStepUp(page, codes);
  await expect(cardOf(page, 'Your store')).toContainText(STORE.gstin);

  // The owner's own email has an account: the answer is one line, with nothing of whose it is.
  await openStaffTab(page, 'Invites');
  await heading(page, 'Staff');
  const form = page.getByRole('form', { name: 'Invite someone' });
  await form.getByRole('textbox', { name: /^Name/ }).fill(PERSON.name);
  await form.getByRole('textbox', { name: /^Email/ }).fill(email);
  await form.getByRole('button', { name: /Role/ }).click();
  await page.getByRole('option', { name: 'Catalog Manager' }).click();
  const send = form.getByRole('button', { name: 'Send the invite' });
  await send.click();
  await expect(
    form.getByText('This email cannot be invited. Use another email.').last(),
  ).toBeVisible();
  await form.getByRole('textbox', { name: /^Email/ }).fill(PERSON.email);
  await send.click();
  const waiting = page.getByRole('region', { name: PERSON.name });
  await expect(waiting).toContainText('Catalog Manager');
  await expect(waiting).toContainText('Waiting');
  await expect(page.getByText('9 more invites can go out today.')).toBeVisible();
  await expectFitsPhones(page);

  // They join with a password and the two ticks: the role needs no authenticator.
  const theirs = await browser.newContext({
    baseURL: info.project.use.baseURL ?? '',
    storageState: { cookies: [], origins: [] },
  });
  const there = await theirs.newPage();
  await wakeOnce(there, info.project.use.baseURL ?? '');
  await there.goto('/setup');
  await there.getByLabel('Invite code or setup token').fill(await inviteCodeOf(PERSON.email));
  await there.getByRole('button', { name: 'Continue' }).click();
  await expect(there.getByText(/^You are joining a store as Catalog Manager/)).toBeVisible();
  await expect(there.getByLabel(/^Key: /)).toHaveCount(0);
  await there.getByLabel('New password', { exact: true }).fill(PERSON.password);
  await there.getByText('I am 18 or older').click();
  await there.getByText('and agree to it').click();
  await expectFitsPhones(there);
  await clearInboxOf(PERSON.email);
  await there.getByRole('button', { name: 'Finish setup' }).click();
  await expect(
    there.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();

  // The browser is new: a code by email, once.
  await givePassword(there);
  await expect(there.getByText(/This browser is new to your account/)).toBeVisible();
  await there.getByLabel('Code from the email').fill(await emailCodeOf(PERSON.email));
  await heading(there, 'Welcome');
  await expect(cardOf(there, 'Your role: Catalog Manager')).toBeVisible();
  await expect(cardOf(there, 'Your store')).toContainText(STORE.gstin);
  await expect(
    there.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Staff' }),
  ).toHaveCount(0);
  for (const path of ['/staff', '/store/contacts', '/application/business']) {
    await there.goto(path);
    await heading(there, "You can't open this page");
  }
  expect(await checkPages(there, { '/': 'Welcome', '/account/security': 'Security' })).toEqual([]);
  await clearRateLimits();
  await there.goto('/');
  await signOut(there);
  await givePassword(there);
  await expect(cardOf(there, 'Your role: Catalog Manager')).toBeVisible();

  // Another role signs them out, and asks for an authenticator at the next sign-in.
  await openStaffTab(page, 'People');
  await page.getByRole('button', { name: 'Refresh' }).click();
  const person = page.getByRole('region', { name: PERSON.name });
  await expect(person).toContainText('a code by email in a new browser');
  await openWithStepUp(page, codes);
  await openStaffTab(page, 'People');
  await person.getByRole('button', { name: /^Change the role or last day/ }).click();
  const dialog = page.getByRole('dialog', { name: `Change the role of ${PERSON.name}` });
  await dialog.getByRole('button', { name: /Role/ }).click();
  await page.getByRole('option', { name: 'Dispatch & Inventory' }).click();
  await expect(dialog.getByText(/This role needs an authenticator app/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(person).toContainText('Dispatch & Inventory');
  await there.goto('/account/security');
  await expect(there).toHaveURL(/\/sign-in/);
  await clearInboxOf(PERSON.email);
  await givePassword(there);
  await there.getByLabel('Code from the email').fill(await emailCodeOf(PERSON.email));
  await expect(there.getByText(/Your role now needs an authenticator app/)).toBeVisible();
  const next = await authenticatorOfPage(there);
  await expectFitsPhones(there);
  await there.getByLabel('Code from your authenticator app').fill(await next());
  await there.getByRole('button', { name: 'Set up and sign in' }).click();
  await expect(
    there.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  await there.getByText('I saved them').click();
  await there.getByRole('button', { name: 'Continue to Seller' }).click();
  await expect(there.getByRole('main')).toBeVisible();
  await there.goto('/');
  await expect(cardOf(there, 'Your role: Dispatch & Inventory')).toBeVisible();

  // The role taken away: out at once, and the owner can give one again for a while.
  await openWithStepUp(page, codes);
  await openStaffTab(page, 'People');
  await person.getByRole('button', { name: /^Take away/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(person).toContainText('Role ended');
  await expect(person.getByRole('button', { name: /^Give a role again/ })).toBeVisible();
  await there.goto('/account/security');
  await expect(there).toHaveURL(/\/sign-in/);
  await theirs.close();
  expect(clientErrors).toEqual([]);
});

test('the Account Owner changes whom customers reach, and the pages of the store pass axe in 4 themes, reflow, focus and reduced motion', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.context().clearCookies();
  await signIn(page, 'seller', authenticatorOf('seller'));
  await cardOf(page, 'Who customers reach')
    .getByRole('link', { name: 'See or change the contacts' })
    .click();
  await heading(page, 'Who customers reach');
  const phone = page.getByLabel('Phone of customer care');
  await expect(phone).toHaveValue('9000000001');
  await phone.fill('9000000009');
  await save(page);
  await expectSaid(page, 'Saved');
  await page.reload();
  await expect(phone).toHaveValue('9000000009');
  expect(
    await checkPages(page, {
      '/': 'Welcome',
      '/staff': 'Staff',
      '/staff?view=invites': 'Staff',
      '/store/contacts': 'Who customers reach',
    }),
  ).toEqual([]);
});
