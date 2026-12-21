// FL-3, staff sign-in (docs/FLOWS.md, docs/RULES.md §4.5): the first account from its setup code,
// the authenticator and 10 recovery codes, a code at every sign-in, a recovery code in place of
// one, the step-up of new codes, Master's Audit with its reason and step-up, Master's Access (the
// allowlist, the uploads switch and the end of every other session), Master's Settings (a change
// with its reason and a fresh code, then the default again), Master's Locations (a file in parts,
// its dry run, then its apply with a fresh code), Master's Areas (a state that is not ready says
// why, then on and off with a reason and a fresh code, and the staff list), and the idle warning,
// also on a device clock that is ahead; then what Vercel adds to every answer (SR-002, SR-005,
// SR-103). Each app of the flow is a project; its build runs against the gateway.
import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Page } from '@playwright/test';

import { clearRateLimits } from '../harness/rate-limits.ts';
import { closeAllAreas, openPuneBelowItsState } from '../harness/seed-areas.ts';
import { GATEWAY_ORIGIN } from '../harness/setup.ts';
import { APP_NAMES, authenticator, seedMaster } from '../harness/staff.ts';

const EMAIL = 'owner@example.com';
const PASSWORD = 'copper willow harbour dawn';

// One account through every test, in order: the setup makes what the others sign in with.
test.describe.configure({ mode: 'serial' });

// Each test signs in again, all within ten minutes, more often than a person ever does: each starts
// from no rate-limit counts, as the run does, so the sign-in class's limit is never what fails.
test.beforeEach(async () => {
  await clearRateLimits();
});

let secret = '';
let recoveryCodes: string[] = [];
let codes: ReturnType<typeof authenticator>;

/** 28:30 without an act: the idle warning is open 2 minutes before the 30 (D-181). */
const IDLE_FOR_MS = (28 * 60 + 30) * 1000;

/** A device clock this far ahead of the server is past the idle end of a new session (D-507). */
const DEVICE_AHEAD_MS = 40 * 60 * 1000;

/** Every CSP block the page saw: none is the only right count. */
async function watchViolations(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __violations: string[] }).__violations = seen;
    window.addEventListener('securitypolicyviolation', (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return () => page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
}

async function signIn(page: Page, appName: string, code: () => Promise<string>) {
  await page.goto('/sign-in');
  await expect(
    page.getByRole('heading', { level: 1, name: `Sign in to ${appName}` }),
  ).toBeVisible();
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await code());
  // Signed in only once Home is up: a navigation before it would cut the sign-in's request.
  await expect(page.getByRole('heading', { level: 1, name: 'Ops' })).toBeVisible();
}

