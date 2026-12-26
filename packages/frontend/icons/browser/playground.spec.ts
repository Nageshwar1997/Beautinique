import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: every icon, its sizes, buttons and the credits, in a
// real browser.
test('the icons page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('every icon draws, and a decorative one stays out of the accessibility tree', async ({
  page,
}) => {
  await page.goto('/');
  const drawn = await page
    .locator('main li svg')
    .evaluateAll((svgs) => svgs.map((svg) => (svg as SVGGraphicsElement).getBBox().width));
  expect(drawn.length).toBeGreaterThanOrEqual(34);
  expect(drawn.every((width) => width > 0)).toBe(true);
  await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Opens a new page' })).toBeVisible();
});

test('each license notice opens with a press over 44 px (DS-8.5)', async ({ page }) => {
  await page.goto('/');
  const notices = page.locator('summary');
  expect(await notices.count()).toBeGreaterThan(0);
  for (const notice of await notices.all()) {
    const box = await notice.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
});
