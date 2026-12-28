import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: the sign-in mock and the long form, in a real browser.
test('the forms page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('signs in through both steps, and shows the server errors where they belong', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const email = page.getByRole('textbox', { name: 'Work email' });
  await email.fill('asha@glow.in');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Continue' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Email or password is wrong.');
  await expect(alert).toContainText(/Ref: req_demo_\d+/);

  await page.getByLabel('Password', { exact: true }).fill('right');
  await page.getByRole('button', { name: 'Continue' }).click();
  const code = page.getByRole('textbox', { name: 'Code from your authenticator app' });
  await expect(code).toBeVisible();

  await code.pressSequentially('000000');
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('aria-invalid', 'true');

  await code.fill('');
  await code.pressSequentially('123456');
  await expect(
    page
      .getByRole('region', { name: 'Notifications' })
      .getByRole('listitem')
      .getByText('Signed in (mock)'),
  ).toBeVisible();
});

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`a refused long form shows why, though its button is far below (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    // Low enough for the button and the top of the form not to fit together.
    await page.setViewportSize({ width: 390, height: 400 });
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Store name' }).fill('taken');
    await page.getByRole('textbox', { name: 'Contact email' }).fill('care@store.in');
    await page.getByRole('textbox', { name: 'City' }).fill('Pune');
    await page.getByRole('textbox', { name: 'PIN code' }).fill('411001');
    const save = page.getByRole('button', { name: 'Save details' });
    await save.scrollIntoViewIfNeeded();
    await expect(page.getByRole('textbox', { name: 'Store name' })).not.toBeInViewport();
    await save.click();
    await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('alert')).toContainText('There is a store with this name already.');
  });
}

test('the error summary links to each wrong field', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Save details' }).click();
  const summary = page.getByText('Fix 4 problems to continue');
  await expect(summary).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Store name' })).toBeFocused();
  await page.getByRole('link', { name: 'Enter the 6-digit PIN code' }).click();
  await expect(page.getByRole('textbox', { name: 'PIN code' })).toBeFocused();
});
