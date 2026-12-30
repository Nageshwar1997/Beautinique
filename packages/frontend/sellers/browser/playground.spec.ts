import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Page } from '@playwright/test';

import { id } from '../test/fixtures.ts';

// RT-27, RT-28, DS-4.12: the sellers' lists, an application and the new states (D-553) in a real
// browser, as a Seller Ops Lead has them.
for (const path of ['/sellers', '/sellers?view=states', `/sellers/${id(1)}`, `/sellers/${id(4)}`]) {
  test(`${path} passes axe, reflow, focus and reduced motion`, async ({ page }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test('on a phone an application is answered by the keyboard, and the next one opens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 720 });
  await page.goto(`/sellers/${id(1)}`);
  await expect(page.getByRole('button', { name: 'Approve' })).toBeDisabled();
  for (const part of ['Business', 'Brand', 'GST', 'Contacts for customers']) {
    const looks = page.getByRole('radiogroup', { name: `How does ${part} look?` });
    await looks.getByRole('radio', { name: 'Looks right' }).press('Space');
  }
  expect(await fits(page)).toBe(350);
  await page.getByRole('button', { name: 'Approve' }).press('Enter');
  const dialog = page.getByRole('alertdialog', { name: 'Approve Rose Labs 1?' });
  await dialog.getByRole('button', { name: 'Approve' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  const next = page.getByRole('link', { name: 'Next application' });
  await expect(next).toBeInViewport();
  await expect(page.locator(':focus')).toContainText('Your answer is given');
  await next.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Rose Labs 2' })).toBeInViewport();
  // The keyboard is at the page's start again (DS-8.7): on its heading, or on the whole of it when
  // the application had not loaded yet.
  await expect(page.locator('main:focus, main h1:focus')).toHaveCount(1);
});

test('a part that needs a change asks for its reason, on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 720 });
  await page.goto(`/sellers/${id(2)}`);
  const looks = page.getByRole('radiogroup', { name: 'How does Brand look?' });
  await looks.getByRole('radio', { name: 'Needs a change' }).press('Space');
  await page.getByRole('button', { name: /What is wrong/ }).press('Enter');
  await page.getByRole('option', { name: 'The proof has run out.' }).press('Enter');
  await expect(page.getByRole('textbox', { name: /Note to the seller/ })).toBeVisible();
  expect(await fits(page)).toBe(350);
});

test('after the last "Load more" the keyboard is on the first new row (DS-8.4)', async ({
  page,
}) => {
  await page.goto('/sellers?view=approved');
  await page.getByRole('button', { name: 'Load more' }).press('Enter');
  await expect(page.getByRole('link', { name: /^Rose Labs 7/ })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});
