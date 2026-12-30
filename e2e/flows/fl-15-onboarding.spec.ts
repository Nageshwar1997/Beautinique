// FL-15's application to sell (docs/FLOWS.md, D-552 rules 3 to 11), in Seller's own build on the real
// services: its files go from the browser straight to the private storage. A seller agrees to the
// notice, fills in the five parts, sends the application and takes it back; what goes wrong on the
// way: no warehouse, a file of another type, a storage that does not answer, and a second tab that is
// behind. What Seller Ops answers is in `fl-15-approval.spec.ts`.
import { expect, test } from '@playwright/test';

import {
  added,
  agreeAndStart,
  cardOf,
  expectSaid,
  fillBrand,
  fillIn,
  give,
  heading,
  partOf,
  PDF,
  pdf,
  save,
} from '../harness/application.ts';
import { cspBlocksOf, checkPages, wakeOnce } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { clearApplicationOf } from '../harness/seed-applications.ts';
import {
  closeAllAreas,
  seedPuneWithoutWarehouse,
  seedPuneWithWarehouse,
} from '../harness/seed-areas.ts';
import { STORAGE_URL } from '../harness/setup.ts';
import { accountOf } from '../harness/staff.ts';

const { email } = accountOf('seller');

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'seller', 'Only Seller has an application to sell.');
  // A test here loads up to eleven pages.
  await wakeOnce(page, info.project.use.baseURL ?? '');
  await clearRateLimits();
  await clearApplicationOf(email);
  await seedPuneWithWarehouse();
});

test.afterEach(async () => {
  if (test.info().project.name === 'seller') await closeAllAreas();
});

test('a seller applies: the notice, five parts with their files, sent, and taken back', async ({
  page,
}) => {
  const cspBlocks = await cspBlocksOf(page);
  const puts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().startsWith(STORAGE_URL)) {
      puts.push(request.url());
    }
  });
  await agreeAndStart(page);
  await expect(page.getByText(/If you do not change anything, it is deleted/)).toBeVisible();
  await fillIn(page);
  // Each file went straight to the storage, none through the app.
  expect(puts).toHaveLength(3);

  // What is saved is there after a reload, the file too; its link opens for 5 minutes.
  await partOf(page, 'business').click();
  await heading(page, 'Business');
  await page.reload();
  await expect(page.getByLabel('Name of the business')).toHaveValue('Asha Beauty Private Limited');
  const pan = page.getByRole('group', { name: 'Copy of the PAN card' });
  await pan.getByRole('button', { name: /^Download/ }).click();
  const href = await pan.getByRole('link', { name: /^Open/ }).getAttribute('href');
  expect(href).toContain(STORAGE_URL);
  const file = await page.request.get(href ?? '');
  expect(file.headers()['content-disposition']).toMatch(/^attachment/);
  expect((await file.body()).equals(PDF)).toBe(true);
  // With no signature the storage gives nothing.
  expect((await page.request.get((href ?? '').split('?')[0] ?? '')).ok()).toBe(false);

  await page.goto('/');
  await page.getByRole('link', { name: 'Review and send' }).click();
  await heading(page, 'Your application');
  await expect(page.getByRole('main')).toContainText('Pune, Maharashtra 411001');
  await page.getByRole('button', { name: 'Send my application' }).click();
  await expect(cardOf(page, 'Your application is with Seller Ops')).toBeVisible();

  // Locked: there is nothing to fill in, and the way back is on Home.
  await page.goto('/application/brand');
  await expect(page.getByText(/take your application back on the Home page/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await expect(page.locator('input')).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByRole('link', { name: 'Review and send' })).toBeVisible();
  await partOf(page, 'brand').click();
  await expect(page.getByLabel('Name of the brand')).toHaveValue('Lotus E2E');
  expect(cspBlocks).toEqual([]);
});

test('what goes wrong: no warehouse, another type of file, and a storage that does not answer', async ({
  page,
}) => {
  await seedPuneWithoutWarehouse();
  await agreeAndStart(page);
  await partOf(page, 'gst').click();
  await expect(page.getByText('Beautinique has no warehouse open yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

  await page.goto('/application/business');
  const pan = page.getByRole('group', { name: 'Copy of the PAN card' });
  await give(pan, { name: 'pan.txt', mimeType: 'text/plain', buffer: Buffer.from('PAN') });
  await expect(pan.getByRole('alert')).toContainText('pan.txt');
  // Called a PDF, and none inside: the server looks into the file itself.
  await give(pan, { ...pdf('not-a-pdf.pdf'), buffer: Buffer.from('<html>not a pdf</html>') });
  await expect(pan.getByRole('button', { name: 'Put not-a-pdf.pdf away' })).toBeVisible();
  await expect(pan.getByRole('button', { name: /^Try again/ })).toHaveCount(0);
  await pan.getByRole('button', { name: 'Put not-a-pdf.pdf away' }).click();

  // The storage is gone for a moment: "Try again" sends the same file.
  await page.route(`${STORAGE_URL}**`, (route) => route.abort('connectionrefused'));
  await give(pan, pdf('pan-card.pdf'));
  const again = pan.getByRole('button', { name: 'Try again: pan-card.pdf' });
  await expect(again).toBeEnabled();
  await page.unroute(`${STORAGE_URL}**`);
  await again.click();
  await expect(added(pan)).toBeVisible();

  // Removed only after a yes.
  await pan.getByRole('button', { name: /^Remove PDF/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(pan.getByText(/^PDF, /)).toHaveCount(0);
  await page.reload();
  await expect(pan.getByRole('button', { name: /^Choose/ })).toBeVisible();
  await expect(pan.getByText(/^PDF, /)).toHaveCount(0);
});

test('a second tab that is behind saves nothing over the first (D-552 rule 3)', async ({
  page,
}) => {
  await agreeAndStart(page);
  await page.goto('/application/brand');
  const second = await page.context().newPage();
  await second.goto('/application/brand');
  await second.getByLabel('Name of the brand').fill('Typed in the second tab');
  await fillBrand(page, 'Saved in the first tab');
  await expectSaid(page, 'Brand still needs its documents.');

  await second.getByText('We are its authorised distributor').click();
  await save(second);
  const load = second.getByRole('button', { name: 'Load the new values' });
  await expect(load).toBeVisible();
  await expect(second.getByLabel('Name of the brand')).toHaveValue('Typed in the second tab');
  await load.click();
  await expect(second.getByLabel('Name of the brand')).toHaveValue('Saved in the first tab');
  await page.reload();
  await expect(page.getByLabel('Name of the brand')).toHaveValue('Saved in the first tab');
});

const PAGES = {
  '/application/business': 'Business',
  '/application/brand': 'Brand',
  '/application/gst': 'GST',
  '/application/contacts': 'Contacts for customers',
  '/application/agreement': 'Agreement',
  '/application/review': 'Your application',
};
test('filled in, Home and the pages with files pass axe in 4 themes, reflow, focus and reduced motion', async ({
  page,
}) => {
  await agreeAndStart(page);
  await fillIn(page);
  const filled = {
    '/': 'Welcome',
    '/application/gst': PAGES['/application/gst'],
    '/application/review': PAGES['/application/review'],
  };
  expect(await checkPages(page, filled)).toEqual([]);
});

for (const [path, name] of Object.entries(PAGES)) {
  test(`${path} passes axe in 4 themes, reflow, focus and reduced motion`, async ({ page }) => {
    await agreeAndStart(page);
    expect(await checkPages(page, { [path]: name })).toEqual([]);
  });
}
