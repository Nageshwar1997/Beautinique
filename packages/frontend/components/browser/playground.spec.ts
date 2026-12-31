import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Locator, type Page } from '@playwright/test';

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

test('on a slow device too, what closes gives the focus back to its opener', async ({ page }) => {
  await page.goto('/');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  for (const [opener, box] of [
    [page.getByRole('button', { name: 'Small dialog' }), page.getByRole('dialog')],
    [page.getByRole('button', { name: 'Sheet from the end' }), page.getByRole('dialog')],
    [page.getByRole('button', { name: /Concerns/ }).first(), page.getByRole('listbox')],
  ] as const) {
    await opener.press('Enter');
    await expect
      .poll(() => box.evaluate((node) => node.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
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

/** Is it on the screen, and does nothing around it make it see-through? */
function isSeen(box: Locator): Promise<boolean> {
  return box.evaluate((node) => {
    const { left, right, top, bottom } = node.getBoundingClientRect();
    let opacity = 1;
    for (let at: Element | null = node; at !== null; at = at.parentElement) {
      opacity *= Number(getComputedStyle(at).opacity);
    }
    return opacity === 1 && left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
  });
}

test('while the animations do not come, what opens is seen all the same (DS-4.11)', async ({
  page,
}) => {
  const html = page.locator('html');
  let isRefused = true;
  await page.route(/motion-features/, (route) => (isRefused ? route.abort() : route.continue()));
  await page.goto('/');
  await expect(html).toHaveAttribute('data-motion-late', '');
  const dialog = page.getByRole('dialog');
  for (const [opener, box] of [
    [page.getByRole('button', { name: 'Small dialog' }), dialog],
    [page.getByRole('button', { name: 'Sheet from the start' }), dialog],
    [page.getByRole('button', { name: 'Sheet from the end' }), dialog],
    [page.getByRole('button', { name: 'Sheet from the bottom' }), dialog],
    [page.getByRole('button', { name: /Concerns/ }).first(), page.getByRole('listbox')],
  ] as const) {
    await opener.click();
    await expect.poll(() => isSeen(box)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(box).toHaveCount(0);
  }
  // It is asked for again: with it here the mark goes, and what is seen stays.
  await page.getByRole('button', { name: 'Small dialog' }).click();
  isRefused = false;
  await expect(html).not.toHaveAttribute('data-motion-late', { timeout: 10_000 });
  expect(await isSeen(dialog)).toBe(true);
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

test('a bottom sheet pulled down by its handle closes; a short pull settles back (DS-4.11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Sheet from the bottom' });
  const sheet = page.getByRole('dialog', { name: 'From the bottom' });
  const pull = async (distance: number) => {
    const handle = page.locator('[data-sheet-handle]');
    const box = await handle.boundingBox();
    if (box === null) throw new Error('The handle is not on screen.');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + distance, { steps: 12 });
    await page.mouse.up();
  };
  await open.click();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400);
  await pull(30);
  await page.waitForTimeout(400);
  await expect(sheet).toBeVisible();
  await pull(220);
  await expect(sheet).toBeHidden();
});

test('a field shows the full focus ring from the keyboard, the soft one from a click (DS-8.3)', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.getByRole('textbox', { name: 'Store name' });
  const ring = () =>
    input.evaluate((element) => {
      const box = element.parentElement;
      return box === null ? '' : getComputedStyle(box).outlineStyle;
    });
  await input.click();
  expect(await ring()).toBe('none');
  await input.blur();
  await page.getByRole('textbox', { name: 'Store name' }).focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  expect(await ring()).not.toBe('none');
});

test('in a FieldRow the boxes line up, whatever the hint or an error; on a phone they stack (DS-6.11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const email = page.getByRole('textbox', { name: 'Work email' });
  const store = page.getByRole('textbox', { name: 'Store name' });
  // From the top of the page, so a scroll as the field takes the focus does not count.
  const top = (input: typeof email) =>
    input.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  // "Work email" has a hint under its label, "Store name" has none: still one line.
  expect(await top(email)).toBe(await top(store));
  // An error under one box moves no box.
  const before = await top(store);
  await email.fill('asha');
  await expect(page.getByText('Enter an email address, like name@company.in')).toBeVisible();
  expect(await top(email)).toBe(before);
  expect(await top(store)).toBe(before);
  // One column on a phone: the fields stack, the second under the first one's error.
  await page.setViewportSize({ width: 375, height: 800 });
  const error = await page.getByText('Enter an email address, like name@company.in').boundingBox();
  const storeLabel = await page.getByText('Store name', { exact: true }).boundingBox();
  expect(error).not.toBeNull();
  expect(storeLabel).not.toBeNull();
  if (error === null || storeLabel === null) return;
  expect(storeLabel.y).toBeGreaterThan(error.y + error.height);
});

test('a toast is read out and can be closed from the keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Error toast' }).click();
  const region = page.getByRole('region', { name: 'Notifications' });
  // Shown in the stack, and read at once from the assertive live region.
  await expect(region.getByRole('listitem')).toContainText("Couldn't save");
  const errors = region.locator('[aria-live="assertive"]');
  await expect(errors).toContainText("Couldn't save");
  expect(await axeNow(page)).toEqual([]);
  await page.getByRole('button', { name: "Dismiss: Couldn't save" }).click();
  await expect(errors).not.toContainText("Couldn't save");
});

