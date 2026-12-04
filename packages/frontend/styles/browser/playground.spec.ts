import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: both pages of the playground in a real browser.
test('the tokens page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('the showcase (Customer home mock) passes axe, reflow, focus and reduced motion', async ({
  page,
}) => {
  expect(await checkPlayground(page, '/showcase.html')).toEqual([]);
});
