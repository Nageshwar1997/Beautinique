// FL-15's answer of Seller Ops (docs/FLOWS.md, AC-ADMIN-2, D-553), in Seller's, Admin's and Master's
// own builds on the real services. Master gives two people the whole country; the Executive looks at
// an application and sends it back, the seller appeals, and the Lead, who alone answers an appeal,
// keeps the answer; put right, it is approved. Then the store is there, with the news of each answer
// in the seller's inbox, and one more state is added to it. Master only reads.
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import {
  added,
  agreeAndStart,
  cardOf,
  fillIn,
  give,
  heading,
  partOf,
  pdf,
  PDF,
  sendIt,
} from '../harness/application.ts';
import { clearInboxOf } from '../harness/inbox.ts';
import { acceptInvite, allowEmails, expectFitsPhones, openStaffTab } from '../harness/invited.ts';
import { checkPages, clientErrorsOf, wakeOnce } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import { clearApplicationOf } from '../harness/seed-applications.ts';
import {
  closeAllAreas,
  openWarehouseInGoa,
  removeWarehouseInGoa,
  seedPuneWithWarehouse,
} from '../harness/seed-areas.ts';
import { APP_PORTS, STORAGE_URL } from '../harness/setup.ts';
import { accountOf, authenticatorOf, openWithStepUp, signIn } from '../harness/staff.ts';

const { email } = accountOf('seller');
const SHOP = 'Asha Beauty Private Limited';
// Two people: emails that only differ after a `+` are one person's, who cannot answer the appeal of
// their own rejection from the other account (SR-038, D-553 rule 11).
const EXECUTIVE = {
  name: 'Isha Nair',
  email: 'seller-ops-executive@example.org',
  password: 'walnut river candle market',
};
/** The answers that the seller's inbox has in the end (D-553 rule 8). */
const NEWS = [
  'Your application is approved',
  'Your appeal was read, and the answer stays',
  'Your application needs a change',
];
const LEAD = {
  name: 'Omkar Joshi',
  email: 'seller-ops-lead@example.org',
  password: 'granite orchid ferry summit',
};

// The flow has minutes for its many steps: one that finds nothing ends it at once all the same.
test.use({ actionTimeout: 30_000 });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'seller', 'It is about the application of a seller.');
  await wakeOnce(page, info.project.use.baseURL ?? '');
  await clearRateLimits();
  await clearApplicationOf(email);
  await seedPuneWithWarehouse();
});

test.afterEach(async () => {
  if (test.info().project.name !== 'seller') return;
  await removeWarehouseInGoa();
  await closeAllAreas();
});

const originOf = (app: string) => `http://127.0.0.1:${String(APP_PORTS[app])}`;

/** Master signs in on a device of their own, and gives both the whole country (D-553 rule 1). */
async function inviteSellerOps(browser: Browser): Promise<Page> {
  for (const { email: of } of [EXECUTIVE, LEAD]) await clearInboxOf(of);
  const context = await browser.newContext({
    baseURL: originOf('master'),
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await wakeOnce(page, originOf('master'));
  const codes = authenticatorOf('master');
  await signIn(page, 'master', codes);
  await openWithStepUp(page, codes);
  await allowEmails(page, EXECUTIVE.email, LEAD.email);
  await openStaffTab(page, 'Invites');
  const form = page.getByRole('form', { name: 'Invite someone' });
  for (const [person, role] of [
    [EXECUTIVE, 'Seller Ops Executive'],
    [LEAD, 'Seller Ops Lead'],
  ] as const) {
    await form.getByRole('textbox', { name: /^Name/ }).fill(person.name);
    await form.getByRole('textbox', { name: /^Email/ }).fill(person.email);
    await form.getByRole('button', { name: /Role/ }).click();
    await page.getByRole('option', { name: role }).click();
    // Nothing to choose of a place.
    await expect(form.getByRole('combobox', { name: /^State/ })).toHaveCount(0);
    await form.getByRole('button', { name: 'Send the invite' }).click();
    await expect(page.getByRole('region', { name: person.name })).toContainText(
      `${role}, All of India`,
    );
  }
  return page;
}

/** Opens a tab of the Sellers page, as it is now. */
async function openTab(page: Page, name: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /^Sellers/ })
    .click();
  await heading(page, 'Sellers');
  await page
    .getByRole('navigation', { name: 'Sellers' })
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click();
  await page.getByRole('button', { name: 'Refresh' }).click();
}
const rowOf = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: new RegExp(`^${SHOP}`) });

