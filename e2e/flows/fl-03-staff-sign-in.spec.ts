// FL-3, staff sign-in (docs/FLOWS.md, docs/RULES.md §4.5): after the setup (fl-03-<app>.setup.ts),
// a code at every sign-in, two tabs with one sign-in, a recovery code in place of one, the step-up
// of new codes, Master's Audit with its reason and step-up, Master's Access (the allowlist, the uploads switch and the end of
// every other session), Master's Settings (a change with its reason and a fresh code, then the
// default again), "My devices" (another device signed out, which says so there, with nothing blocked by the CSP), and the idle warning, also on a device clock that is ahead; then what Vercel adds
// to every answer (SR-002, SR-005, SR-103). Each app of the flow is a project (Master, and Admin,
// Super Admin and Support Desk with Master's account, D-527, D-550; Seller with its own, D-551); its
// build runs against the gateway; Master's own pages skip in the others. A test starts in the setup's session (D-530), and after the new
// recovery codes, which end it, in the next one; one that signs in by itself clears it.
import { devices, expect, test, type TestInfo } from '@playwright/test';

import { checkPages, clientErrorsOf, expectNoFraming } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { haveLongNamedSeller } from '../harness/seed-seller.ts';
import { GATEWAY_ORIGIN, STORAGE_URL } from '../harness/setup.ts';
import {
  accountOf,
  APP_NAMES,
  authenticatorOf,
  emailLabelOf,
  firstPageOf,
  openWithStepUp,
  sessionFileOf,
  signIn,
} from '../harness/staff.ts';

// In order: the new recovery codes are the ones the next test signs in with.
test.describe.configure({ mode: 'serial' });

// Each test signs in again, all within ten minutes, more often than a person ever does: each starts
// from no rate-limit counts, as the run does, so the sign-in class's limit is never what fails.
test.beforeEach(async () => {
  await clearRateLimits();
});

let recoveryCodes: string[] = [];

/** The authenticator of the project's account, one for the whole run. */
const codes = (info: TestInfo) => authenticatorOf(info.project.name);

/** How long a session lives without an act (D-181): 30 minutes for the staff, 7 days for a seller. */
const idleMsOf = (info: TestInfo) =>
  info.project.name === 'seller' ? 7 * 24 * 60 * 60_000 : 30 * 60_000;

/** So long without an act that 1:30 is left: the idle warning is open for the last 2 minutes. */
const idleForMsOf = (info: TestInfo) => idleMsOf(info) - 90_000;

/** A device clock this far ahead of the server is past the idle end of a new session (D-507). */
const deviceAheadMsOf = (info: TestInfo) => idleMsOf(info) + 10 * 60_000;

test('one sign-in opens both tabs, new recovery codes ask for a fresh code (step-up), then sign-out of both', async ({
  page,
}, info) => {
  await page.context().clearCookies();
  // A second tab that waits at sign-in goes on with the first one's session, to its own page.
  const second = await page.context().newPage();
  await second.goto('/account/security');
  await expect(second.getByText('Step 1 of 2: your password')).toBeVisible();
  await signIn(page, info.project.name, codes(info));
  await expect(second.getByRole('region', { name: 'My devices' })).toBeVisible();
  await expect(second).toHaveURL(/\/account\/security$/);
  await page.goto('/account/security');
  await page.getByLabel('Code from your authenticator app').fill(await codes(info).next());
  await page.getByRole('button', { name: 'Make new recovery codes' }).click();
  const list = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(list).toHaveCount(10);
  recoveryCodes = (await list.allTextContents()).map((text) => text.trim());
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  // The page is there before the server has answered; the form is there after it.
  await expect(page.getByText('Step 1 of 2: your password')).toBeVisible();
  await expect(second).toHaveURL(/\/sign-in\?returnTo=%2Faccount%2Fsecurity$/);
  await expect(second.getByText('Step 1 of 2: your password')).toBeVisible();
  await second.close();
});

