import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// RT-27, RT-28, DS-4.12, DS-5.6, DS-6.2: the list of a staff app in a real browser.
test('the data table page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('the header stays in sight while the rows scroll, and "Load more" brings the next page', async ({
  page,
}) => {
  // At rest, so the table's own entrance does not move the header under the measure.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const table = page.getByRole('grid', { name: 'Orders' });
  await expect(table.getByRole('row')).toHaveCount(9);
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(table.getByRole('row')).toHaveCount(17);

  // Only the box scrolls (DS-6.14): the header stays at its top, the last row comes into sight.
  const header = table.getByRole('columnheader', { name: 'Order' });
  const before = await header.boundingBox();
  await table.evaluate((grid) => {
    const box = grid.parentElement;
    if (box !== null) box.scrollTop = box.scrollHeight;
  });
  await expect(table.getByRole('row').nth(16)).toBeInViewport();
  expect((await header.boundingBox())?.y).toBe(before?.y);
});

test('the search lives in the address, / goes to it and ? lists the keys', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?q=pune');
  const table = page.getByRole('grid', { name: 'Orders' });
  await expect(table.getByRole('row')).toHaveCount(7);

  await page.getByRole('heading', { name: 'Data table' }).click();
  await page.keyboard.press('/');
  await expect(page.getByRole('textbox', { name: 'Search orders' })).toBeFocused();
  await page.keyboard.type('BQ-1041');
  await expect(page).toHaveURL(/q=puneBQ-1041/);
  await page.getByRole('textbox', { name: 'Search orders' }).fill('');
  await expect(page).not.toHaveURL(/q=/);

  await page.getByRole('heading', { name: 'Data table' }).click();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a row opens its detail; the phone shows after a reason', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const table = page.getByRole('grid', { name: 'Orders' });
  await table.getByRole('row').nth(1).focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'BQ-1041' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Show details: Phone' }).click();
  const reveal = page.getByRole('dialog', { name: 'Show phone' });
  await reveal.getByRole('button', { name: /Reason/ }).click();
  await page.getByRole('option', { name: 'A customer asked for help' }).click();
  await reveal
    .getByRole('textbox', { name: 'In a few words' })
    .fill('Ticket 4411 about a late parcel');
  await reveal.getByRole('button', { name: 'Show' }).click();
  await expect(sheet.getByText('98777 77710')).toBeVisible();
});

test('a phone shows cards, and a card opens its detail', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('grid', { name: 'Orders' })).toBeHidden();
  const cards = page.getByRole('list', { name: 'Orders' });
  await expect(cards.getByRole('listitem')).toHaveCount(8);
  await cards.getByRole('button', { name: 'BQ-1042' }).click();
  await expect(page.getByRole('dialog', { name: 'BQ-1042' })).toBeVisible();
});
