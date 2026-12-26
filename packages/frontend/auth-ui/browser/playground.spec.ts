import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { devices, expect, test, type Page } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12, D-504: the staff sign-in and session in a real browser,
// on the playground's app and its fake identity (`playground/fake-identity.ts`), through the real
// API client: cookies, the 401 and its refresh, the step-up's 403 and the tabs' channel.

const PASSWORD = 'amber kettle orchard sky';

test.beforeEach(async ({ page }) => {
  await page.request.post('/__demo/reset');
});

/** A session in the browser's cookies, opened the way the sign-in page opens it. */
async function signInByApi(page: Page, email = 'asha@example.com') {
  const ticket = await page.request.post('/api/v1/identity/sign-in', {
    data: { email, password: PASSWORD, app: 'master' },
  });
  const { challengeId } = (await ticket.json()) as { challengeId: string };
  const opened = await page.request.post('/api/v1/identity/sign-in/authenticator', {
    data: { challengeId, app: 'master', code: '123456' },
  });
  expect(opened.ok()).toBe(true);
}

async function signIn(page: Page, email = 'asha@example.com') {
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill('123456');
}

const wideness = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

for (const path of ['/sign-in', '/reset-password', '/setup']) {
  test(`AC-FRONTEND-KIT-1: ${path} passes axe, reflow, focus and reduced motion`, async ({
    page,
  }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

for (const path of ['/', '/account/security']) {
  test(`AC-FRONTEND-KIT-1: signed in, ${path} passes axe, reflow, focus and reduced motion`, async ({
    page,
  }) => {
    await signInByApi(page);
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test('D-477: no session at the start goes to sign-in with the page, and back after it', async ({
  page,
}) => {
  await page.goto('/account/security');
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Faccount%2Fsecurity$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to Master' })).toBeVisible();
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
  await expect(page).toHaveURL(/\/account\/security$/);
  await expect(page).toHaveTitle('Security · Master');
});

test('a wrong password, then a wrong code, then the right ones', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill('asha@example.com');
  await page.getByLabel('Password', { exact: true }).fill('not the password at all');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('The email or the password is not right.')).toBeVisible();
  await expect(page.getByText(/^req_pg_\d+$/)).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Code from your authenticator app')).toBeFocused();
  await page.getByLabel('Code from your authenticator app').fill('000000');
  await expect(page.getByText('The code is not right.')).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByRole('textbox', { name: 'Recovery code' }).fill('abcde-23456');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  // The account had 4 codes; this one leaves 3.
  const toasts = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
  await expect(toasts).toHaveCount(1);
  await expect(toasts).toContainText('Only 3 recovery codes left. Make new ones.');
});

for (const pointer of ['mouse', 'finger'] as const) {
  test(`one press on "Continue" is enough when it leaves a wrong field, with a ${pointer}`, async ({
    browser,
    baseURL,
  }) => {
    // On a phone the email's error line pushes the button down: drawn while the press is under
    // way, it would take the click.
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: pointer === 'finger',
      ...(baseURL === undefined ? {} : { baseURL }),
    });
    const page = await context.newPage();
    await page.goto('/sign-in');
    const email = page.getByLabel('Work email');
    await email.pressSequentially('asha');
    const button = page.getByRole('button', { name: 'Continue' });
    if (pointer === 'finger') await button.tap();
    else await button.click({ delay: 120 });
    // Both fields are marked, so the form was submitted, and the focus is on the first of them.
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toBeFocused();
    await context.close();
  });
}

test('the step-up asks, then the action goes; Escape cancels it', async ({ page }) => {
  await signInByApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: "Reset Ravi's authenticator" }).click();
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  await expect(dialog).toContainText('Reset the authenticator of ravi@example.com');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/authenticator is reset/)).toHaveCount(0);
  await page.getByRole('button', { name: "Reset Ravi's authenticator" }).click();
  await dialog.getByLabel('Code from your authenticator app').fill('123456');
  await expect(page.getByText("Ravi's authenticator is reset.", { exact: false })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('on a phone the step-up is seen once it is in, and sits above the keyboard', async ({
  browser,
  baseURL,
}) => {
  // A touch screen: react-aria keeps the dialog hidden until the keyboard for the code field is
  // up (here it never comes, so up to 600 ms), and motion's way in must not end before that, or
  // the dialog stays at its first opacity: there, but not seen, and taking every tap.
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    ...(baseURL === undefined ? {} : { baseURL }),
  });
  const page = await context.newPage();
  await signInByApi(page);
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  const opacities = () =>
    dialog.evaluate((node) => {
      const overlay = node.closest('.z-modal');
      return [overlay, node.parentElement].map((part) =>
        part ? getComputedStyle(part).opacity : null,
      );
    });
  for (let round = 0; round < 2; round += 1) {
    await page.getByRole('button', { name: "Reset Ravi's authenticator" }).tap();
    await expect(dialog).toBeAttached();
    await page.waitForTimeout(1_000);
    await expect.poll(opacities).toEqual(['1', '1']);
    if (round === 1) {
      // The keyboard comes up: the part of the screen that shows is 400 px tall now, as a phone
      // tells it (visualViewport), and Confirm stays in it.
      await page.evaluate(() => {
        const view = window.visualViewport;
        if (view === null) return;
        Object.defineProperty(view, 'height', { configurable: true, get: () => 400 });
        view.dispatchEvent(new Event('resize'));
      });
      const confirm = dialog.getByRole('button', { name: 'Confirm' });
      await expect
        .poll(async () => {
          const box = await confirm.boundingBox();
          return box !== null && box.y + box.height <= 400;
        })
        .toBe(true);
    }
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await expect(dialog).toHaveCount(0);
  }
  await context.close();
});

