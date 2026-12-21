// FL-6, areas (docs/FLOWS.md): Master's Locations (a file in parts, its dry run, then its apply with
// a fresh code) and Master's Areas (a state that is not ready says why, then on and off with a reason
// and a fresh code, and the staff list). The tests start in the setup's session (D-530), its step-up
// fresh (`openWithStepUp`).
import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type TestInfo } from '@playwright/test';

import { clearRateLimits } from '../harness/rate-limits.ts';
import { closeAllAreas, openPuneBelowItsState } from '../harness/seed-areas.ts';
import { authenticatorOf, openWithStepUp } from '../harness/staff.ts';

// In order: the Areas test reads the places the Locations test applied.
test.describe.configure({ mode: 'serial' });

test.beforeEach(async () => {
  await clearRateLimits();
});

/** The authenticator of the project's account, one for the whole run. */
const codes = (info: TestInfo) => authenticatorOf(info.project.name);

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
  await openWithStepUp(page, codes(info));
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
  // The Locations test before has applied Maharashtra, Pune and Haveli; every switch starts off.
  await closeAllAreas();
  await openWithStepUp(page, codes(info));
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
  await expect(page.getByText('Maharashtra is live now.').first()).toBeVisible();
  await expect(row).toContainText('Live');
  await expect(row).toContainText(', You');

  await row.getByRole('button', { name: 'Districts of Maharashtra' }).click();
  const sheet = page.getByRole('dialog', { name: 'Districts of Maharashtra' });
  await expect(sheet.getByRole('listitem').filter({ hasText: 'Pune' })).toContainText('Live');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  // Off with only a reason.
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

test('signed in, Locations and both tabs of Areas pass axe, reflow, focus and reduced motion', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Locations and Areas pages.');
  for (const path of ['/locations', '/areas', '/areas?view=staff']) {
    expect(await checkPlayground(page, path), path).toEqual([]);
  }
});
