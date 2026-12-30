// FL-15's application to sell (docs/FLOWS.md, D-552 rules 3 to 11), in Seller's own build on the real
// services: its files go from the browser straight to the private storage. A seller agrees to the
// notice, fills in the five parts, sends the application and takes it back; what goes wrong on the
// way: no warehouse, a file of another type, a storage that does not answer, and a second tab that is
// behind. Seller Ops has no screen yet, so its answers come from `seed-applications.ts`.
import { expect, test, type Locator, type Page } from '@playwright/test';

import { cspBlocksOf, checkPages, wakeOnce } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { answerApplicationOf, clearApplicationOf } from '../harness/seed-applications.ts';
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

const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
const cardOf = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();
/** The toast of a save: its words are in the page once more, for a screen reader. */
const expectSaid = (page: Page, words: string) =>
  expect(page.getByText(words, { exact: true }).first()).toBeVisible();
/** A file that is on the application, by its type: its name is not kept. */
const added = (field: Locator, words: string | RegExp = /^PDF, /) => field.getByText(words).first();
/** The row of a part in the checklist on Home. */
const partOf = (page: Page, path: string) =>
  page.getByRole('main').locator(`a[href="/application/${path}"]`);

/** A PDF of one empty page: fake, as every document of the demo is. */
const PDF = Buffer.from(
  [
    '%PDF-1.4',
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj',
    'trailer<</Root 1 0 R>>',
    '%%EOF',
  ].join('\n'),
);
const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: PDF });

/** Gives a field of documents a file, as the picker of the browser does. */
const give = (field: Locator, file: { name: string; mimeType: string; buffer: Buffer }) =>
  field.locator('input[type="file"]').setInputFiles(file);

async function agreeAndStart(page: Page): Promise<void> {
  await page.goto('/');
  const notice = cardOf(page, 'Before you start');
  await expect(notice).toContainText('Add only fake details and fake documents');
  const start = notice.getByRole('button', { name: 'Agree and start' });
  await start.click();
  await expect(notice.getByText('Tick this to go on.')).toBeVisible();
  await notice.getByText('I have read this notice and agree to it').click();
  await start.click();
  await expect(page.getByText('0 of 5 parts done')).toBeVisible();
}

async function fillBusiness(page: Page): Promise<void> {
  await page.getByLabel('Name of the business').fill('Asha Beauty Private Limited');
  await page.getByLabel('Address', { exact: true }).fill('12 Lotus Lane');
  await page.getByLabel('City, town or village').fill('Pune');
  await page.getByLabel('Pincode').fill('411001');
  await page.getByRole('button', { name: /State/ }).click();
  await page.getByRole('option', { name: 'Maharashtra' }).click();
  await page.getByText('We are a micro or small enterprise').click();
  await page
    .getByRole('radiogroup', { name: 'Is the business related to Beautinique?' })
    .getByText('No', { exact: true })
    .click();
  await save(page);
}

async function fillBrand(page: Page, name = 'Lotus E2E'): Promise<void> {
  await page.getByLabel('Name of the brand').fill(name);
  await page.getByText('We own the brand').click();
  await save(page);
}

async function fillContacts(page: Page): Promise<void> {
  await page.getByLabel('Email of customer care').fill('care@example.com');
  await page.getByLabel('Phone of customer care').fill('9000000001');
  await page.getByLabel('Name of the officer').fill('Ravi Kumar');
  await page.getByLabel('Email of the officer').fill('ravi@example.com');
  await page.getByLabel('Phone of the officer').fill('9000000002');
  await save(page);
}

/** All five parts of a started application, each on its page; it ends on Home. */
async function fillIn(page: Page): Promise<void> {
  await page.goto('/application/business');
  await fillBusiness(page);
  await expectSaid(page, 'Business still needs its documents.');
  const pan = page.getByRole('group', { name: 'Copy of the PAN card' });
  await give(pan, pdf('pan-card.pdf'));
  await expect(added(pan)).toBeVisible();

  await page.goto('/application/brand');
  await fillBrand(page);
  const proof = page.getByRole('group', { name: 'One to three files' });
  await give(proof, pdf('trademark.pdf'));
  await expect(added(proof)).toBeVisible();

  await page.goto('/application/gst');
  await page.getByRole('button', { name: 'Make a dummy GSTIN of Maharashtra' }).click();
  await expect(page.getByLabel('GSTIN of Maharashtra', { exact: true })).toHaveValue(/^27DUMMY/);
  await save(page);
  await expectSaid(page, 'GST still needs its documents.');
  // A real picture this time: media makes it ready before it is added.
  const certificate = page.getByRole('group', { name: 'GST certificate of Maharashtra' });
  await give(certificate, {
    name: 'certificate.png',
    mimeType: 'image/png',
    buffer: await page.screenshot(),
  });
  await expect(added(certificate, /^(PNG|WebP|JPEG), /)).toBeVisible({
    timeout: 30_000,
  });

  await page.goto('/application/contacts');
  await fillContacts(page);
  await expectSaid(page, 'Contacts for customers is done.');

  await page.goto('/application/agreement');
  await expect(cardOf(page, 'Seller agreement').getByText('DUMMY', { exact: true })).toBeVisible();
  const agree = cardOf(page, 'Do you agree?');
  const ticks = agree.getByRole('checkbox');
  await expect(ticks).toHaveCount(2);
  for (const tick of await ticks.all()) await expect(tick).not.toBeChecked();
  for (const label of await agree.locator('label').all()) await label.click();
  await agree.getByRole('button', { name: 'Agree', exact: true }).click();
  await expect(page.getByText(/^You agreed to version/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('5 of 5 parts done')).toBeVisible();
}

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

test('sent back shows only what is wrong; put right, it is sent again and approved', async ({
  page,
}) => {
  await agreeAndStart(page);
  await fillIn(page);
  await page.getByRole('link', { name: 'Review and send' }).click();
  await page.getByRole('button', { name: 'Send my application' }).click();
  await expect(cardOf(page, 'Your application is with Seller Ops')).toBeVisible();

  const note = 'The proof is of another brand.';
  const problems = [{ section: 'brand', reason: 'documentWrong', note }];
  await answerApplicationOf(email, { result: 'rejected', problems });
  await page.reload();
  const back = cardOf(page, 'Your application needs a change');
  await expect(back.getByRole('listitem')).toHaveCount(1);
  await expect(back).toContainText('This is not the document that was asked for.');
  await expect(back).toContainText(note);
  await expect(page.getByRole('main')).not.toContainText('ffffff');
  await partOf(page, 'brand').click();
  await expect(page.getByText(/^From Seller Ops, /)).toBeVisible();
  const proof = page.getByRole('group', { name: 'One to three files' });
  await give(proof, pdf('right-proof.pdf'));
  await expect(added(proof, /^2\. PDF, /)).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Review and send again' }).click();
  await page.getByRole('button', { name: 'Send my application' }).click();
  await expect(cardOf(page, 'Your application is with Seller Ops')).toBeVisible();

  await answerApplicationOf(email, { result: 'approved' });
  await page.reload();
  await expect(cardOf(page, 'You are approved')).toContainText('Lotus E2E');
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