test('Fail: a wrong password and a wrong code say so; a recovery code signs in in its place', async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  await page.context().clearCookies();
  await page.goto('/sign-in');
  await expect(
    page.getByRole('heading', { level: 1, name: `Sign in to ${appName}` }),
  ).toBeVisible();
  await page
    .getByLabel(emailLabelOf(info.project.name), { exact: true })
    .fill(accountOf(info.project.name).email);
  await page.getByLabel('Password', { exact: true }).fill('not the password at all');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('The email or the password is not right.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(accountOf(info.project.name).password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(codes(info).wrong());
  await expect(page.getByText('The code is not right.')).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByRole('textbox', { name: 'Recovery code' }).fill(recoveryCodes[0] ?? '');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: firstPageOf(info.project.name) }),
  ).toBeVisible();
  // The new codes ended the setup's session with the account's others (SR-022): the tests after this
  // one start in this session.
  await page.context().storageState({ path: sessionFileOf(info.project.name) });
});

test("Master's Audit (D-517): a reason and a fresh code, then the entries, the security events and the request logs", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master reads the audit and the logs.');
  // A request's line is written within a minute (D-479): the logs are read again until it is there.
  test.setTimeout(240_000);
  // Its own session: its big act always asks a code in StepUpDialog.
  await page.context().clearCookies();
  await signIn(page, info.project.name, codes(info));
  await page.getByRole('link', { name: 'Audit' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible();
  await expect(page.getByText(/Nothing is read before/)).toBeVisible();

  await page.getByRole('textbox', { name: /Reason/ }).fill('Checking the sign-ins of this E2E run');
  await page.getByRole('button', { name: 'Show' }).click();
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  await dialog.getByLabel('Code from your authenticator app').fill(await codes(info).next());
  // The read writes its own entry before it reads (D-487): the first page has it.
  const entries = page.getByRole('grid', { name: 'Audit entries' });
  await expect(
    entries.getByRole('rowheader', { name: 'audit.entries.read' }).first(),
  ).toBeVisible();
  expect(new URL(page.url()).search).not.toContain('reason');

  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('link', { name: 'Security events' })
    .click();
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(
    page
      .getByRole('grid', { name: 'Security events' })
      .or(page.getByText('No security events in this window.')),
  ).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Lists' })
    .getByRole('link', { name: 'Request logs' })
    .click();
  const logs = page.getByRole('grid', { name: 'Request logs' });
  const read = logs.getByRole('rowheader', { name: 'GET /api/v1/audit/entries' }).first();
  await expect(async () => {
    await page.getByRole('button', { name: 'Show' }).click();
    await expect(read).toBeVisible({ timeout: 5_000 });
  }).toPass({ intervals: [15_000], timeout: 150_000 });
  await read.click();
  const sheet = page.getByRole('dialog', { name: 'GET /api/v1/audit/entries' });
  await expect(sheet.getByText('200', { exact: true })).toBeVisible();
});

test("Master's Access (D-521): the allowlist with a fresh code, the uploads switch, and every other session ended", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Access page.');
  await openWithStepUp(page, codes(info));
  await page.getByRole('link', { name: 'Access' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Access' })).toBeVisible();

  await page.getByRole('button', { name: 'Show the allowlist' }).click();
  const list = page.getByRole('grid', { name: 'Allowlist' });
  // The setup put the owner's base email as its only entry: it cannot be removed (D-521 rule 4).
  await expect(list.getByText('Lets you in')).toBeVisible();
  await expect(
    list.getByRole('button', {
      name: `${accountOf(info.project.name).email} lets you in: it cannot be removed`,
    }),
  ).toBeDisabled();

  const form = page.getByRole('form', { name: 'Add an email to the allowlist' });
  await form.getByRole('textbox', { name: /Email/ }).fill('tester@example.org');
  await form.getByRole('textbox', { name: /Note/ }).fill('E2E');
  await form.getByRole('button', { name: 'Add email' }).click();
  const added = list.getByRole('rowheader', { name: /tester@example\.org/ });
  await expect(added).toBeVisible();
  await list.getByRole('button', { name: 'Remove tester@example.org' }).click();
  const remove = page.getByRole('alertdialog', { name: 'Remove tester@example.org?' });
  await remove.getByRole('button', { name: 'Remove' }).click();
  await expect(added).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Access' })
    .getByRole('link', { name: 'Kill switches' })
    .click();
  const uploads = page.getByRole('region', { name: 'Uploads' });
  await expect(uploads.getByText('Running', { exact: true })).toBeVisible();
  await uploads.getByRole('button', { name: 'Pause uploads' }).click();
  await page
    .getByRole('alertdialog', { name: 'Pause uploads?' })
    .getByRole('button', { name: 'Pause uploads' })
    .click();
  await expect(uploads.getByText('Paused', { exact: true })).toBeVisible();
  await expect(uploads.getByText(/by You$/)).toBeVisible();
  await uploads.getByRole('button', { name: 'Resume uploads' }).click();
  await page
    .getByRole('alertdialog', { name: 'Resume uploads?' })
    .getByRole('button', { name: 'Resume uploads' })
    .click();
  await expect(uploads.getByText('Running', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'End all sessions' }).click();
  await page
    .getByRole('alertdialog', { name: 'End every other session?' })
    .getByRole('button', { name: 'End all sessions' })
    .click();
  await expect(page.getByText(/sessions? ended/).first()).toBeVisible();
  // This session stays: the page reads again with it.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Access' })).toBeVisible();
});

test("Master's Settings (D-522): a change with its reason and a fresh code, then the default again", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Settings page.');
  await openWithStepUp(page, codes(info));
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Settings' });
  const names = ['Identity', 'Notify', 'Media', 'Catalog', 'Gateway'];
  await expect(tabs.getByRole('link')).toHaveText(names);
  await expect(page.getByRole('region', { name: 'Sign-in lock' })).toBeVisible();

  await tabs.getByRole('link', { name: 'Media' }).click();
  const title = 'Unknown files one match deletes';
  // Media's database is kept from one run to the next (only identity's starts empty): the row may
  // show an earlier run's change, by an account of that run.
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: `Change ${title}` }).click();
  const dialog = page.getByRole('dialog', { name: title });
  await dialog.getByRole('textbox', { name: /New value/ }).fill('60');
  await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: a bigger match for the test.');
  await dialog.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.getByText('Default 50')).toBeVisible();
  await expect(row.getByText(/by You$/)).toBeVisible();

  // The default comes back with only a reason.
  await row.getByRole('button', { name: `Change ${title}` }).click();
  await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: back to the default.');
  await dialog.getByRole('button', { name: 'Use the default' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row.getByText('Default 50')).toHaveCount(0);

  await tabs.getByRole('link', { name: 'Gateway' }).click();
  const limits = page.getByRole('region', { name: 'Request limits' });
  await expect(limits.getByText('Changes with a release').first()).toBeVisible();
  await expect(limits.getByRole('button')).toHaveCount(0);
  // The background ping of an open app, which /wake gives the apps (D-523).
  const wake = page.getByRole('region', { name: 'Wake' });
  await expect(wake.getByText('Background ping of an open app')).toBeVisible();
  await expect(wake.getByText('Every 10 minutes')).toBeVisible();
});