test('a range keeps its first day over the month, year and time selects', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Calendar' }).nth(3).click();
  const grid = page.getByRole('grid');
  await grid.getByRole('button', { name: 'Wednesday, 30 December 2026' }).click();
  // A real press on each select, as a mouse makes it; the browser's own list takes the choice.
  const choose = async (select: Locator, option: string) => {
    await select.click();
    await select.selectOption(option);
  };
  await choose(page.getByRole('combobox', { name: 'Month' }), 'January');
  await choose(page.getByRole('combobox', { name: 'Year' }), '2027');
  const startTime = page.getByRole('group', { name: 'Start time' });
  await choose(startTime.getByRole('combobox', { name: 'Hour' }), '09');
  await grid.getByRole('button', { name: 'Tuesday, 5 January 2027' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(grid).toBeHidden();
  const parts = page.getByRole('group', { name: 'Offer window' }).getByRole('spinbutton');
  const days = (await parts.allTextContents()).filter((_, part) => part % 6 < 3);
  expect(days).toEqual(['30', '12', '2026', '05', '01', '2027']);
});

test('a word longer than its box breaks in a dialog and a toast', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [350, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Remove a person' }).click();
    const dialog = page.getByRole('alertdialog', { name: /^Remove firstname/ });
    const text = [dialog.getByRole('heading'), dialog.getByText(/loses the app at once/)];
    for (const part of [...text, page.locator('.z-modal')]) {
      const [needs, has] = await part.evaluate((node) => [node.scrollWidth, node.clientWidth]);
      expect(needs).toBeLessThanOrEqual(has);
    }
    await dialog.getByRole('button', { name: 'Remove' }).click();
    const toast = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
    const close = await toast.getByRole('button', { name: /^Dismiss/ }).boundingBox();
    await expect(toast.getByRole('paragraph')).toHaveCount(2);
    for (const part of await toast.getByRole('paragraph').all()) {
      // The end of the letters, which can run out of the box of their line.
      const end = await part.evaluate((node) => {
        const letters = document.createRange();
        letters.selectNodeContents(node);
        return letters.getBoundingClientRect().right;
      });
      expect(end).toBeLessThanOrEqual(close?.x ?? 0);
    }
  }
});

