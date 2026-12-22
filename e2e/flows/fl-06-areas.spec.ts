// FL-6, areas (docs/FLOWS.md): Master's Locations (a file in parts, its dry run, then its apply with
// a fresh code), Master's Areas (a state that is not ready says why, then on and off with a reason
// and a fresh code, the staff list, and the delivery settings of a district and of India, D-538),
// Admin's sub-district (its hub, its pincodes and its switch, D-534), and Super Admin's district (its
// warehouse, a sub-district and its switch, D-537), each with its delivery settings read only. The
// tests start in the setup's session (D-530), its step-up fresh (`openWithStepUp`).
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { checkPages } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import {
  LOCATION_FILE,
  clearDeliverySettings,
  closeAllAreas,
  openPuneBelowItsState,
  seedHaveliAsImported,
  seedPuneWithoutWarehouse,
} from '../harness/seed-areas.ts';
import { authenticatorOf, openWithStepUp } from '../harness/staff.ts';

// In order: the Areas test reads the places the Locations test applied.
test.describe.configure({ mode: 'serial' });

test.beforeEach(async () => {
  await clearRateLimits();
});

/** The authenticator of the project's account, one for the whole run. */
const codes = (info: TestInfo) => authenticatorOf(info.project.name);

/** The delivery card of a place (D-538 rule 1): the first settings, each with its area, read only. */
async function expectFirstDelivery(page: Page) {
  const card = page.getByRole('region', { name: 'Delivery', exact: true });
  await expect(card).toContainText('₹49, free from ₹499');
  await expect(card).toContainText(/An order placed before 2:00\spm on .* arrives on /i);
  await expect(card).toContainText('Maharashtra Day, 1 May, every year');
  await expect(card).toContainText('From Maharashtra');
  await expect(card).toContainText('The Master sets these, in the Master app.');
  await expect(card.getByRole('button')).toHaveCount(0);
}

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

  // A Super Admin's Pune is on (its app comes in 19 ST-2), and an Admin's Haveli under it.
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

test("Master's Delivery (D-538): a district gets a fee of its own, India's change leaves it, then India's value again", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master changes the delivery settings.');
  await clearDeliverySettings();
  await openWithStepUp(page, codes(info));
  await page.getByRole('link', { name: 'Areas' }).first().click();
  await page
    .getByRole('navigation', { name: 'Areas', exact: true })
    .getByRole('link', { name: 'Delivery' })
    .click();
  await expect(page.getByRole('heading', { level: 3, name: 'India' })).toBeVisible();
  await expect(page.getByText('The first settings: never changed.')).toBeVisible();

  // Down to Pune, a box at a time.
  for (const [box, name] of [
    ['State', 'Maharashtra'],
    ['District', 'Pune'],
  ] as const) {
    // By the keyboard: a click on a list that still comes in scrolls the page to try again, and a
    // scroll closes the list.
    const combobox = page.getByRole('combobox', { name: box, exact: true });
    await combobox.fill(name.slice(0, 3));
    await expect(page.getByRole('option', { name })).toBeVisible();
    await combobox.press('ArrowDown');
    await combobox.press('Enter');
    await expect(page.getByRole('heading', { level: 3, name })).toBeVisible();
  }
  await expect(page).toHaveURL('/areas?view=delivery&state=27&district=490');

  // The fee of a setting's own area, with a reason.
  const card = page.getByRole('region', { name: 'Delivery fee' });
  await expect(card).toContainText('From India');
  const changeFee = async (area: string, fee: string, free: string) => {
    await card.getByRole('button', { name: 'Change: Delivery fee' }).click();
    const dialog = page.getByRole('dialog', { name: `Delivery fee: ${area}` });
    await dialog.getByRole('textbox', { name: /^Fee in/ }).fill(fee);
    await dialog.getByRole('textbox', { name: /^Free from/ }).fill(free);
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: the fee of an area.');
    await dialog.getByRole('button', { name: 'Change', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(card).toContainText(`₹${fee}, free from ₹${free}`);
    await expect(card).toContainText('Set here');
  };
  await changeFee('Pune', '39', '299');
  await expect(page.getByText('Delivery settings changed').first()).toBeVisible();
  await expect(card).toContainText('Without its own: ₹49, free from ₹499, from India.');
  await expect(page.getByText(/^Last change: .*, You\.$/)).toBeVisible();

  // India's own changes for the others; Pune, a link away, keeps its own.
  await page
    .getByRole('navigation', { name: 'Areas above' })
    .getByRole('link', { name: 'India' })
    .click();
  await expect(page.getByRole('heading', { level: 3, name: 'India' })).toBeVisible();
  await changeFee('India', '59', '599');
  const below = page.getByRole('region', { name: 'Areas with their own' });
  await below.getByRole('link', { name: 'Pune' }).click();
  await expect(page.getByRole('heading', { level: 3, name: 'Pune' })).toBeVisible();
  await expect(card).toContainText('₹39, free from ₹299');
  await expect(card).toContainText('Without its own: ₹59, free from ₹599, from India.');

  // Then the value of India in Pune too, and the list of India does not have Pune any more.
  await card.getByRole('button', { name: 'Change: Delivery fee' }).click();
  const back = page.getByRole('dialog', { name: 'Delivery fee: Pune' });
  await back.getByRole('textbox', { name: /Reason/ }).fill('E2E: Pune as the rest of India.');
  await back.getByRole('button', { name: 'Use the value of India' }).click();
  await expect(back).toHaveCount(0);
  await expect(card).toContainText('₹59, free from ₹599');
  await expect(card).toContainText('From India');
  await page
    .getByRole('navigation', { name: 'Areas above' })
    .getByRole('link', { name: 'India' })
    .click();
  await expect(page.getByRole('heading', { level: 3, name: 'India' })).toBeVisible();
  await expect(below).toContainText('Maharashtra');
  await expect(below.getByRole('link', { name: 'Pune' })).toHaveCount(0);
  await clearDeliverySettings();
});

test('signed in, Locations and the tabs of Areas pass axe, reflow, focus and reduced motion', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'master', 'Only Master has the Locations and Areas pages.');
  const pages = {
    '/locations': 'Locations',
    '/areas': 'Areas',
    '/areas?view=staff': 'Areas',
    '/areas?view=delivery': 'Areas',
    '/areas?view=delivery&state=27&district=490&sub=4185': 'Areas',
  };
  expect(await checkPages(page, pages)).toEqual([]);
});

