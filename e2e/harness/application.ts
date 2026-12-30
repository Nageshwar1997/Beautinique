// What a seller does with the application to sell in FL-15's flows (docs/FLOWS.md, D-552): it is
// started, filled in with fake values and fake files, and sent.
import { expect, type Locator, type Page } from '@playwright/test';

export const heading = (page: Page, name: string) =>
  expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
export const cardOf = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true }).click();
/** The toast of a save: its words are in the page once more, for a screen reader. */
export const expectSaid = (page: Page, words: string) =>
  expect(page.getByText(words, { exact: true }).first()).toBeVisible();
/** A file that is on the application, by its type: its name is not kept. */
export const added = (field: Locator, words: string | RegExp = /^PDF, /) =>
  field.getByText(words).first();
/** The row of a part in the checklist on Home. */
export const partOf = (page: Page, path: string) =>
  page.getByRole('main').locator(`a[href="/application/${path}"]`);

/** A PDF of one empty page: fake, as every document of the demo is. */
export const PDF = Buffer.from(
  [
    '%PDF-1.4',
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj',
    'trailer<</Root 1 0 R>>',
    '%%EOF',
  ].join('\n'),
);
export const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: PDF });

/** Gives a field of documents a file, as the picker of the browser does. */
export const give = (field: Locator, file: { name: string; mimeType: string; buffer: Buffer }) =>
  field.locator('input[type="file"]').setInputFiles(file);

export async function agreeAndStart(page: Page): Promise<void> {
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

export async function fillBrand(page: Page, name = 'Lotus E2E'): Promise<void> {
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
export async function fillIn(page: Page): Promise<void> {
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

/** Sends an application that is filled in, from its last page. */
export async function sendIt(page: Page, link: string): Promise<void> {
  await page.getByRole('link', { name: link, exact: true }).click();
  await page.getByRole('button', { name: 'Send my application' }).click();
  await expect(cardOf(page, 'Your application is with Seller Ops')).toBeVisible();
}
