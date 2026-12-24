import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: the shell in a real browser, on the playground's mock
// of a staff app and the Customer app's layout (the wake call is a Vite mock of Render's `/wake`).

for (const path of ['/', '/credits', '/locked', '/store']) {
  test(`AC-FRONTEND-KIT-1: ${path} passes axe, reflow, focus and reduced motion`, async ({
    page,
  }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test('AC-CUSTOMER-1: a slow server shows the wake screen first, then the app', async ({ page }) => {
  await page.goto('/?slow');
  await expect(
    page.getByRole('heading', { name: 'Starting up. This can take up to a minute.' }),
  ).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Starting up' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Shell playground' })).toBeVisible({
    timeout: 15_000,
  });
});

test('a new page gets its title and focus on its h1 (DS-8.7)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page).toHaveTitle('Home · Master');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Staff' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeFocused();
  await expect(page).toHaveTitle('Staff · Master');
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Staff' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('the sidebar folds and stays folded after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Fold the sidebar' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open the sidebar' })).toBeVisible();
  await page.getByRole('button', { name: 'Open the sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Fold the sidebar' })).toBeVisible();
});

test('below lg the nav opens in a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const sheet = page.getByRole('dialog', { name: 'Beautinique Master' });
  await sheet.getByRole('link', { name: 'Staff' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Staff' })).toBeVisible();
  await expect(sheet).toHaveCount(0);
});

test('the permissions change the nav and the guard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Audit trail' })).toHaveCount(0);
  await page.getByText('Read the audit trail (audit.entry.read)').click();
  await nav.getByRole('link', { name: 'Audit trail' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Audit trail' })).toBeVisible();

  await page.goto('/locked');
  await expect(
    page.getByRole('heading', { level: 1, name: "You can't open this page" }),
  ).toBeVisible();
  await expect(page.getByText('identity.role.manage')).toBeVisible();
});

test('AC-FRONTEND-KIT-8: a failed call shows the error map, waits, and tries again', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'A page whose call fails once' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Busy right now, trying again' }),
  ).toBeVisible();
  await expect(page.getByText('req_01JPLAYGROUND503')).toBeVisible();
  await expect(page.getByRole('button', { name: /Try again in 0:0\d/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Try again', exact: true }).click({ timeout: 10_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
});

test('AC-CUSTOMER-1: the update banner, the paused banner and the server falling asleep', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Show the update banner' }).click();
  await expect(page.getByText('A new version is available.')).toBeVisible();
  await page.getByRole('button', { name: 'Pause invites' }).click();
  await expect(
    page.getByText('Invites are paused right now. Nothing you started is lost.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Put the server to sleep' }).click();
  await expect(
    page.getByRole('heading', { name: 'Starting up. This can take up to a minute.' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Shell playground' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole('button', { name: 'Resume invites' })).toBeVisible();
});

test('a sleeping server covers an open dialog too, which is there again after it (D-349)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 420 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Write a note' }).click();
  const note = page.getByRole('dialog', { name: 'Write a note' });
  await note.getByLabel('Note').fill('half typed');
  const save = note.getByRole('button', { name: 'Save' });
  await save.press('Enter');
  const over = page.locator('dialog');
  await expect(over).toBeVisible();
  await expect(over.getByText('Starting up. This can take up to a minute.')).toBeVisible();
  // On top of the dialog, and nothing under it can be reached: no press, no Tab, no Escape.
  const inTheMiddle = () =>
    page.evaluate(
      () => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('dialog') !== null,
    );
  expect(await inTheMiddle()).toBe(true);
  for (const key of ['Escape', 'Escape', 'Escape', 'Tab', 'Tab']) await page.keyboard.press(key);
  expect(await inTheMiddle()).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]'))).toBeNull();
  // A short screen: it scrolls, and nothing is wider than the screen.
  expect(await over.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await expect(over).toHaveCount(0, { timeout: 15_000 });
  await expect(note.getByLabel('Note')).toHaveValue('half typed');
  await expect(save).toBeFocused();
});

test('without a network the app stays readable, and no wake screen comes (DS-6.8)', async ({
  page,
  context,
}) => {
  const wakeScreen = page.getByText('Starting up. This can take up to a minute.');
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Shell playground' })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/offline/i).first()).toBeVisible();
  const failed = page.waitForEvent('requestfailed', (request) => request.url().endsWith('/wake'));
  await page.clock.fastForward('10:05');
  await failed;
  await page.keyboard.press('Shift');
  await page.clock.fastForward(3000);
  await expect(wakeScreen).toHaveCount(0);
  await context.setOffline(false);
  await page.keyboard.press('Shift');
  await page.clock.fastForward(3000);
  await expect(wakeScreen).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Shell playground' })).toBeVisible();
});

test('the idle warning counts down and "Stay signed in" keeps the session', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'End the session soon' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('2 minutes left.')).toBeAttached();
  await dialog.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(dialog).toHaveCount(0);
});

test("the Customer app's pages are tabs at the bottom of a phone, and links in a wide header (DS-5.4)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/store');
  const tabs = page.getByRole('navigation', { name: 'Tabs' });
  await expect(tabs.getByRole('link')).toHaveText(['Home', 'Orders', 'Cart', 'Account']);
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Cart' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cart' })).toBeFocused();
  await expect(tabs.getByRole('link', { name: 'Cart' })).toHaveAttribute('aria-current', 'page');
  // The mark is behind the open tab.
  const tab = await tabs.getByRole('link', { name: 'Cart' }).boundingBox();
  await expect
    .poll(async () => (await tabs.locator('[data-tab-mark]').boundingBox())?.x)
    .toBeCloseTo(tab?.x ?? 0, 0);

  await page.setViewportSize({ width: 1280, height: 800 });
  const links = page.getByRole('navigation', { name: 'Main' });
  await expect(links.getByRole('link')).toHaveText(['Orders', 'Cart', 'Account']);
  await expect(tabs).toHaveCount(0);
  await page.getByRole('link', { name: 'Beautinique, home' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Store' })).toBeFocused();
});

test('the account menu leads to Credits', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Credits' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Credits' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Fraunces' })).toBeVisible();
});