test("Admin's sub-district (D-534): its hub, its pincodes, then its switch with a reason", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'admin', 'Only Admin has the page of a sub-district.');
  await seedHaveliAsImported();
  await openWithStepUp(page, codes(info));

  // The owner's account reaches every area (D-527): from the states down to Haveli.
  await page.getByRole('link', { name: /^Maharashtra/ }).click();
  await page.getByRole('link', { name: /^Pune/ }).click();
  const haveli = page.getByRole('link', { name: /^Haveli/ });
  await expect(haveli).toContainText('No hub yet');
  await expect(haveli).toContainText('1 pincode needs a look');
  await haveli.click();
  await expect(page).toHaveURL('/sub-districts/4185');
  await expect(page.getByRole('heading', { level: 1, name: 'Haveli' })).toBeVisible();
  await expectFirstDelivery(page);

  // Not ready: no hub, and a pincode to look at.
  const hub = page.getByRole('region', { name: 'Hub', exact: true });
  await hub.getByRole('button', { name: 'Turn on' }).click();
  const blocked = page.getByRole('dialog', { name: 'Turn on Haveli' });
  await expect(blocked).toContainText('Not ready to turn on');
  await expect(blocked).toContainText('No hub yet');
  await blocked.getByRole('button', { name: 'Got it' }).click();
  await expect(blocked).toHaveCount(0);

  // The hub, with a person in each seat; three partners fill the staff list Master's test leaves.
  await hub.getByRole('button', { name: 'Set up the hub' }).click();
  const sheet = page.getByRole('dialog', { name: 'Set up the hub' });
  for (const [label, text] of [
    ['Name', 'Haveli hub'],
    ['Address line 1', 'Plot 4, Market Yard'],
    ['Pincode', '411001'],
    ['Phone', '02024260000'],
    ['Hub Manager 1: email', 'e2e+hm@example.com'],
    ['Hub Operations 1: email', 'e2e+ops@example.com'],
    ['Delivery Partner 1: email', 'e2e+dp1@example.com'],
  ] as const) {
    await sheet.getByRole('textbox', { name: label }).fill(text);
  }
  for (const seat of ['2', '3']) {
    await sheet.getByRole('button', { name: 'Add Delivery Partner' }).click();
    await sheet
      .getByRole('textbox', { name: `Delivery Partner ${seat}: email` })
      .fill(`e2e+dp${seat}@example.com`);
  }
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Hub saved').first()).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(hub).toContainText('Plot 4, Market Yard, 411001');

  // The one pincode in two sub-districts: it looks right, with one tap.
  await hub.getByRole('link', { name: '1 pincode needs a look' }).click();
  await expect(page).toHaveURL('/sub-districts/4185?show=look');
  await page.getByRole('button', { name: '412108 looks right' }).click();
  await expect(page.getByText('2 pincodes. None needs a look.')).toBeVisible();
  await expect(hub).toContainText('Everything is in place: it can be turned on.');

  // Tapped by mistake: "Look again" takes it back (D-536), and it looks right once more.
  await page
    .getByRole('navigation', { name: 'Show' })
    .getByRole('link', { name: 'All', exact: true })
    .click();
  const row = page.getByRole('row').filter({ hasText: '412108' });
  await row.getByRole('button', { name: 'Look again at 412108' }).click();
  await expect(page.getByText('2 pincodes. 1 pincode needs a look.')).toBeVisible();
  await expect(row).toContainText('Needs a look');
  await expect(hub.getByRole('link', { name: '1 pincode needs a look' })).toBeVisible();
  await row.getByRole('button', { name: '412108 looks right' }).click();
  await expect(page.getByText('2 pincodes. None needs a look.')).toBeVisible();

  // Then it moves here, within its data.
  await row.getByRole('button', { name: 'Change 412108' }).click();
  const change = page.getByRole('dialog', { name: 'Change 412108' });
  await change.getByRole('radio', { name: 'Haveli' }).check({ force: true });
  await expect(change).toContainText('It is not available now; it will be once Haveli is live.');
  await change.getByRole('textbox', { name: /Reason/ }).fill('E2E: the hub of Haveli is closer.');
  await change.getByRole('button', { name: 'Change', exact: true }).click();
  await expect(page.getByText('412108 moved').first()).toBeVisible();
  await expect(change).toHaveCount(0);
  await expect(row).toContainText('Chosen by an Admin');

  // One of the state's with no sub-district is mapped here, and is in the list then.
  const lists = page.getByRole('navigation', { name: 'Lists' });
  await lists.getByRole('link', { name: 'No mapping' }).click();
  await page.getByRole('button', { name: 'Map here: 411099' }).click();
  const map = page.getByRole('dialog', { name: 'Map 411099 to Haveli' });
  await map.getByRole('textbox', { name: /Reason/ }).fill('E2E: the hub of Haveli reaches it.');
  await map.getByRole('button', { name: 'Map here', exact: true }).click();
  await expect(page.getByText('411099 mapped').first()).toBeVisible();
  await expect(map).toHaveCount(0);
  await lists.getByRole('link', { name: 'Pincodes' }).click();
  await expect(page.getByText('3 pincodes. None needs a look.')).toBeVisible();

  // On: not live while its district is off. Then off again.
  for (const [verb, title, badge] of [
    ['Turn on', 'Sub-district turned on', 'On'],
    ['Turn off', 'Sub-district turned off', 'Off'],
  ] as const) {
    await hub.getByRole('button', { name: verb }).click();
    const dialog = page.getByRole('dialog', { name: `${verb} Haveli` });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: the switch of Haveli.');
    await dialog.getByRole('button', { name: verb, exact: true }).click();
    await expect(page.getByText(title).first()).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(hub.getByText(badge, { exact: true })).toBeVisible();
    await expect(hub.getByText('Not live', { exact: true })).toBeVisible();
  }
});

