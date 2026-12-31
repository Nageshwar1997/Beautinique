// A person who comes by invite (D-545): Master's allowlist and form, and the person's own browser and
// authenticator, which sets the account up in the app of its role. TEST values only.
import { totpCode, totpStep } from '@beautinique/backend-crypto';
import { inspectCutOff } from '@beautinique/frontend-test-utils/browser';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { inviteCodeOf } from './inbox.ts';
import { APP_PORTS } from './setup.ts';

export interface Person {
  name: string;
  email: string;
  password: string;
}

/**
 * Chooses in a combo box by the keyboard: a click on a list that still comes in can close it. So does
 * a scroll, as when the first letter brings a box at the page's foot into view: it is typed again then.
 */
export async function choose(form: ReturnType<Page['getByRole']>, name: RegExp, option: string) {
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

/** The person's authenticator app, once it has the key that the page shows. */
export async function authenticatorOfPage(page: Page): Promise<() => Promise<string>> {
  const key = await page.getByLabel(/^Key: /).getAttribute('aria-label');
  return authenticatorOfPerson((key ?? '').replace('Key: ', '').replaceAll(' ', ''));
}

/** On the narrowest phones nothing of the page is cut off at a side, and it does not scroll sideways. */
export async function expectFitsPhones(page: Page) {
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

/** Puts emails on the allowlist, from any page of Master with a step-up. */
export async function allowEmails(page: Page, ...emails: readonly string[]): Promise<void> {
  await page.getByRole('link', { name: 'Access' }).first().click();
  await page.getByRole('button', { name: 'Show the allowlist' }).click();
  const allow = page.getByRole('form', { name: 'Add an email to the allowlist' });
  for (const email of emails) {
    await allow.getByRole('textbox', { name: /Email/ }).fill(email);
    await allow.getByRole('button', { name: 'Add email' }).click();
    await expect(
      page.getByRole('grid', { name: 'Allowlist' }).getByRole('rowheader', { name: email }),
    ).toBeVisible();
  }
}

export async function signInTo(
  page: Page,
  { email, password }: Person,
  code: () => Promise<string>,
): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await code());
}

/** Opens a tab of the Staff page, from any page of the app. */
export async function openStaffTab(page: Page, name: string): Promise<void> {
  await page.getByRole('link', { name: 'Staff' }).first().click();
  await page.getByRole('navigation', { name: 'Staff' }).getByRole('link', { name }).click();
}

/** Gives the fresh code that a change of the staff asks for: a sign-in is not one (SR-026). */
export async function giveCode(page: Page, next: () => Promise<string>): Promise<void> {
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  await dialog.getByRole('textbox').fill(await next());
  await expect(dialog).toHaveCount(0);
}

/** The person takes the code of the email to the app of the role, sets up there and signs in. */
export async function acceptInvite(
  browser: Browser,
  app: 'admin' | 'super-admin',
  person: Person,
): Promise<{ context: BrowserContext; page: Page; next: () => Promise<string> }> {
  const code = await inviteCodeOf(person.email);
  const context = await browser.newContext({
    baseURL: `http://127.0.0.1:${String(APP_PORTS[app])}`,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto('/setup');
  await page.getByLabel('Invite code or setup token').fill(code);
  await page.getByRole('button', { name: 'Continue' }).click();
  const next = await authenticatorOfPage(page);
  await page.getByLabel('New password', { exact: true }).fill(person.password);
  await page.getByLabel('Code from your authenticator app').fill(await next());
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(
    page.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();
  await signInTo(page, person, next);
  return { context, page, next };
}