test('My devices (AC-IDENTITY-14, D-535): another device is signed out from here, and says so there', async ({
  page,
  browser,
  baseURL,
}, info) => {
  const app = info.project.name;
  const words =
    'You were signed out from another device. If that was not you, reset your password.';
  const clientErrors = clientErrorsOf(page);
  // A phone of the same person: a browser of its own, with no cookie of this one.
  const phone = await browser.newContext({
    ...devices['Pixel 7'],
    ...(baseURL === undefined ? {} : { baseURL }),
    storageState: { cookies: [], origins: [] },
  });
  const there = await phone.newPage();
  await signIn(there, app, codes(info));

  await page.goto('/account/security');
  const card = page.getByRole('region', { name: 'My devices' });
  const rows = card.getByRole('listitem');
  await expect(rows.first()).toContainText('This device');
  await expect(rows.first()).toContainText('Ends at the latest');
  await expect(card.getByText(accountOf(app).email)).toBeVisible();
  const signOutPhone = card.getByRole('button', {
    name: `Sign out of ${APP_NAMES[app] ?? app} on Chrome on Android`,
  });
  await signOutPhone.click();
  await expect(signOutPhone).toHaveCount(0);
  await expect(page.getByText(`Signed out of ${APP_NAMES[app] ?? app}`).first()).toBeVisible();

  // The phone's next act: sign-in, with why, and the page to come back to.
  await there.goto('/account/security');
  await expect(there.getByText(words)).toBeVisible();
  await expect(there).toHaveURL(/\/sign-in\?returnTo=%2Faccount%2Fsecurity$/);

  // Signed in again there, and now with every other session at once.
  await signIn(there, app, codes(info));
  await page.reload();
  await expect(signOutPhone).toBeVisible();
  await card.getByRole('button', { name: 'Sign out of all other devices' }).click();
  await page
    .getByRole('alertdialog', { name: 'Sign out of all other devices?' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(card.getByText('No other device is signed in.')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await there.reload();
  await expect(there.getByText(words)).toBeVisible();
  await phone.close();
  // This session goes on.
  await page.reload();
  await expect(rows).toHaveCount(1);
  // The rows left the list under the live CSP, which blocked nothing.
  expect(clientErrors).toEqual([]);
});

test('the idle warning comes 2 minutes before the end, and "Stay signed in" keeps the session', async ({
  page,
}, info) => {
  // As if all but 1:30 went by without an act: the session route's answers say the end is 1:30 away, until
  // "Stay signed in", whose own call gets the server's answer. (A faked browser clock would move
  // `performance` but not the animations' timeline, so the dialog's way out would never end.)
  let idle = true;
  await page.route('**/api/v1/identity/me', async (route) => {
    if (!idle) return route.fallback();
    const response = await route.fetch();
    const session = (await response.json()) as { idleExpiresAt: string };
    const end = new Date(Date.parse(session.idleExpiresAt) - idleForMsOf(info)).toISOString();
    return route.fulfill({ response, json: { ...session, idleExpiresAt: end } });
  });
  await page.goto('/');
  const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' });
  await expect(dialog).toBeVisible();
  idle = false;
  await dialog.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('heading', { level: 1, name: firstPageOf(info.project.name) }),
  ).toBeVisible();
});

test("a device clock past the idle end: the session runs on the server's time (D-507)", async ({
  page,
}, info) => {
  await page.context().clearCookies();
  // Only the page's `Date` is ahead, past the idle end: its timers, `performance`
  // and the animations run as they are.
  await page.addInitScript((aheadMs) => {
    const RealDate = Date;
    const now = () => RealDate.now() + aheadMs;
    globalThis.Date = new Proxy(RealDate, {
      construct: (target, args: unknown[], newTarget: typeof Date) =>
        Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget) as Date,
      apply: () => new RealDate(now()).toString(),
      get: (target, key, receiver) =>
        key === 'now' ? now : (Reflect.get(target, key, receiver) as unknown),
    });
  }, deviceAheadMsOf(info));
  await signIn(page, info.project.name, codes(info));
  expect(await page.evaluate(() => Date.now())).toBeGreaterThan(
    Date.now() + deviceAheadMsOf(info) - 60_000,
  );
  // On the device's own clock the session had ended: the shell signed out at once. On the server's,
  // Home stays, once the sign-in's calls are done and after a fresh load too.
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: firstPageOf(info.project.name) }),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(
    page.getByRole('heading', { level: 1, name: firstPageOf(info.project.name) }),
  ).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/');
});

