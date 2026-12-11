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
async function axeNow(page: Page, skip: string[] = []): Promise<string[]> {
  const { AxeBuilder } = await import('@axe-core/playwright');
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .disableRules(skip)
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

test('the pickers open from the keyboard and pass axe while open, in both themes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((name) => {
      document.documentElement.setAttribute('data-theme', name);
    }, theme);

    await page.getByRole('button', { name: /Skin type/ }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeVisible();
    expect(await axeNow(page)).toEqual([]);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('listbox')).toBeHidden();

    await page.getByRole('combobox', { name: 'State' }).fill('ker');
    await expect(page.getByRole('option', { name: 'Kerala' })).toBeVisible();
    // While its list is open, react-aria hides the rest of the page from screen readers and the
    // focus stays in the box; Tab closes the list and brings the page back. So this one rule, here.
    expect(await axeNow(page, ['aria-hidden-focus'])).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Calendar' }).nth(1).click();
    await expect(page.getByRole('grid')).toBeVisible();
    expect(await axeNow(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('grid')).toBeHidden();

    // A range with a time for each end: Done closes it and the focus comes back to its button.
    const offerWindow = page.getByRole('button', { name: 'Calendar' }).nth(3);
    await offerWindow.click();
    const endTime = page.getByRole('group', { name: 'End time' });
    await expect(endTime).toBeVisible();
    expect(await axeNow(page)).toEqual([]);
    await endTime.getByRole('combobox', { name: 'Minute' }).selectOption('40');
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('grid')).toBeHidden();
    await expect(offerWindow).toBeFocused();
    await expect(page.getByRole('group', { name: 'Offer window' })).toContainText('05:40');

    await page.getByRole('button', { name: 'Open the colour picker' }).click();
    await expect(page.getByRole('dialog', { name: 'Colour picker' })).toBeVisible();
    expect(await axeNow(page)).toEqual([]);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /Category/ }).click();
    await expect(page.getByRole('searchbox', { name: 'Search the options' })).toBeFocused();
    await page.keyboard.type('lip');
    await expect(page.getByText('4 options found')).toBeAttached();
    expect(await axeNow(page)).toEqual([]);
    // The first Escape empties the search, the second closes the box.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('searchbox', { name: 'Search the options' })).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('treegrid')).toBeHidden();
    await expect(page.getByRole('button', { name: /Category/ })).toBeFocused();
  }
});