test('the pickers open from the keyboard and pass axe while open, in both themes', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  // Both themes, each also with high contrast (DS-3.6).
  for (const [theme, contrast] of [
    ['light', false],
    ['dark', false],
    ['light', true],
    ['dark', true],
  ] as const) {
    await page.evaluate(
      ([name, more]) => {
        document.documentElement.setAttribute('data-theme', name);
        if (more) document.documentElement.setAttribute('data-contrast', 'more');
        else document.documentElement.removeAttribute('data-contrast');
      },
      [theme, contrast] as const,
    );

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

test("above a phone's keyboard nothing of the page shows under a sheet or a dialog", async ({
  page,
}) => {
  // Still, so that what is measured is where they rest, not their way in.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 412, height: 839 });
  // A phone's browser with a bar at its bottom: the keyboard hides the bar, and the height the
  // browser tells is still without the bar's place (the owner's phone, 2026-12-23).
  const keyboardTop = 500;
  const told = keyboardTop - 56;
  await page.addInitScript((height) => {
    Object.defineProperty(VisualViewport.prototype, 'height', { get: () => height });
  }, told);
  await page.goto('/');

  /** What is at the middle of the screen, in the strip between the told height and the keyboard. */
  const strip = (name: string) =>
    page.evaluate(
      ({ name, from, to }) => {
        const dialog = [...document.querySelectorAll('[role="dialog"]')].find(
          (one) =>
            document.getElementById(one.getAttribute('aria-labelledby') ?? '')?.textContent ===
            name,
        );
        const panel = dialog?.parentElement;
        const seen = new Set<string>();
        for (let y = from + 1; y < to; y += 5) {
          const there = document.elementFromPoint(206, y);
          if (panel?.contains(there)) seen.add('panel');
          else seen.add(there?.closest('.z-modal') ? 'backdrop' : 'page');
        }
        return [...seen];
      },
      { name, from: told, to: keyboardTop },
    );

  await page.getByRole('button', { name: 'Sheet from the bottom' }).click();
  const sheet = page.getByRole('dialog', { name: 'From the bottom' });
  await expect.poll(() => strip('From the bottom')).toEqual(['panel']);
  const words = await sheet.getByText('A sheet holds a menu').boundingBox();
  expect((words?.y ?? 0) + (words?.height ?? 0)).toBeLessThanOrEqual(told);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Edit details' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit details' });
  await expect(dialog).toBeVisible();
  await expect.poll(() => strip('Edit details')).toEqual(['backdrop']);
});