test("signed in, Admin's choice and both tabs of a sub-district pass axe, reflow, focus and reduced motion", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'admin', 'Only Admin has the page of a sub-district.');
  const pages = {
    '/': 'Choose a sub-district',
    '/?state=27&district=490': 'Choose a sub-district',
    '/sub-districts/4185': 'Haveli',
    '/sub-districts/4185?view=no-mapping': 'Haveli',
  };
  expect(await checkPages(page, pages)).toEqual([]);
});

test("AC-SUPER_ADMIN-1: Super Admin's district (D-537): its warehouse, a sub-district on, then its own switch", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'super-admin', 'Only Super Admin has the page of a district.');
  await seedPuneWithoutWarehouse();
  await openWithStepUp(page, codes(info));

  // The owner's account reaches every area (D-527): from the states down to Pune.
  await page.getByRole('link', { name: /^Maharashtra/ }).click();
  await page.getByRole('link', { name: /^Pune/ }).click();
  await expect(page).toHaveURL('/districts/490');
  await expect(page.getByRole('heading', { level: 1, name: 'Pune' })).toBeVisible();
  await expectFirstDelivery(page);

  // Not ready: each condition it still lacks, by name.
  const card = page.getByRole('region', { name: 'Warehouse', exact: true });
  await card.getByRole('button', { name: 'Turn on' }).click();
  const blocked = page.getByRole('dialog', { name: 'Turn on Pune' });
  await expect(blocked).toContainText('No main warehouse yet');
  await expect(blocked).toContainText('No sub-district is on');
  await blocked.getByRole('button', { name: 'Got it' }).click();
  await expect(blocked).toHaveCount(0);

  // The warehouse, with a person in each seat; a pincode the data does not have is only doubted.
  await card.getByRole('button', { name: 'Set up the warehouse' }).click();
  const sheet = page.getByRole('dialog', { name: 'Set up the warehouse' });
  for (const [label, text] of [
    ['Name', 'Pune warehouse'],
    ['Address line 1', 'Plot 9, Chakan'],
    ['Pincode', '410999'],
    ['Phone', '02135250000'],
    ['Warehouse Manager 1: email', 'e2e+wm@example.com'],
    ['Receiving 1: email', 'e2e+rc@example.com'],
    ['Pick-Pack 1: email', 'e2e+pp@example.com'],
    ['Returns QC 1: email', 'e2e+qc@example.com'],
  ] as const) {
    await sheet.getByRole('textbox', { name: label }).fill(text);
  }
  await expect(sheet.getByText('The data does not say where 410999 is.')).toBeVisible();
  await sheet.getByRole('textbox', { name: 'Pincode' }).fill('411001');
  await expect(sheet.getByText('The data does not say where 410999 is.')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Warehouse saved').first()).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expect(card).toContainText('Plot 9, Chakan, 411001');

  // Its sub-districts: Haveli waits for a look at one pincode, Mulshi for its hub.
  const rows = page.getByRole('grid', { name: 'Sub-districts' }).getByRole('row');
  await expect(rows.filter({ hasText: 'Mulshi' })).toContainText('No hub yet');
  const haveli = rows.filter({ hasText: 'Haveli' });
  await expect(haveli).toContainText('1 pincode needs a look');
  await haveli.getByRole('link', { name: 'Haveli' }).click();
  await expect(page).toHaveURL('/sub-districts/4185');

  // The page its Admin has (D-537 rule 3): the hub read only, the look and the switch here too.
  const hub = page.getByRole('region', { name: 'Hub', exact: true });
  await expect(hub).toContainText('Its Admin sets the hub up');
  await expect(hub.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await page.getByRole('button', { name: '412108 looks right' }).click();
  await expect(hub).toContainText('Everything is in place: it can be turned on.');
  await hub.getByRole('button', { name: 'Turn on' }).click();
  const turnOn = page.getByRole('dialog', { name: 'Turn on Haveli' });
  await turnOn.getByRole('textbox', { name: /Reason/ }).fill('E2E: the hub of Haveli is ready.');
  await turnOn.getByRole('button', { name: 'Turn on', exact: true }).click();
  await expect(page.getByText('Sub-district turned on').first()).toBeVisible();
  await expect(turnOn).toHaveCount(0);

  // Back up to the district, which can go on now; not live while its state is off. Then off again.
  await page.getByRole('link', { name: 'Pune' }).click();
  await expect(card).toContainText('Everything is in place: it can be turned on.');
  await expect(haveli).toContainText(', You');
  for (const [verb, title, badge] of [
    ['Turn on', 'District turned on', 'On'],
    ['Turn off', 'District turned off', 'Off'],
  ] as const) {
    await card.getByRole('button', { name: verb }).click();
    const dialog = page.getByRole('dialog', { name: `${verb} Pune` });
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('E2E: the switch of Pune.');
    await dialog.getByRole('button', { name: verb, exact: true }).click();
    await expect(page.getByText(title).first()).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(card.getByText(badge, { exact: true })).toBeVisible();
    await expect(card.getByText('Not live', { exact: true })).toBeVisible();
  }

  // What still falls short is one tap away.
  await page
    .getByRole('navigation', { name: 'Show' })
    .getByRole('link', { name: /^Falls short/ })
    .click();
  await expect(page).toHaveURL('/districts/490?show=short');
  await expect(haveli).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Mulshi' })).toBeVisible();
  await closeAllAreas();
});

test("signed in, Super Admin's choice, a district and a sub-district pass axe, reflow, focus and reduced motion", async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'super-admin', 'Only Super Admin has the page of a district.');
  const pages = {
    '/': 'Choose a district',
    '/?state=27': 'Choose a district',
    '/districts/490': 'Pune',
    '/sub-districts/4185': 'Haveli',
  };
  expect(await checkPages(page, pages)).toEqual([]);
});
