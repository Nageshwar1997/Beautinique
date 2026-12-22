import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// RT-27, RT-28, DS-4.12, DS-5.6: the pages of the areas in a real browser, each step of the walk
// and both lists of a sub-district.
for (const path of [
  '/',
  '/?state=27&district=490',
  '/sub-districts/4185',
  '/sub-districts/4185?view=no-mapping',
]) {
  test(`${path} passes axe, reflow, focus and reduced motion`, async ({ page }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test("the hub's form says where the pincode is as it is typed (D-537 rule 5)", async ({ page }) => {
  await page.goto('/sub-districts/4185');
  await page.getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit the hub' });
  await expect(sheet.getByText(/The data has/)).toHaveCount(0);
  await sheet.getByLabel('Pincode').fill('412108');
  await expect(sheet.getByText(/The data has 412108 in Mulshi, not in Haveli/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Plot 4, Market Yard, Gultekdi, 412108')).toBeVisible();
});

test('on a phone the pincodes are cards, and "Looks right" empties the list of a look', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/sub-districts/4185?show=look');
  await expect(page.getByRole('grid', { name: 'Pincodes' })).toBeHidden();
  const cards = page.getByRole('list', { name: 'Pincodes' });
  await cards.getByRole('button', { name: '412108 looks right' }).click();
  await expect(cards).toHaveCount(0);
  await expect(page.getByText('Every pincode here has been looked at.').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
