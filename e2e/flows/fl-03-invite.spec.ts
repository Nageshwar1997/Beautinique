// FL-3's invite (docs/FLOWS.md, AC-IDENTITY-10, D-545): Master puts an email on the
// allowlist and invites it as an Admin of Haveli; the code goes to that inbox alone, sets the account
// up in the Admin app with an authenticator, and signs it in there and in no other app. Then Master
// takes the place away, which ends the Admin's session at once. The account is the test's own, and
// so is its authenticator.
import { totpCode, totpStep } from '@beautinique/backend-crypto';
import { inspectCutOff } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Page } from '@playwright/test';

import { clearInboxOf, inviteCodeOf } from '../harness/inbox.ts';
import { clientErrorsOf } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { seedHaveliAsImported } from '../harness/seed-areas.ts';
import { APP_PORTS } from '../harness/setup.ts';
import { authenticatorOf, openWithStepUp } from '../harness/staff.ts';

const PERSON = {
  name: 'Asha Patil',
  // Long, as a real one can be: on a phone it takes more than a line.
  email: 'asha.patil.haveli.pune.maharashtra.staff@example.org',
  password: 'marble lantern orchard field',
};

test.beforeEach(async () => {
  await clearRateLimits();
});

/**
 * Chooses in a combo box by the keyboard: a click on a list that still comes in can close it. So does
 * a scroll, as when the first letter brings a box at the page's foot into view: it is typed again then.
 */
async function choose(form: ReturnType<Page['getByRole']>, name: RegExp, option: string) {
  const box = form.getByRole('combobox', { name });
  await expect(box).toBeEnabled();
  await expect(async () => {
    await box.fill('');
    await box.fill(option.slice(0, 3));
    await expect(form.page().getByRole('option', { name: option })).toBeVisible({ timeout: 2000 });
    await box.press('ArrowDown');
    await expect(box).toHaveAttribute('aria-activedescendant', /./, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await box.press('Enter');
  await expect(box).toHaveValue(option);
}

/** Codes of the person's own authenticator: each of a later step than the one before (SR-011). */
function authenticatorOfPerson(secret: string) {
  let last = Number.NEGATIVE_INFINITY;
  return async () => {
    last = Math.max(last + 1, totpStep(Date.now()));
    await expect
      .poll(() => totpStep(Date.now()) + 1, { timeout: 60_000 })
      .toBeGreaterThanOrEqual(last);
    return totpCode(secret, last);
  };
}

/** On the narrowest phones nothing of the page is cut off at a side, and it does not scroll sideways. */
async function expectFitsPhones(page: Page) {
  const before = page.viewportSize();
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(inspectCutOff), `at ${String(width)} px`).toEqual([]);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `sideways scroll at ${String(width)} px`).toBe(0);
  }
  if (before !== null) await page.setViewportSize(before);
}

async function signInTo(page: Page, code: () => Promise<string>) {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill(PERSON.email);
  await page.getByLabel('Password', { exact: true }).fill(PERSON.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await code());
}

test("Master's Staff (AC-IDENTITY-10, D-545): an Admin comes by invite, signs in to the Admin app alone, and is out once the place is taken away", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Staff page.');
  const clientErrors = clientErrorsOf(page);
  await seedHaveliAsImported();
  await clearInboxOf(PERSON.email);
  await openWithStepUp(page, authenticatorOf('master'));

  // An invite before the allowlist is refused, at the email's own field (SR-025).
  await page.getByRole('link', { name: 'Staff' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'owner@example.com' })).toContainText('Master');
  const invites = page
    .getByRole('navigation', { name: 'Staff' })
    .getByRole('link', { name: 'Invites' });
  await invites.click();
  const form = page.getByRole('form', { name: 'Invite someone' });
  const fill = async () => {
    await form.getByRole('textbox', { name: /^Name/ }).fill(PERSON.name);
    await form.getByRole('textbox', { name: /^Email/ }).fill(PERSON.email);
    await choose(form, /^State/, 'Maharashtra');
    await choose(form, /^District/, 'Pune');
    await choose(form, /^Sub-district/, 'Haveli');
    await form.getByRole('button', { name: 'Send the invite' }).click();
  };
  await fill();
  await expect(form.getByText(/allowlist/).last()).toBeVisible();
  await expect(page.getByText('No invite is waiting.')).toBeVisible();

  await page.getByRole('link', { name: 'Access' }).first().click();
  await page.getByRole('button', { name: 'Show the allowlist' }).click();
  const allow = page.getByRole('form', { name: 'Add an email to the allowlist' });
  await allow.getByRole('textbox', { name: /Email/ }).fill(PERSON.email);
  await allow.getByRole('button', { name: 'Add email' }).click();
  await expect(
    page.getByRole('grid', { name: 'Allowlist' }).getByRole('rowheader', { name: PERSON.email }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Staff' }).first().click();
  await invites.click();
  await fill();
  const waiting = page.getByRole('region', { name: PERSON.name });
  await expect(waiting).toContainText('Admin, Haveli, Pune, Maharashtra');
  await expect(waiting).toContainText('Waiting');
  await expectFitsPhones(page);

  // The person's own browser, in the Admin app.
  const code = await inviteCodeOf(PERSON.email);
  const theirs = await browser.newContext({
    baseURL: `http://127.0.0.1:${String(APP_PORTS['admin'])}`,
    storageState: { cookies: [], origins: [] },
  });
  const there = await theirs.newPage();
  await there.goto('/setup');
  await there.getByLabel('Invite code or setup token').fill(code);
  await there.getByRole('button', { name: 'Continue' }).click();
  const key = await there.getByLabel(/^Key: /).getAttribute('aria-label');
  const next = authenticatorOfPerson((key ?? '').replace('Key: ', '').replaceAll(' ', ''));
  await there.getByLabel('New password', { exact: true }).fill(PERSON.password);
  await there.getByLabel('Code from your authenticator app').fill(await next());
  await there.getByRole('button', { name: 'Finish setup' }).click();
  await there.getByText('I saved them').click();
  await there.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(
    there.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();
  await signInTo(there, next);
  // Their one place opens by itself, and another one is not there for them (docs/ACCEPTANCE.md).
  await expect(there.getByRole('heading', { level: 1, name: 'Haveli' })).toBeVisible();
  await there.goto('/sub-districts/4186');
  await expect(there.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(there.getByText('Mulshi')).toHaveCount(0);

  // The same password and a right code in Master's own app: no role there (D-545 rule 5).
  const other = await browser.newContext({
    baseURL: `http://127.0.0.1:${String(APP_PORTS['master'])}`,
    storageState: { cookies: [], origins: [] },
  });
  const masters = await other.newPage();
  await signInTo(masters, next);
  await expect(masters.getByText('This account has no role in this app.')).toBeVisible();
  await other.close();

  // In Master the invite has gone and the person is there; the place taken away ends their session.
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText('No invite is waiting.')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Staff' })
    .getByRole('link', { name: 'People' })
    .click();
  const person = page.getByRole('region', { name: PERSON.name });
  await expect(person).toContainText('Haveli, Pune, Maharashtra');
  await expectFitsPhones(page);
  await person.getByRole('button', { name: /^Take away Haveli/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).click();
  await expect(person).toContainText('No place now, so they cannot sign in.');
  await there.goto('/account/security');
  await expect(there).toHaveURL(/\/sign-in/);
  await theirs.close();
  expect(clientErrors).toEqual([]);
});
