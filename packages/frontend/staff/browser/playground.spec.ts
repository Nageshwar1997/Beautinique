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
    // By the keyboard: a click on a list that still comes in scrolls the page to try again, and a
    // scroll closes the list. So does the first letter when it brings the box into view: it is typed
    // again then.
    const combobox = form.getByRole('combobox', { name: box });
    await expect(combobox).toBeEnabled();
    await expect(async () => {
      await combobox.fill('');
      await combobox.fill(option.slice(0, 3));
      await expect(page.getByRole('option', { name: option })).toBeVisible({ timeout: 2000 });
      await combobox.press('ArrowDown');
      await expect(combobox).toHaveAttribute('aria-activedescendant', /./, { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await combobox.press('Enter');
    await expect(combobox).toHaveValue(option);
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

test('the fields of a place are side by side where there is room, and one under the other on a phone', async ({
  page,
}) => {
  // At rest, so the page's own entrance does not move a field between the two measures.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, together] of [
    [1280, true],
    [350, false],
  ] as const) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/staff?view=invites');
    const form = page.getByRole('form', { name: 'Invite someone' });
    const top = async (name: RegExp) =>
      (await form.getByRole('combobox', { name }).boundingBox())?.y ?? Number.NaN;
    await expect
      .poll(async () => (await top(/^District/)) === (await top(/^Sub-district/)))
      .toBe(together);
  }
});

test('in a dialog the fields of a place are one under the other, on a wide screen too', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/staff');
  await page.getByRole('button', { name: /^Give a place to Asha/ }).click();
  const dialog = page.getByRole('dialog');
  const box = (name: RegExp) => dialog.getByRole('combobox', { name }).boundingBox();
  await expect
    .poll(async () => {
      const [district, sub] = [await box(/^District/), await box(/^Sub-district/)];
      return district !== null && sub !== null && sub.y >= district.y + district.height;
    })
    .toBe(true);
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