test('toasts come in at the bottom, close in place and swipe away', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const toasts = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
  const undo = page.getByRole('button', { name: 'Toast with undo' });
  await undo.click();
  await undo.click();
  await expect(toasts).toHaveCount(2);
  await page.waitForTimeout(400);

  // Per frame, until the last toast is gone or the time is up: each toast's top and opacity.
  const watch = (act: string, ms: number) =>
    page.evaluate(
      async ([action, length]) => {
        const items = () => [
          ...document.querySelectorAll<HTMLElement>('section[aria-label="Notifications"] li'),
        ];
        const frames: { top: number; opacity: number; text: string }[][] = [];
        const done = new Promise<void>((resolve) => {
          const started = performance.now();
          const tick = () => {
            frames.push(
              items().map((item) => ({
                top: Math.round(item.getBoundingClientRect().top),
                opacity: Number(getComputedStyle(item).opacity),
                text: item.textContent,
              })),
            );
            if (performance.now() - started < Number(length)) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        if (action === 'error') {
          [...document.querySelectorAll('button')]
            .find((b) => b.textContent === 'Error toast')
            ?.click();
        } else {
          items()[1]?.querySelector<HTMLButtonElement>('button[aria-label^="Dismiss"]')?.click();
        }
        await done;
        return frames;
      },
      [act, String(ms)] as const,
    );

  // A new one (an error too) comes in at the bottom and rises; the others move up over frames.
  const coming = await watch('error', 600);
  const last = coming.at(-1) ?? [];
  expect(last).toHaveLength(3);
  expect(last[2]?.text).toContain("Couldn't save");
  const firstTops = new Set(coming.map((frame) => frame[0]?.top));
  expect(firstTops.size).toBeGreaterThan(3);
  expect(last[0]?.top).toBeLessThan(coming[0]?.[0]?.top ?? 0);

  // A closed one fades in place; the one above waits, then closes up over frames.
  const going = await watch('close', 700);
  const fading = going.filter((frame) => frame.length === 3 && (frame[1]?.opacity ?? 1) < 1);
  expect(fading.length).toBeGreaterThan(2);
  const waited = new Set(fading.map((frame) => frame[0]?.top));
  expect(waited.size).toBeLessThanOrEqual(2);
  const closing = going.filter((frame) => frame.length === 2);
  expect(new Set(closing.map((frame) => frame[0]?.top)).size).toBeGreaterThan(3);
  await expect(toasts).toHaveCount(2);

  // Drags start on the card: one that begins on Undo is no swipe and, off the button, no press.
  await undo.click();
  await expect(toasts).toHaveCount(3);
  const drag = async (from: { x: number; y: number }, by: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step += 1) {
      await page.mouse.move(from.x + (by * step) / 8, from.y);
    }
    await page.mouse.up();
  };
  const middle = async (locator: ReturnType<typeof toasts.first>) => {
    const box = await locator.boundingBox();
    if (box === null) throw new Error('nothing to drag');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await drag(await middle(toasts.last().getByRole('button', { name: 'Undo' })), 120);
  await page.waitForTimeout(600);
  await expect(toasts).toHaveCount(3);
  await expect(page.getByText('Restored')).toHaveCount(0);

  // A short drag on the text snaps back; a long one closes the toast.
  const title = toasts.getByText("Couldn't save", { exact: true });
  await drag(await middle(title), 40);
  await page.waitForTimeout(600);
  await expect(toasts).toHaveCount(3);
  await drag(await middle(title), 160);
  await expect(toasts).toHaveCount(2);
  await expect(page.getByText("Couldn't save")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a mouse close leaves the other clocks running, keyboard focus stops them, a new one shows', async ({
  page,
}) => {
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Notifications' });
  const saved = region.getByRole('listitem').filter({ hasText: 'Saved' });
  // The bar's animation says whether the clock runs.
  const clock = () =>
    saved
      .first()
      .evaluate(
        (card) => card.querySelector(':scope > span:last-child')?.getAnimations()[0]?.playState,
      );

  await page.getByRole('button', { name: 'Success toast' }).click();
  await page.getByRole('button', { name: 'Error toast' }).click();
  await region.getByRole('button', { name: "Dismiss: Couldn't save" }).click();
  await page.mouse.move(10, 10);
  await expect.poll(clock).toBe('running');
  await expect(saved).toHaveCount(0, { timeout: 7000 });

  // Keyboard focus in a toast stops the clocks; a mouse press elsewhere lets them go.
  await page.getByRole('button', { name: 'Success toast' }).click();
  await page.mouse.move(10, 10);
  await page.keyboard.press('Shift');
  await region.getByRole('button', { name: 'Dismiss: Saved' }).focus();
  await expect.poll(clock).toBe('paused');
  await page.mouse.click(10, 10);
  await expect.poll(clock).toBe('running');
  await region.getByRole('button', { name: 'Dismiss: Saved' }).click();
  await expect(saved).toHaveCount(0);

  // Three errors (they stay), then a success: it shows, and the oldest error makes room.
  for (let count = 0; count < 3; count += 1) {
    await page.getByRole('button', { name: 'Error toast' }).click();
  }
  await page.getByRole('button', { name: 'Success toast' }).click();
  await expect(region.getByRole('listitem')).toHaveCount(3);
  await expect(region.getByRole('listitem').last()).toContainText('Saved');
});

test('every toast tone and kind passes axe, in both themes; three at most', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const region = page.getByRole('region', { name: 'Notifications' });
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  // Both themes, each also with high contrast (DS-3.6).
  for (const [theme, contrast] of [
    ['light', false],
    ['dark', false],
    ['light', true],
    ['dark', true],
  ] as const) {
    await page.evaluate(
      ([name, more]) => {
        document.documentElement.setAttribute('data-theme', name);
        if (more) document.documentElement.setAttribute('data-contrast', 'more');
        else document.documentElement.removeAttribute('data-contrast');
      },
      [theme, contrast] as const,
    );
    for (const set of [
      ['Neutral toast', 'Success toast', 'Info toast'],
      ['Warning toast', 'Error toast', 'Title only'],
      ['Toast with undo', 'Stays until closed', 'Long text'],
      ['Error that closes in 8 s', 'Undo for 10 s', 'Title only'],
    ]) {
      await press('Close all');
      for (const name of set) await press(name);
      await expect(region.getByRole('listitem')).toHaveCount(3);
      expect(await axeNow(page)).toEqual([]);
    }
  }
  // One after another: the first shows, then the fourth makes room; Close all empties the stack.
  await press('Close all');
  await press('Four in a row');
  await expect(region.getByRole('listitem').first()).toHaveText('Order 1 packed');
  await expect(region.getByRole('listitem')).toHaveText([
    'Order 2 packed',
    'Order 3 packed',
    'Order 4 packed',
  ]);
  await press('Close all');
  await expect(region.getByRole('listitem')).toHaveCount(0);
});

test('dialogs grow to their size, and a Field joins a control of its own; axe', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const [label, width] of [
    ['Small dialog', 384],
    ['Edit details', 512],
    ['Large dialog', 720],
  ] as const) {
    await page.getByRole('button', { name: label, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.evaluate((element) =>
      Math.round(element.parentElement?.getBoundingClientRect().width ?? 0),
    );
    expect(box).toBe(width);
    expect(await axeNow(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }

  const slider = page.getByRole('slider', { name: 'Shade strength' });
  await expect(slider).toHaveAccessibleDescription(/1 is the lightest, 5 the deepest\./);
  await slider.fill('5');
  await expect(slider).toHaveAttribute('aria-invalid', 'true');
  await expect(slider).toHaveAccessibleDescription(/The deepest shade is sold out\./);
  expect(await axeNow(page)).toEqual([]);
  await slider.fill('2');
  await expect(slider).not.toHaveAttribute('aria-invalid');
});

test('the theme button follows the system until a pick, which then stays (DS-3.1)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.goto('/');
  const html = page.locator('html');
  const scheme = () => html.evaluate((node) => getComputedStyle(node).colorScheme);
  await expect(
    page.getByRole('button', { name: 'Dark theme. Change to light theme' }),
  ).toBeVisible();
  expect(await scheme()).toBe('dark');
  await expect(html).not.toHaveAttribute('data-theme');

  await page.emulateMedia({ colorScheme: 'light' });
  const toDark = page.getByRole('button', { name: 'Light theme. Change to dark theme' });
  await expect(toDark).toBeVisible();
  expect(await scheme()).toBe('light');

  await toDark.click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  expect(await scheme()).toBe('dark');
  await expect(
    page.getByRole('button', { name: 'Dark theme. Change to light theme' }),
  ).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
});

test('a menu or a list with nothing chosen lights no option as it opens or closes', async ({
  page,
}) => {
  await page.goto('/');
  // A person holds the button for a moment: the browser then moves the focus between the press
  // and the release, which a click made at once never shows.
  const press = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
  };
  for (const [trigger, item] of [
    [page.getByRole('button', { name: 'Account', exact: true }), 'menuitem'],
    [page.getByRole('button', { name: /Concerns/ }).first(), 'option'],
  ] as const) {
    await trigger.scrollIntoViewIfNeeded();
    const box = await trigger.boundingBox();
    if (box === null) throw new Error('no trigger');
    for (const close of ['outside', 'trigger'] as const) {
      await page.mouse.move(5, 5);
      // Watch every frame, from the press that opens to the end of the way out.
      const lit = page.evaluate(
        (role) =>
          new Promise<string[]>((resolve) => {
            const seen = new Set<string>();
            let opened = false;
            const started = performance.now();
            const tick = () => {
              const items = [...document.querySelectorAll(`[role="${role}"]`)];
              opened ||= items.length > 0;
              for (const node of items) {
                if (node.hasAttribute('data-focused')) seen.add(node.textContent);
              }
              if ((opened && items.length === 0) || performance.now() - started > 5000) {
                resolve([...seen]);
              } else {
                requestAnimationFrame(tick);
              }
            };
            requestAnimationFrame(tick);
          }),
        item,
      );
      await press(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole(item).first()).toBeVisible();
      await page.waitForTimeout(400);
      if (close === 'outside') await press(20, 20);
      else await press(box.x + box.width / 2, box.y + box.height / 2);
      expect(await lit).toEqual([]);
      await expect(trigger).toBeFocused();
    }
  }
});

test('on a touch screen the list of a ComboBox is seen as it opens', async ({ browser }) => {
  // As on a laptop with a touch screen: no keyboard comes up on the screen.
  const page = await browser.newPage({ hasTouch: true });
  await page.goto('/');
  await page.getByRole('button', { name: /State$/ }).tap();
  const option = page.getByRole('option', { name: 'Andhra Pradesh' });
  // react-aria first waits 600 ms for the screen's keyboard, which does not come here.
  await page.waitForTimeout(1_000);
  expect(await isSeen(option)).toBe(true);
  await page.close();
});

/** Closes the box around `list` and says whether it faded as it left. */
async function fadesBy(list: Locator, close: () => Promise<void>): Promise<boolean> {
  const watch = await list.evaluateHandle(async (node) => {
    const box = node.closest('[data-placement]');
    const running = () =>
      (box?.getAnimations({ subtree: true }) ?? []).filter(
        ({ effect }) => effect instanceof KeyframeEffect && effect.target?.contains(node),
      );
    await Promise.all(running().map((wayIn) => wayIn.finished));
    return {
      fades: new Promise<boolean>((resolve) => {
        const look = () => {
          if (box?.hasAttribute('data-exiting') === true && running().length > 0) resolve(true);
          else if (!node.isConnected) resolve(false);
          else requestAnimationFrame(look);
        };
        look();
      }),
    };
  });
  await close();
  return watch.evaluate(({ fades }) => fades);
}

test('a list fades when the mouse or a finger closes it, and goes at once by a key (DS-4.11)', async ({
  browser,
}) => {
  const page = await browser.newPage({ hasTouch: true });
  await page.goto('/');
  const list = page.getByRole('listbox');
  const skin = page.getByRole('button', { name: /Skin type/ });
  const state = page.getByRole('button', { name: /State$/ });
  const closings: Record<string, [opener: Locator, close: () => Promise<void>, fades: boolean]> = {
    'a key': [skin, () => page.keyboard.press('Escape'), false],
    'a choice by a key': [skin, () => page.keyboard.press('Enter'), false],
    'a key in a ComboBox': [state, () => page.keyboard.press('Escape'), false],
    'the mouse, after a key': [
      skin,
      async () => {
        await page.keyboard.press('ArrowDown');
        await page.mouse.click(5, 5);
      },
      true,
    ],
    'the wheel, after typing': [
      state,
      async () => {
        await page.keyboard.type('a');
        await page.mouse.move(5, 5);
        await page.mouse.wheel(0, 200);
      },
      true,
    ],
    'a choice by the mouse': [skin, () => page.getByRole('option').first().click(), true],
    'a finger': [skin, () => page.touchscreen.tap(5, 5), true],
  };
  for (const [name, [opener, close, isFading]] of Object.entries(closings)) {
    await opener.click();
    await expect.poll(() => isSeen(page.getByRole('option').first())).toBe(true);
    expect(await fadesBy(list, close), name).toBe(isFading);
    await expect(list).toHaveCount(0);
  }
  await page.close();
});

test('a key pressed right after a choice goes to the next field, on the page and in a dialog', async ({
  page,
}) => {
  await page.goto('/');
  // As a quick typist does: no wait for the list to go.
  const chooseAndTab = async (select: Locator, next: Locator) => {
    await select.press('Enter');
    await expect(page.getByRole('option', { selected: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await expect(page.getByRole('listbox')).toHaveCount(0);
  };
  await chooseAndTab(
    page.getByRole('button', { name: /Skin type/ }),
    page.getByRole('button', { name: 'Clear the choice' }),
  );
  await page.getByRole('button', { name: 'Large dialog' }).click();
  await chooseAndTab(page.getByRole('button', { name: /Made for/ }), page.getByLabel('Price (₹)'));
});

test('in a contrast theme the chosen radio and the days of a range are marked', async ({
  page,
}) => {
  // The theme takes every fill of ours away and draws its own colours.
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto('/');
  const fills = (marks: Locator) =>
    marks.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor));
  const colour = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
    const highlight = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return highlight;
  });

  const radio = page.getByRole('radio', { checked: true });
  const dots = page.locator('label').filter({ has: radio }).locator('[aria-hidden] > span');
  expect(await dots.count()).toBeGreaterThan(0);
  for (const fill of await fills(dots)) expect(fill).toBe(colour);

  await page.getByRole('button', { name: 'Calendar' }).nth(3).click();
  const days = page.getByRole('gridcell', { selected: true }).getByRole('button');
  await expect(days).toHaveCount(7);
  for (const fill of await fills(days)) expect(fill).toBe(colour);
});

test('the calendar fits a touch screen of 320 px (DS-5.1)', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Calendar' }).first().tap();
  const box = await page.getByRole('grid').boundingBox();
  if (box === null) throw new Error('no calendar');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await page.close();
});

test('a file is chosen and removed with the keyboard, and the focus stays in its field', async ({
  page,
}) => {
  await page.goto('/');
  const field = page.getByRole('group', { name: 'PAN card' });
  const choose = field.getByRole('button', { name: 'Choose a file: PAN card' });
  // Asked for before the focus: right before the key, the browser may not hold its picker back yet.
  const picker = page.waitForEvent('filechooser');
  await choose.focus();
  await page.keyboard.press('Enter');
  await (
    await picker
  ).setFiles({ name: 'card.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(field.getByText('card.pdf', { exact: true })).toBeVisible();
  await expect(field.getByRole('status')).toHaveText('card.pdf: Added');
  const remove = field.getByRole('button', { name: 'Remove card.pdf' });
  await remove.focus();
  await page.keyboard.press('Enter');
  // The row goes only after its way out, with the button that had the focus.
  await expect(remove).toHaveCount(0);
  await expect(choose).toBeFocused();
});
