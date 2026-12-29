import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// RT-27, RT-28, DS-4.12: a person's own inbox (D-549) and an alert box (D-508) in a real browser.
for (const path of ['/inbox', '/alerts']) {
  test(`${path} passes axe, reflow, focus and reduced motion`, async ({ page }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test('on a phone a row opens what happened, and the bell counts one less', async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 720 });
  await page.goto('/inbox');
  await expect(page.getByRole('button', { name: 'Inbox, 2 unread' })).toBeVisible();
  const row = page.getByRole('button', { name: /^Haveli hub is short of staff/ });
  await row.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Haveli hub is short of staff' });
  await expect(sheet.getByText(/Delivery Partner 1\/2/)).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Open the sub-district' })).toHaveAttribute(
    'href',
    '/sub-districts/4185',
  );
  // The focus comes in just after the sheet, and Escape is for what has the focus.
  await expect(sheet).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Inbox, 1 unread' })).toBeVisible();
  await expect(row).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(350);
});

test('after the last "Load more" the keyboard is on the first new row (DS-8.4)', async ({
  page,
}) => {
  await page.goto('/inbox');
  await page.getByRole('button', { name: 'Load more' }).press('Enter');
  await expect(page.getByRole('button', { name: /^Mulshi hub/ })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});
