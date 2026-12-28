import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// RT-27, RT-28, DS-4.12, DS-5.6: the Staff page in a real browser, its two tabs and an invite with
// its place chosen in the address.
for (const path of [
  '/staff',
  '/staff?view=invites',
  '/staff?view=invites&role=admin&district=487&sub=4160',
]) {
  test(`${path} passes axe, reflow, focus and reduced motion`, async ({ page }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test('on a phone a Super Admin invites an Admin of their own district (D-547)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 720 });
  await page.goto('/staff?view=invites');
  const form = page.getByRole('form', { name: 'Invite someone' });
  await form.getByRole('textbox', { name: /^Name/ }).fill('Meera Rao');
  await form.getByRole('textbox', { name: /^Email/ }).fill('new@example.com');
  for (const [box, option] of [
    [/^District/, 'Nashik'],
    [/^Sub-district/, 'Niphad'],
  ] as const) {
    // As a person does: into the box, and then the keys. A list that opens while the page still
    // scrolls to its box closes again.
    await form.getByRole('combobox', { name: box }).click();
    await page.keyboard.type(option.slice(0, 3));
    await page.getByRole('option', { name: option }).click();
  }
  const send = form.getByRole('button', { name: 'Send the invite' });
  await send.click();
  await expect(form.getByText(/Ask the Master to add it/).first()).toBeVisible();
  // What was typed is still there: only the email changes.
  await form.getByRole('textbox', { name: /^Email/ }).fill('meera.rao@example.com');
  await send.click();
  await expect(page.getByRole('region', { name: 'Meera Rao' }).first()).toContainText(
    'Niphad, Nashik, Maharashtra',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(350);
});

test('a place taken away leaves the focus on the page (DS-8.4)', async ({ page }) => {
  await page.goto('/staff');
  await page
    .getByRole('button', { name: /^Take away Mulshi, Pune, Maharashtra from Asha/ })
    .press('Enter');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Take away' }).press('Enter');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Take away Mulshi/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'People' })).toBeFocused();
});