async function lookAt(page: Page, part: string, how: string): Promise<void> {
  await page
    .getByRole('radiogroup', { name: `How does ${part} look?` })
    .getByText(how, { exact: true })
    .click();
}

/** The bell with that many: news comes a moment after its answer, and the bell reads once a minute. */
async function expectNews(page: Page, unread: number): Promise<Locator> {
  const bell = page.getByRole('button', { name: `Inbox, ${String(unread)} unread` });
  await expect(async () => {
    await page.reload();
    await expect(bell).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  return bell;
}

test('AC-ADMIN-2, D-553: sent back, appealed, put right and approved, then one more state', async ({
  page,
  browser,
}) => {
  // Three people set up or use an authenticator, and no code of one is given twice.
  test.setTimeout(600_000);
  const clientErrors = clientErrorsOf(page);
  const master = await inviteSellerOps(browser);

  // Seller Ops comes to the list at once: it is their first page (D-553 rule 5).
  const executive = await acceptInvite(browser, 'admin', EXECUTIVE);
  await heading(executive.page, 'Sellers');
  await wakeOnce(executive.page, originOf('admin'));
  await expect(executive.page.getByText('No application waits.')).toBeVisible();

  await agreeAndStart(page);
  await fillIn(page);
  await sendIt(page, 'Review and send');

  // The Executive reads it, and opens a document: for five minutes, straight from the storage.
  await openTab(executive.page, 'To check');
  await rowOf(executive.page).click();
  await heading(executive.page, SHOP);
  await expectFitsPhones(executive.page);
  const pan = cardOf(executive.page, 'Business');
  await pan.getByRole('button', { name: /^Download/ }).click();
  const href = await pan.getByRole('link', { name: /^Open/ }).getAttribute('href');
  expect(href).toContain(STORAGE_URL);
  const file = await executive.page.request.get(href ?? '');
  expect(file.headers()['content-disposition']).toMatch(/^attachment/);
  expect((await file.body()).equals(PDF)).toBe(true);

  // Every part first, and only then the answer.
  const sendBack = executive.page.getByRole('button', { name: 'Send it back' });
  await lookAt(executive.page, 'Business', 'Looks right');
  await lookAt(executive.page, 'Brand', 'Needs a change');
  await expect(sendBack).toBeDisabled();
  await lookAt(executive.page, 'GST', 'Looks right');
  await lookAt(executive.page, 'Contacts for customers', 'Looks right');
  await executive.page.getByRole('button', { name: /What is wrong/ }).click();
  const reason = 'The proof does not show your right to sell this brand.';
  await executive.page.getByRole('option', { name: reason }).click();
  const note = 'The proof is of another brand.';
  await executive.page.getByRole('textbox', { name: /Note to the seller/ }).fill(note);
  await sendBack.click();
  await executive.page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Send it back' })
    .click();
  await expect(cardOf(executive.page, 'Your answer is given')).toBeVisible();

  // The seller sees what is wrong, with the bell of the inbox, and appeals once.
  await page.reload();
  const back = cardOf(page, 'Your application needs a change');
  await expect(back.getByRole('listitem')).toHaveCount(1);
  await expect(back).toContainText(reason);
  await expect(back).toContainText(note);
  // Nobody of the staff is named (D-552 rule 11).
  await expect(page.getByRole('main')).not.toContainText(EXECUTIVE.name);
  await expectNews(page, 1);
  await back.getByRole('button', { name: 'Appeal' }).click();
  const why = 'The brand on it is our old name for the same one.';
  await page.getByRole('textbox', { name: /Why the answer is wrong/ }).fill(why);
  await page.getByRole('button', { name: 'Send my appeal' }).click();
  await expect(cardOf(page, 'Your appeal is with Seller Ops')).toContainText(why);
  await page.goto('/application/brand');
  await expect(page.getByText(/take the appeal back on the Home page/)).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);

  // It is for the Lead: the Executive reads it, with no button (AC-ADMIN-2).
  await openTab(executive.page, 'Appeals');
  await rowOf(executive.page).click();
  await expect(executive.page.getByText('The Seller Ops Lead answers this')).toBeVisible();
  await expect(executive.page.getByText(why)).toBeVisible();
  await expect(executive.page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  const lead = await acceptInvite(browser, 'admin', LEAD);
  await heading(lead.page, 'Sellers');
  await wakeOnce(lead.page, originOf('admin'));
  await openTab(lead.page, 'Appeals');
  await rowOf(lead.page).click();
  await expect(cardOf(lead.page, 'The seller’s appeal')).toContainText(why);
  await expectFitsPhones(lead.page);
  await lead.page.getByRole('button', { name: 'Keep the answer' }).click();
  const stays = 'Add a proof that both names are one brand.';
  const dialog = lead.page.getByRole('dialog', { name: 'Keep the answer?' });
  await dialog.getByRole('textbox', { name: /Why the answer stays/ }).fill(stays);
  await dialog.getByRole('button', { name: 'Keep the answer' }).click();
  await expect(cardOf(lead.page, 'Your answer is given')).toBeVisible();

  // The form is open again, and there is no second appeal.
  await page.goto('/');
  await expect(back).toContainText(stays);
  await expect(back.getByRole('button', { name: 'Appeal' })).toHaveCount(0);
  await partOf(page, 'brand').click();
  await expect(page.getByText(/^From Seller Ops, /)).toBeVisible();
  const proof = page.getByRole('group', { name: 'One to three files' });
  await give(proof, pdf('right-proof.pdf'));
  await expect(added(proof, /^2\. PDF, /)).toBeVisible();
  await page.goto('/');
  await sendIt(page, 'Review and send again');

  await openTab(executive.page, 'To check');
  await rowOf(executive.page).click();
  for (const part of ['Business', 'Brand', 'GST', 'Contacts for customers']) {
    await lookAt(executive.page, part, 'Looks right');
  }
  await executive.page.getByRole('button', { name: 'Approve' }).click();
  await executive.page
    .getByRole('alertdialog', { name: `Approve ${SHOP}?` })
    .getByRole('button', { name: 'Approve' })
    .click();
  await expect(cardOf(executive.page, 'Your answer is given')).toBeVisible();

  // Approved: the store comes by itself, as soon as the seller has the role of its owner (rule 7).
  await page.reload();
  await expect(cardOf(page, 'You are approved')).toContainText('Lotus E2E');
  const store = cardOf(page, 'Your store');
  // Until then the page asks again every 5 seconds.
  await expect(store).toContainText(SHOP, { timeout: 20_000 });
  await expect(store).toContainText('GSTIN of Maharashtra');
  await (await expectNews(page, 3)).click();
  await heading(page, 'Inbox');
  for (const title of NEWS) {
    await expect(page.getByRole('button', { name: new RegExp(`^${title}`) })).toBeVisible();
  }

  // A warehouse opens in Goa: the seller adds the state, and Seller Ops approves it (rule 10).
  await openWarehouseInGoa();
  await page.goto('/');
  await cardOf(page, 'Sell from more states').getByRole('link', { name: /^Goa/ }).click();
  await heading(page, 'Goa');
  await page.getByRole('button', { name: 'Make a dummy GSTIN of Goa' }).click();
  const certificate = page.getByRole('group', { name: 'GST certificate of Goa' });
  await give(certificate, pdf('goa.pdf'));
  await expect(added(certificate)).toBeVisible();
  await expectFitsPhones(page);
  await page.getByRole('button', { name: 'Send to Seller Ops' }).click();
  await expect(cardOf(page, 'It is with Seller Ops')).toBeVisible();
  await openTab(executive.page, 'New states');
  await executive.page.getByRole('button', { name: /^Approve .*Goa/ }).click();
  await executive.page
    .getByRole('alertdialog', { name: `Add Goa to ${SHOP}?` })
    .getByRole('button', { name: 'Approve' })
    .click();
  await expect(executive.page.getByText('No new state waits.')).toBeVisible();
  await page.reload();
  await expect(cardOf(page, 'You sell from Goa')).toBeVisible();

  // Master reads it all, and opens and answers nothing (D-552 rule 11, D-553 rule 4).
  await openTab(master, 'Approved');
  await rowOf(master).click();
  await expect(master.getByText('Only to read')).toBeVisible();
  await expect(added(cardOf(master, 'Business'))).toBeVisible();
  await expect(master.getByRole('button', { name: /^(Download|View|Approve)/ })).toHaveCount(0);

  expect(clientErrors).toEqual([]);
  // Each page once more, with something on it.
  const filled = { '/': 'Welcome', '/inbox': 'Inbox', '/states/30': 'Goa' };
  expect(await checkPages(page, filled)).toEqual([]);
  for (const staff of [master, executive.page, lead.page]) await staff.context().close();
});