test("Vercel's headers on every answer, security.txt, no frame, and no /api without the app", async ({
  page,
  request,
}, info) => {
  const answer = await request.get('/account/security');
  expect(answer.status()).toBe(200);
  const headers = answer.headers();
  expect(headers['content-security-policy']).toContain(
    // Seller's pages upload documents too, to that one bucket (SR-005).
    `connect-src 'self' ${GATEWAY_ORIGIN}/wake${info.project.name === 'seller' ? ` ${STORAGE_URL}` : ''};`,
  );
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['permissions-policy']).toContain('camera=()');

  const file = await request.get('/.well-known/security.txt');
  expect(file.status()).toBe(200);
  const text = await file.text();
  expect(text).toContain('Contact: https://github.com/');
  const expires = new Date(/^Expires: (.+)$/m.exec(text)?.[1] ?? '');
  expect(expires.getTime()).toBeGreaterThan(Date.now());
  expect((await request.get('/assets/missing.js')).status()).toBe(404);

  // Straight to the gateway, the browser's way round the app, is refused (SR-002).
  expect((await request.get(`${GATEWAY_ORIGIN}/api/v1/identity/session`)).status()).toBe(403);
  // Through the app the gateway itself answers: it has no such route, and says so in its own words.
  const proxied = await request.get('/api/v1/identity/session');
  expect(proxied.status()).toBe(404);
  expect(await proxied.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });

  await expectNoFraming(page, `${info.project.use.baseURL ?? ''}/sign-in`);
});

