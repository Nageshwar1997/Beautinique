import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// RT-27, RT-28, DS-4.12, DS-5.6: the pages of the areas in a real browser, each step of the walk,
// both lists of a sub-district, and the delivery settings of India and of a sub-district.
for (const path of [
  '/',
  '/?state=27&district=490',
  '/sub-districts/4185',
  '/sub-districts/4185?view=no-mapping',
  '/delivery',
  '/delivery?state=27&district=490&sub=4185',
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

test('a refused save shows why at the top of the sheet, though "Save" is at its end (DS-6.11)', async ({
  page,
}) => {
  await page.goto('/sub-districts/4185');
  await page.getByRole('button', { name: 'Edit' }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit the hub' });
  const name = sheet.getByRole('textbox', { name: /^Name/ });
  await name.fill('Refused');
  const save = sheet.getByRole('button', { name: 'Save' });
  await save.scrollIntoViewIfNeeded();
  await expect(name).not.toBeInViewport();
  await save.click();
  await expect(sheet.getByRole('alert')).toContainText('This hub cannot be saved now.');
  await expect(sheet.getByRole('alert')).toBeInViewport({ ratio: 1 });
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

test('a change that takes its card off the list leaves the focus on the count (DS-8.4)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/sub-districts/4185?show=look');
  const change = page.getByRole('button', { name: 'Change 412108' });
  const dialog = page.getByRole('dialog', { name: 'Change 412108' });
  await change.press('Enter');
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(change).toBeFocused();
  await change.press('Enter');
  await dialog.getByRole('radio', { name: 'Haveli' }).press('Space');
  await dialog.getByLabel('Reason').fill('The hub of Haveli is closer to it.');
  await dialog.getByRole('button', { name: 'Change' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(change).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'needs a look' })).toBeFocused();
});

// From a tablet on the list is a table, and that goes with its last row, before the dialog does.
test('a change that takes the whole table with its last row leaves the focus on the count (DS-8.4)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const dialog = page.getByRole('dialog');
  await page.goto('/sub-districts/4185?show=look');
  await page.getByRole('button', { name: 'Change 412108' }).click();
  await dialog.getByRole('radio', { name: 'Haveli' }).press('Space');
  await dialog.getByLabel('Reason').fill('The hub of Haveli is closer to it.');
  await dialog.getByRole('button', { name: 'Change' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'needs a look' })).toBeFocused();
});

test('on a phone a holiday is added, and the promise moves as its day is typed (D-538)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 720 });
  await page.goto('/delivery?state=27');
  await page.getByRole('button', { name: 'Change: Holidays' }).click();
  const dialog = page.getByRole('dialog', { name: 'Holidays: Maharashtra' });
  await expect(dialog.getByText(/arrives on 23 Dec 2026/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Add a holiday' }).click();
  const added = dialog.getByRole('group', { name: 'Holiday 2' });
  await added.getByLabel('Name').fill('Local holiday');
  await added.getByRole('spinbutton').first().click();
  await page.keyboard.type('23122026');
  await expect(dialog.getByText(/arrives on 24 Dec 2026/)).toBeVisible();
  // The day's parts fit in their card.
  expect(await added.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
  await dialog.getByLabel('Reason').fill('A holiday of the state alone.');
  await dialog.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Holidays' }).getByText('Local holiday'),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(350);
});

test('a hub is archived after a yes, and the focus stays in its card (D-548, DS-8.4)', async ({
  page,
}) => {
  await page.goto('/sub-districts/4185');
  const card = page.getByRole('region', { name: 'Hub' });
  await card.getByRole('button', { name: 'Archive' }).press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Archive Haveli hub?' });
  await expect(dialog.getByText(/^It closes for good/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Archive' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(card.getByText('No hub yet')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Archive' })).toHaveCount(0);
  await expect(card.locator(':focus')).toContainText('No hub yet');
  await expect(card.getByRole('button', { name: 'Set up the hub' })).toBeVisible();
});
