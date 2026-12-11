import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Page } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: every component and the Master shell mock, in a real
// browser, in all four themes.
test('the components page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

test('the Master shell mock passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/shell.html')).toEqual([]);
});

/** Problems axe finds in what is on screen now, such as an open dialog. */
async function axeNow(page: Page): Promise<string[]> {
  const { AxeBuilder } = await import('@axe-core/playwright');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => `${violation.id}: ${violation.help}`);
}

test('a dialog traps the focus, closes with Escape and gives the focus back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Edit details' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Edit details' });
  await expect(dialog).toBeVisible();
  expect(await axeNow(page)).toEqual([]);
  for (let step = 0; step < 6; step += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('with reduced motion a dialog is there at once, with nothing moving (DS-4.12)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Edit details' }).click();
  const state = await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const dialog = document.querySelector('[role="dialog"]');
    const modal = dialog?.parentElement;
    return {
      opacity: modal ? getComputedStyle(modal).opacity : null,
      transform: modal ? getComputedStyle(modal).transform : null,
      running: document.getAnimations().filter((animation) => animation.playState === 'running')
        .length,
    };
  });
  expect(state).toEqual({ opacity: '1', transform: 'none', running: 0 });
});

test('the menu opens from the keyboard and its sheet passes axe on a phone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/shell.html');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const sheet = page.getByRole('dialog', { name: 'Beautinique Master' });
  await expect(sheet).toBeVisible();
  expect(await axeNow(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Account' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Profile' })).toBeFocused();
  expect(await axeNow(page)).toEqual([]);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Security' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Account' })).toBeFocused();
});

test('a toast is read out and can be closed from the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Error toast' }).click();
  const region = page.getByRole('region', { name: 'Notifications' });
  const errors = region.locator('ol[aria-live="assertive"]');
  await expect(errors).toContainText("Couldn't save");
  expect(await axeNow(page)).toEqual([]);
  await page.getByRole('button', { name: "Dismiss: Couldn't save" }).click();
  await expect(errors).not.toContainText("Couldn't save");
});