test("/wake tells the app the ping's interval, in a header the app's own origin may read (D-523)", async ({
  page,
}) => {
  await page.context().clearCookies();
  await page.goto('/sign-in');
  // From the app's page, as the wake gate calls it: the CSP lets only this URL through (SR-089).
  const seen = await page.evaluate(async (url) => {
    const answer = await fetch(url, { credentials: 'omit' });
    return [answer.status, answer.headers.get('X-Beautinique-Ping')];
  }, `${GATEWAY_ORIGIN}/wake`);
  expect(seen).toEqual([204, '10']);
});

for (const [path, heading] of [
  ['/sign-in', 'Sign in to'],
  ['/setup', 'Set up your account'],
  ['/reset-password', 'Reset your password'],
] as const) {
  test(`${path} passes axe in 4 themes, reflow, focus and reduced motion`, async ({
    page,
  }, info) => {
    await page.context().clearCookies();
    const app = info.project.name;
    const shown = path === '/sign-in' ? `${heading} ${APP_NAMES[app] ?? app}` : heading;
    expect(await checkPages(page, { [path]: shown })).toEqual([]);
  });
}

/** The pages each app has in session, past sign-in, each with its heading. */
const SIGNED_IN_PAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  master: {
    '/': 'Ops',
    '/help': 'Help',
    '/audit': 'Audit',
    '/access': 'Access',
    '/staff': 'Staff',
    '/staff?view=invites': 'Staff',
    '/staff?view=roles': 'Staff',
    '/staff?view=sellers': 'Staff',
    '/sellers': 'Sellers',
    '/sellers?view=states': 'Sellers',
    '/settings': 'Settings',
    '/account/security': 'Security',
  },
  admin: { '/': 'Choose a sub-district', '/help': 'Help', '/account/security': 'Security' },
  'super-admin': { '/': 'Choose a district', '/help': 'Help', '/account/security': 'Security' },
  'support-desk': { '/': 'Welcome', '/help': 'Help', '/account/security': 'Security' },
  seller: {
    '/': 'Welcome',
    '/inbox': 'Inbox',
    '/help': 'Help',
    '/account/security': 'Security',
  },
};

test("signed in, the first page, Help and the app's own pages pass axe, reflow, focus and reduced motion", async ({
  page,
}, info) => {
  const pages = SIGNED_IN_PAGES[info.project.name];
  expect(pages, info.project.name).toBeDefined();
  if (info.project.name === 'master') await haveLongNamedSeller();
  expect(await checkPages(page, pages ?? {})).toEqual([]);
});