test('an expired access token is refreshed without a word; an ended session goes to sign-in', async ({
  page,
}) => {
  await signInByApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  const refreshed = page.waitForResponse('**/api/v1/identity/session/refresh');
  await page.getByRole('button', { name: 'Expire the access token' }).click();
  expect((await refreshed).status()).toBe(204);
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  await page.getByRole('button', { name: 'End the session on the server' }).click();
  await expect(page.getByText('Your session ended. Sign in again to go on.')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a sign-out in one tab signs the other tab out too (D-504 rule 6)', async ({ page }) => {
  await signInByApi(page);
  await page.goto('/allowlist');
  const other = await page.context().newPage();
  await other.goto('/');
  await expect(other.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Allowlist' })).toBeVisible();
  await other.getByRole('button', { name: 'Account' }).click();
  await other.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/\/sign-in$/);
  await expect(page.getByText('Your session ended. Sign in again to go on.')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fallowlist$/);
  await other.close();
});

test('a sign-out the server did not hear is finished before the account opens again', async ({
  page,
  browser,
  baseURL,
}) => {
  const words = 'You are not signed out yet: the server has not confirmed it.';
  const signOutRoute = '**/api/v1/identity/session/sign-out';
  await signInByApi(page);
  await page.goto('/allowlist');
  await expect(page.getByRole('heading', { level: 1, name: 'Allowlist' })).toBeVisible();
  await page.context().route(signOutRoute, (route) => route.abort());
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByText(words)).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);

  // The browser is started again: its cookies and its storage are the same, and so is the answer.
  const later = await browser.newContext({
    storageState: await page.context().storageState(),
    ...(baseURL === undefined ? {} : { baseURL }),
  });
  await later.route(signOutRoute, (route) => route.fulfill({ status: 500, body: '' }));
  const visit = await later.newPage();
  await visit.setViewportSize({ width: 320, height: 720 });
  await visit.goto('/account/security');
  await expect(visit.getByText(words)).toBeVisible();
  await expect(visit).toHaveURL(/\/sign-in$/);
  expect(await wideness(visit)).toBeLessThanOrEqual(320);
  const second = await later.newPage();
  await second.goto('/');
  await expect(second.getByText(words)).toBeVisible();

  // One of its tabs gets through: both have the form, and no cookie opens the account any more.
  await later.unroute(signOutRoute);
  await visit.getByRole('button', { name: 'Try again' }).click();
  await expect(visit.getByLabel('Work email')).toBeVisible();
  await expect(second.getByLabel('Work email')).toBeVisible();
  expect((await later.cookies()).filter((cookie) => cookie.name.startsWith('pg_'))).toEqual([]);
  await signIn(visit);
  await expect(visit.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  await visit.reload();
  await expect(visit.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
  await later.close();
});

test('My devices: one is signed out with one click, then all the others (D-535)', async ({
  page,
}) => {
  await signInByApi(page);
  await page.request.post('/__demo/more-devices');
  expect(await checkPlayground(page, '/account/security')).toEqual([]);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/account/security');
  const card = page.getByRole('region', { name: 'My devices' });
  const rows = card.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('This device');
  await expect(rows.first()).toContainText('Ends at the latest');
  expect(await wideness(page)).toBeLessThanOrEqual(320);

  // By keyboard: the focus moves to the card's title when the row it was on goes.
  const admin = card.getByRole('button', { name: 'Sign out of Admin on Chrome on Windows' });
  await admin.focus();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(2);
  await expect(card.getByRole('heading', { name: 'My devices' })).toBeFocused();
  const toasts = page.getByRole('region', { name: 'Notifications' }).getByRole('listitem');
  await expect(toasts.first()).toContainText('Signed out of Admin');

  await card.getByRole('button', { name: 'Sign out of all other devices' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Sign out of all other devices?' });
  await expect(dialog).toContainText('1 other session ends now');
  // A question that needs an answer: Escape does not close it, "Cancel" does.
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(rows).toHaveCount(2);
  await card.getByRole('button', { name: 'Sign out of all other devices' }).click();
  await dialog.getByRole('button', { name: 'Sign out' }).click();
  await expect(rows).toHaveCount(1);
  await expect(card.getByText('No other device is signed in.')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('heading', { name: 'My devices' })).toBeFocused();
  // The session that did it goes on.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
});

test('signed out from another device: sign-in says so, in every tab and later too (D-535)', async ({
  page,
}) => {
  const words =
    'You were signed out from another device. If that was not you, reset your password.';
  await signInByApi(page);
  await page.goto('/allowlist');
  await expect(page.getByRole('heading', { level: 1, name: 'Allowlist' })).toBeVisible();
  const other = await page.context().newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Sign out from another device' }).click();
  await expect(other.getByText(words)).toBeVisible();
  await expect(page.getByText(words)).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\?returnTo=%2Fallowlist$/);
  await other.close();
  // Opened again later, with the same cookies.
  await page.goto('/account/security');
  await expect(page.getByText(words)).toBeVisible();
  await signIn(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
});

test('the setup: QR and key at 320 px, the codes once, then sign-in with the new password', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/setup');
  await page.getByLabel('Invite code or setup token').fill('expired-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByText('This code no longer works. Ask for a new one.').first(),
  ).toBeVisible();
  // A spent token is refused too: whoever finished the setup is led to sign-in.
  await expect(page.getByRole('link', { name: 'Sign in with your new password' })).toBeVisible();
  expect(await wideness(page)).toBeLessThanOrEqual(320);
  const heading = page.getByRole('heading', { level: 1, name: 'Set up your account' });
  await page.getByLabel('Invite code or setup token').fill('demo-setup-token');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('img', { name: /QR code of the key for your authenticator app/ }),
  ).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(page.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeVisible();
  expect(await wideness(page)).toBeLessThanOrEqual(320);
  await page.getByLabel('New password', { exact: true }).fill('silver lantern meadow tide');
  await page.getByLabel('Code from your authenticator app').fill('123456');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  const codes = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(codes).toHaveCount(10);
  await expect(heading).toBeFocused();
  expect(await wideness(page)).toBeLessThanOrEqual(320);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  expect((await download).suggestedFilename()).toBe('beautinique-master-recovery-codes.txt');
  await expect(page.getByRole('button', { name: 'Continue to sign in' })).toBeDisabled();
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(
    page.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();
  await expect(page.getByLabel('Work email')).toHaveValue('new.staff@example.com');
  await page.getByLabel('Password', { exact: true }).fill('silver lantern meadow tide');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill('123456');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
});

test('the reset: a code by email and the authenticator, then sign-in', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill('ravi@example.com');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page.getByLabel('Work email')).toHaveValue('ravi@example.com');
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await expect(page.getByText(/If an account exists, we've sent a code to/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Resend code in \d:\d\d$/ })).toBeDisabled();
  await page.getByLabel('Code from the email').fill('246810');
  await page.getByLabel('New password', { exact: true }).fill('copper willow harbour dawn');
  await page.getByLabel('Code from your authenticator app').fill('123456');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(
    page.getByText('Your password is changed. Sign in with your new password.'),
  ).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('copper willow harbour dawn');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill('123456');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome' })).toBeVisible();
});

test('new recovery codes on the security page', async ({ page }) => {
  await signInByApi(page);
  await page.request.post('/__demo/more-devices');
  await page.goto('/');
  await page.getByRole('link', { name: 'Allowlist' }).click();
  await page.getByRole('button', { name: /^Account/ }).click();
  await page.getByRole('menuitem', { name: 'Security' }).click();
  const devices = page.getByRole('region', { name: 'My devices' });
  await expect(devices.getByRole('listitem')).toHaveCount(3);
  await page.getByLabel('Code from your authenticator app').fill('123456');
  await page.getByRole('button', { name: 'Make new recovery codes' }).click();
  await expect(
    page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
  ).toHaveCount(10);
  // Every other device is signed out with the old codes, and the card says so at once.
  await expect(devices.getByText('No other device is signed in.')).toBeVisible();
  await expect(devices.getByRole('listitem')).toHaveCount(1);
  // Not saved yet: the back button asks, pressed twice in a row too, and the codes stay.
  const question = page.getByRole('alertdialog', { name: 'Leave without saving your codes?' });
  await page.evaluate(async () => {
    history.back();
    await new Promise((resolve) => setTimeout(resolve, 80));
    history.back();
  });
  await expect(question).toBeVisible();
  await expect(page).toHaveURL(/\/account\/security$/);
  await page.keyboard.press('Escape');
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Stay and save them' }).press('Enter');
  await expect(question).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Recovery codes' })).toBeVisible();
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(
    page.getByRole('region', { name: 'Notifications' }).getByRole('listitem'),
  ).toContainText('every other device was signed out');
});
