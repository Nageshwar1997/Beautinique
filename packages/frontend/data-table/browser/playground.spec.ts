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

test('on a narrow table a word stays whole, and the box scrolls instead of the page', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 768, height: 720 });
  await page.goto('/');
  const table = page.getByRole('grid', { name: 'Orders' });
  await expect(table.getByRole('gridcell', { name: 'Thiruvananthapuram' }).first()).toBeVisible();
  // As narrow as a table is beside a form of its page.
  const box = await table.evaluate((grid) => {
    const scroller = grid.parentElement;
    if (scroller === null) throw new Error('The table has no box.');
    scroller.style.width = '22rem';
    const lines = (cell: Element) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
    };
    return {
      cities: [...grid.querySelectorAll('[role="row"] > :nth-child(3)')]
        .filter(({ textContent }) => textContent === 'Thiruvananthapuram')
        .map(lines),
      scrolls: scroller.scrollWidth > scroller.clientWidth,
      page: document.documentElement.scrollWidth,
    };
  });
  expect(box).toEqual({ cities: [1, 1], scrolls: true, page: 768 });
});

test('after the last "Load more" the keyboard goes on at the first new row (DS-8.4)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const table = page.getByRole('grid', { name: 'Orders' });
  const cards = page.getByRole('list', { name: 'Orders' });
  for (const [width, first, next, onward] of [
    [
      1280,
      table.getByRole('row', { name: 'BQ-1057' }),
      table.getByRole('row', { name: 'BQ-1058' }),
      'ArrowDown',
    ],
    [
      375,
      cards.getByRole('button', { name: 'BQ-1057' }),
      cards.getByRole('button', { name: 'BQ-1058' }),
      'Tab',
    ],
  ] as const) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/');
    const more = page.getByRole('button', { name: 'Load more' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(more).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(more).toHaveCount(0);
    await expect(first).toBeFocused();
    await expect(first).toBeInViewport();
    await page.keyboard.press(onward);
    await expect(next).toBeFocused();
  }
});

test('going up with the arrow keys, no row stops under the header (DS-8.3)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const table = page.getByRole('grid', { name: 'Orders' });
  const more = page.getByRole('button', { name: 'Load more' });
  await more.click();
  await expect(table.getByRole('row')).toHaveCount(17);
  await more.click();
  await expect(more).toHaveCount(0);
  const rows = (await table.getByRole('row').count()) - 1;
  await table.getByRole('row').nth(rows).focus();
  /** How far the focused row reaches under the header, px. */
  const hidden = () =>
    table.evaluate((grid) => {
      const row = document.activeElement;
      const header = grid.querySelector('[role="columnheader"]');
      if (row?.getAttribute('role') !== 'row' || header === null) return null;
      const { bottom } = header.getBoundingClientRect();
      return Math.max(0, Math.round(bottom - row.getBoundingClientRect().top));
    });
  // Where the row stops: read as the box still scrolls, it would be under the header for a moment.
  await expect.poll(hidden).toBe(0);
  for (let at = rows - 1; at >= 1; at -= 1) {
    await page.keyboard.press('ArrowUp');
    await expect(table.getByRole('row').nth(at)).toBeFocused();
    await expect.poll(hidden).toBe(0);
  }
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
  // "Cancel" closes the question alone, not the order under it.
  await reveal.getByRole('button', { name: 'Cancel' }).click();
  await expect(reveal).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Show details: Phone' })).toBeFocused();
  await page.keyboard.press('Enter');
  await reveal.getByRole('button', { name: /Reason/ }).click();
  await page.getByRole('option', { name: 'A customer asked for help' }).click();
  await reveal
    .getByRole('textbox', { name: 'In a few words' })
    .fill('Ticket 4411 about a late parcel');
  await reveal.getByRole('button', { name: 'Show' }).click();
  const phone = sheet.getByText('98777 77710');
  await expect(phone).toBeVisible();
  await expect(phone).toBeFocused();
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
