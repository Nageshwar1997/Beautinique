import { expect, test } from '@playwright/test';

import { checkPlayground } from '../src/browser/check.ts';
import { FIXTURE_ORIGIN, FIXTURES } from './fixtures.ts';

// The check proves itself: a page that keeps every rule passes, and each page that breaks one
// rule fails on that rule (D-475).
test.describe('checkPlayground', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(`${FIXTURE_ORIGIN}/**`, async (route) => {
      const html = FIXTURES[new URL(route.request().url()).pathname];
      await (html === undefined
        ? route.fulfill({ status: 404, body: 'Not found' })
        : route.fulfill({ contentType: 'text/html', body: html }));
    });
  });

  const fixture = (path: string) => `${FIXTURE_ORIGIN}${path}`;

  test('passes a page that keeps every rule, in every theme and width', async ({ page }) => {
    expect(await checkPlayground(page, fixture('/good'))).toEqual([]);
  });

  test('AC-FRONTEND-KIT-1: fails text below 4.5:1, in light and in dark', async ({ page }) => {
    const problems = await checkPlayground(page, fixture('/low-contrast'));
    expect(problems).toContainEqual(
      expect.stringMatching(/^axe at 390 px, light: color-contrast \(serious\)/),
    );
    expect(problems).toContainEqual(
      expect.stringMatching(/^axe at 1280 px, dark: color-contrast \(serious\)/),
    );
  });

  test('AC-FRONTEND-KIT-1: fails a button without a name', async ({ page }) => {
    const problems = await checkPlayground(page, fixture('/unnamed-button'));
    expect(problems).toContainEqual(expect.stringMatching(/: button-name \(critical\) on button$/));
  });

  test('RT-28: fails a page that scrolls sideways at 320 px, and only below 400 px', async ({
    page,
  }) => {
    // 16 px of padding on the left and the 400 px box: the right padding does not scroll.
    const problems = await checkPlayground(page, fixture('/too-wide'));
    expect(problems.filter((problem) => problem.startsWith('reflow'))).toEqual([
      'reflow at 320 px: the page is 416 px wide and scrolls sideways',
      'reflow at 360 px: the page is 416 px wide and scrolls sideways',
      'reflow at 390 px: the page is 416 px wide and scrolls sideways',
    ]);
  });

  test('RT-28: fails what a page that clips cuts off, not an ellipsis or a box that scrolls', async ({
    page,
  }) => {
    const problems = await checkPlayground(page, fixture('/cut-off'));
    const reflow = problems.filter((problem) => problem.startsWith('reflow'));
    const cutAt = (width: number) =>
      reflow
        .filter((problem) => problem.startsWith(`reflow at ${String(width)} px`))
        .map((problem) => /<\w+> "\w{4}/.exec(problem)?.[0]);
    for (const width of [320, 360, 390]) {
      expect(cutAt(width)).toEqual(['<button> "Send', '<p> "Unbr', '<p> "Lost']);
    }
    // Wider, only the text that starts before the left side is lost.
    expect(cutAt(1280)).toEqual(['<p> "Lost']);
    expect(reflow[0]).toBe(
      'reflow at 320 px: <button> "Send it" is cut off, it goes from 16 to 416 px',
    );
  });

  test('DS-8.3: fails focus hidden under a fixed bottom bar', async ({ page }) => {
    const problems = await checkPlayground(page, fixture('/focus-under-bar'));
    expect(problems).toContainEqual(
      expect.stringMatching(
        /^focus at 390 px: <button> "Action \d+" is hidden under a sticky or fixed element$/,
      ),
    );
  });

  test('DS-4.12: fails an endless animation that reduced motion does not stop', async ({
    page,
  }) => {
    const problems = await checkPlayground(page, fixture('/endless-spinner'));
    expect(problems).toEqual(['reduced motion: spin on <div> still moves']);
  });

  test('RT-28: checks an app once it shows its page, not while it starts', async ({ page }) => {
    const problems = await checkPlayground(page, fixture('/late'), {
      ready: (late) => late.getByRole('heading', { name: 'Too wide, later' }).waitFor(),
    });
    expect(problems).toContainEqual(
      expect.stringMatching(/^reflow at 320 px: the page is 4\d\d px wide/),
    );
  });

  test('waits for the h1 of a page whose own part comes later', async ({ page }) => {
    const problems = await checkPlayground(page, fixture('/late'));
    expect(problems).toContainEqual(
      expect.stringMatching(/^reflow at 320 px: the page is 4\d\d px wide/),
    );
  });

  test('fails a page that shows nothing, and one whose script throws', async ({ page }) => {
    expect(await checkPlayground(page, fixture('/white'))).toEqual([
      'the page shows no h1 within 10 seconds',
    ]);
    expect(await checkPlayground(page, fixture('/throws'))).toEqual([
      'an error in the page: no such thing',
    ]);
  });
});

test('the playground of the shell passes', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});