test('the setup code, the authenticator and the recovery codes, then a code at sign-in', async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  const violations = await watchViolations(page);
  const token = seedMaster(EMAIL);
  await page.goto('/setup');
  await page.getByLabel('Setup token').fill(token);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByRole('img', { name: /QR code of the key for your authenticator app/ }),
  ).toBeVisible();
  const key = await page.getByLabel(/^Key: /).getAttribute('aria-label');
  secret = (key ?? '').replace('Key: ', '').replaceAll(' ', '');
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  codes = authenticator(secret);
  await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Code from your authenticator app').fill(await codes.next());
  await page.getByRole('button', { name: 'Finish setup' }).click();
  const list = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(list).toHaveCount(10);
  recoveryCodes = (await list.allTextContents()).map((text) => text.trim());
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Continue to sign in' }).click();
  await expect(
    page.getByText('Your account is ready. Sign in with your new password.'),
  ).toBeVisible();

  await signIn(page, appName, () => codes.next());
  await expect(page.getByText(EMAIL)).toBeVisible();
  await expect(page).toHaveTitle(`Ops · ${appName}`);
  for (const [path, heading] of [
    ['/help', 'Help'],
    ['/credits', 'Credits'],
    ['/no/such/page', 'Not found'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  expect(await violations()).toEqual([]);
});

test('new recovery codes ask for a fresh code (step-up), then sign-out', async ({ page }, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  await page.goto('/account/security');
  await page.getByLabel('Code from your authenticator app').fill(await codes.next());
  await page.getByRole('button', { name: 'Make new recovery codes' }).click();
  const list = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');
  await expect(list).toHaveCount(10);
  recoveryCodes = (await list.allTextContents()).map((text) => text.trim());
  await page.getByText('I saved them').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('Fail: a wrong password and a wrong code say so; a recovery code signs in in its place', async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  await page.goto('/sign-in');
  await expect(
    page.getByRole('heading', { level: 1, name: `Sign in to ${appName}` }),
  ).toBeVisible();
  await page.getByLabel('Work email').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill('not the password at all');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('The email or the password is not right.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(codes.wrong());
  await expect(page.getByText('The code is not right.')).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByRole('textbox', { name: 'Recovery code' }).fill(recoveryCodes[0] ?? '');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ops' })).toBeVisible();
});

test("Master's Audit (D-517): a reason and a fresh code, then the entries, the security events and the request logs", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master reads the audit and the logs.');
  // A request's line is written within a minute (D-479): the logs are read again until it is there.
  test.setTimeout(240_000);
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  await page.getByRole('link', { name: 'Audit' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeVisible();
  await expect(page.getByText(/Nothing is read before/)).toBeVisible();

  await page.getByRole('textbox', { name: /Reason/ }).fill('Checking the sign-ins of this E2E run');
  await page.getByRole('button', { name: 'Show' }).click();
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  await dialog.getByLabel('Code from your authenticator app').fill(await codes.next());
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
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  await page.getByRole('link', { name: 'Access' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Access' })).toBeVisible();

  await page.getByRole('button', { name: 'Show the allowlist' }).click();
  const dialog = page.getByRole('dialog', { name: "Confirm it's you" });
  await dialog.getByLabel('Code from your authenticator app').fill(await codes.next());
  const list = page.getByRole('grid', { name: 'Allowlist' });
  // The setup put the owner's base email as its only entry: it cannot be removed (D-521 rule 4).
  await expect(list.getByText('Lets you in')).toBeVisible();
  await expect(
    list.getByRole('button', { name: `${EMAIL} lets you in: it cannot be removed` }),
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
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Settings' });
  await expect(tabs.getByRole('link')).toHaveText(['Identity', 'Notify', 'Media', 'Gateway']);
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
  const code = page.getByRole('dialog', { name: "Confirm it's you" });
  await code.getByLabel('Code from your authenticator app').fill(await codes.next());
  await expect(dialog).toHaveCount(0);
  await expect(row.getByText('Default 50')).toBeVisible();
  await expect(row.getByText(/by You$/)).toBeVisible();

  // The code is still fresh: the default comes back with only a reason.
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

/** A small file of `npm run location:prepare` (D-528): one state, one district, two sub-districts. */
const LOCATION_FILE = {
  format: 1,
  source: 'lgd',
  downloadedOn: '2026-11-22',
  states: [{ code: 27, name: 'Maharashtra' }],
  districts: [{ code: 490, name: 'Pune', stateCode: 27 }],
  subDistricts: [
    { code: 4185, name: 'Haveli', districtCode: 490 },
    { code: 4186, name: 'Mulshi', districtCode: 490 },
  ],
  pincodes: [
    {
      pincode: '411001',
      states: [27],
      subDistricts: [{ code: 4185, villages: 12 }],
      primary: 4185,
    },
    {
      pincode: '412108',
      states: [27],
      subDistricts: [
        { code: 4185, villages: 3 },
        { code: 4186, villages: 9 },
      ],
      primary: 4186,
    },
  ],
};

test("Master's Locations (D-528): a file in parts, its dry run, then its apply with a fresh code", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Locations page.');
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  await page.getByRole('link', { name: 'Locations' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Locations' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Location master' })).toBeVisible();

  // Logistics' database is kept from one run to the next: the file may be the master already, and
  // its dry run then all "Same". A new import closes one an earlier run left open.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'location-master-2026-11-22.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(LOCATION_FILE)),
  });
  await expect(page.getByRole('table', { name: 'What the import changes' })).toBeVisible();
  // The import's own card: on an empty database the recent imports show the same status, and a
  // region's name matches any that contains it ("Recent imports" too) unless it is exact.
  await expect(
    page.getByRole('region', { name: 'Import', exact: true }).getByText('Ready to apply'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  const code = page.getByRole('dialog', { name: "Confirm it's you" });
  await code.getByLabel('Code from your authenticator app').fill(await codes.next());
  await expect(page.getByText('Location master updated').first()).toBeVisible({ timeout: 30_000 });
  const master = page.getByRole('region', { name: 'Location master' });
  await expect(master.getByText(/LGD download of 22 Nov 2026, applied .* by You/)).toBeVisible();
  const recent = page.getByRole('region', { name: 'Recent imports' });
  await expect(recent.getByRole('listitem').first()).toContainText('Applied');
});

test("Master's Areas (D-529): a state not ready says why, then on and off with a reason and a fresh code, and the staff list", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Areas page.');
  const appName = APP_NAMES[info.project.name] ?? '';
  // The Locations test before has applied Maharashtra, Pune and Haveli; every switch starts off.
  await closeAllAreas();
  await signIn(page, appName, () => codes.next());
  await page.getByRole('link', { name: 'Areas' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Areas' })).toBeVisible();
  const states = page.getByRole('grid', { name: 'States' });
  const row = states.getByRole('row').filter({ hasText: 'Maharashtra' });
  await expect(row).toContainText('No district is on');
  await row.getByRole('button', { name: 'Turn on Maharashtra' }).click();
  const blocked = page.getByRole('dialog', { name: 'Turn on Maharashtra' });
  await expect(blocked.getByText('Not ready to turn on')).toBeVisible();
  await blocked.getByRole('button', { name: 'Got it' }).click();
  await expect(blocked).toHaveCount(0);

  // A Super Admin's Pune and an Admin's Haveli are on (their apps come in 18 and 19 ST-2).
  await openPuneBelowItsState();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(row).toContainText('1 of 1');
  await row.getByRole('button', { name: 'Turn on Maharashtra' }).click();
  const dialog = page.getByRole('dialog', { name: 'Turn on Maharashtra' });
  await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: Pune is ready for orders.');
  await dialog.getByRole('button', { name: 'Turn on', exact: true }).click();
  const code = page.getByRole('dialog', { name: "Confirm it's you" });
  await code.getByLabel('Code from your authenticator app').fill(await codes.next());
  await expect(page.getByText('Maharashtra is live now.').first()).toBeVisible();
  await expect(row).toContainText('Live');
  await expect(row).toContainText(', You');

  await row.getByRole('button', { name: 'Districts of Maharashtra' }).click();
  const sheet = page.getByRole('dialog', { name: 'Districts of Maharashtra' });
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Pune' })).toContainText('Live');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // The code is still fresh: off with only a reason.
  await row.getByRole('button', { name: 'Turn off Maharashtra' }).click();
  const off = page.getByRole('dialog', { name: 'Turn off Maharashtra' });
  await off.getByRole('textbox', { name: /Reason/ }).fill('E2E: closed again after the test.');
  await off.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expect(page.getByText('State turned off').first()).toBeVisible();
  await expect(row).toContainText('Not live');

  // The staff list: a change shows its effect, and is saved with a reason.
  await page
    .getByRole('navigation', { name: 'Areas' })
    .getByRole('link', { name: 'Staff list' })
    .click();
  const hub = page.getByRole('region', { name: 'Each hub' });
  await expect(hub).toContainText('Delivery Partner');
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const plan = page.getByRole('dialog', { name: 'Change the staff list' });
  const partners = plan.getByRole('textbox', { name: /Delivery Partner/ });
  // Logistics' database is kept from one run to the next: each run moves the count to the other one.
  const next = (await partners.inputValue()) === '2' ? '3' : '2';
  await partners.fill(next);
  await plan.getByRole('textbox', { name: /Reason/ }).fill('E2E: the partners of a hub change.');
  await plan.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(page.getByText('Staff list changed').first()).toBeVisible();
  await expect(plan).toHaveCount(0);
  await expect(page.getByText(/Last change .* by You\./)).toBeVisible();
  await closeAllAreas();
});

test('the idle warning comes 2 minutes before the end, and "Stay signed in" keeps the session', async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  // As if 28:30 went by without an act: the session route's answers say the end is 1:30 away, until
  // "Stay signed in", whose own call gets the server's answer. (A faked browser clock would move
  // `performance` but not the animations' timeline, so the dialog's way out would never end.)
  let idle = true;
  await page.route('**/api/v1/identity/me', async (route) => {
    if (!idle) return route.fallback();
    const response = await route.fetch();
    const session = (await response.json()) as { idleExpiresAt: string };
    const end = new Date(Date.parse(session.idleExpiresAt) - IDLE_FOR_MS).toISOString();
    return route.fulfill({ response, json: { ...session, idleExpiresAt: end } });
  });
  await page.reload();
  const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' });
  await expect(dialog).toBeVisible();
  idle = false;
  await dialog.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Ops' })).toBeVisible();
});

test("a device clock 40 minutes ahead: the session runs on the server's time (D-507)", async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  // Only the page's `Date` is ahead, past the 30 minutes of the idle end: its timers, `performance`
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
  }, DEVICE_AHEAD_MS);
  await signIn(page, appName, () => codes.next());
  expect(await page.evaluate(() => Date.now())).toBeGreaterThan(
    Date.now() + DEVICE_AHEAD_MS - 60_000,
  );
  // On the device's own clock the session had ended: the shell signed out at once. On the server's,
  // Home stays, once the sign-in's calls are done and after a fresh load too.
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Ops' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1, name: 'Ops' })).toBeVisible();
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
    `connect-src 'self' ${GATEWAY_ORIGIN}/wake;`,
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
  expect((await request.get('/api/v1/identity/session')).status()).not.toBe(403);

  const base = info.project.use.baseURL ?? '';
  await page.setContent(`<iframe title="app" src="${base}/sign-in"></iframe>`);
  const frame = page.frameLocator('iframe[title="app"]');
  await expect(frame.getByRole('heading', { name: /Sign in/ })).toHaveCount(0);
});

test("/wake tells the app the ping's interval, in a header the app's own origin may read (D-523)", async ({
  page,
}) => {
  await page.goto('/sign-in');
  // From the app's page, as the wake gate calls it: the CSP lets only this URL through (SR-089).
  const seen = await page.evaluate(async (url) => {
    const answer = await fetch(url, { credentials: 'omit' });
    return [answer.status, answer.headers.get('X-Beautinique-Ping')];
  }, `${GATEWAY_ORIGIN}/wake`);
  expect(seen).toEqual([204, '10']);
});

for (const path of ['/sign-in', '/setup', '/reset-password']) {
  test(`${path} passes axe in 4 themes, reflow, focus and reduced motion`, async ({ page }) => {
    expect(await checkPlayground(page, path)).toEqual([]);
  });
}

test('signed in, Home, Help, Audit, Access, Locations, Areas and Settings pass axe, reflow, focus and reduced motion', async ({
  page,
}, info) => {
  const appName = APP_NAMES[info.project.name] ?? '';
  await signIn(page, appName, () => codes.next());
  for (const path of [
    '/',
    '/help',
    '/audit',
    '/access',
    '/locations',
    '/areas',
    '/areas?view=staff',
    '/settings',
  ]) {
    expect(await checkPlayground(page, path), path).toEqual([]);
  }
});
