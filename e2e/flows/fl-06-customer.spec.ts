// FL-6 on the customer's side (docs/FLOWS.md, D-538 rule 6, D-542): a pincode that is served says its
// delivery day, its fee and how to pay; one that is not is unavailable; one in two states asks which;
// and a sub-district turned off is unavailable from the next check. No sign-in in any of it. Then the
// check pressed before its code is here, a phone's tabs and sheet, what Vercel adds to every answer,
// and the store's pages in 4 themes.
import { inspectCutOff } from '@beautinique/frontend-test-utils/browser';
import { devices, expect, test, type Page } from '@playwright/test';

import { promiseLine } from '../../frontend/customer/src/delivery-words.ts';
import {
  DEFAULT_DELIVERY_TERMS,
  DEFAULT_STATE_HOLIDAYS,
  deliveryPromise,
} from '../../packages/shared/contracts/src/index.ts';
import { checkPages, clientErrorsOf, expectNoFraming } from '../harness/pages.ts';
import { clearRateLimits } from '../harness/rate-limits.ts';
import {
  BORDER_PINCODE,
  GOA_PINCODE,
  closeAllAreas,
  closeTheStore,
  openTheStore,
} from '../harness/seed-areas.ts';
import { GATEWAY_ORIGIN } from '../harness/setup.ts';

test.describe.configure({ mode: 'serial' });

test.beforeAll(openTheStore);
test.afterAll(closeTheStore);
test.beforeEach(async () => {
  await clearRateLimits();
});

async function check(page: Page, pincode: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Pincode' }).fill(pincode);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
}

const answerOf = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });

/** The day of an order placed now in Maharashtra, whose settings are the first ones (D-538 rule 4). */
function firstPromise(): string {
  const now = new Date();
  const holidays = [...DEFAULT_DELIVERY_TERMS.holidays, ...(DEFAULT_STATE_HOLIDAYS.get(27) ?? [])];
  const promise = deliveryPromise({ ...DEFAULT_DELIVERY_TERMS, holidays }, now);
  if (promise === null) throw new Error('The first settings have a delivery day');
  const { deliveryDay, orderBefore } = promise;
  return promiseLine({ deliveryDay, orderBefore: orderBefore.toISOString() }, now).title;
}

test('AC-CUSTOMER-5, AC-LOGISTICS-12: a served pincode has its delivery day, its fee and how to pay', async ({
  page,
}) => {
  const seen: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') seen.push(message.text());
  });
  const clientErrors = clientErrorsOf(page);
  await page.goto('/');
  await expect(page).toHaveTitle('Home · Beautinique');
  await check(page, '411001');
  await expect(answerOf(page, 'We deliver to 411001')).toBeVisible();
  const main = page.getByRole('main');
  await expect(main).toContainText('Haveli, Pune, Maharashtra');
  await expect(main.getByText(firstPromise(), { exact: true })).toBeVisible();
  await expect(main.getByText(/^For an order placed before 2:00\spm /)).toBeVisible();
  await expect(main).toContainText('₹49 for delivery');
  await expect(main).toContainText('Free on orders of ₹499 or more');
  await expect(main.getByText('Pay on delivery', { exact: true })).toBeVisible();

  // On every page, and only in this tab's memory: nothing is written on the device (SR-027).
  await page.getByRole('link', { name: 'Cart' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your cart is empty' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delivery to 411001, Pune' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  expect(await page.context().cookies()).toEqual([]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Check delivery' })).toBeVisible();
  // The CSP blocked nothing, and nothing failed.
  expect(seen).toEqual([]);
  expect(clientErrors).toEqual([]);
});

test('AC-LOGISTICS-1: a pincode that is not served, one in two states, and one that is no pincode', async ({
  page,
}) => {
  await page.goto('/');
  await check(page, GOA_PINCODE);
  await expect(answerOf(page, `We don't deliver to ${GOA_PINCODE} yet`)).toBeVisible();
  await expect(page.getByRole('main').getByText('Unavailable', { exact: true })).toBeVisible();

  await check(page, BORDER_PINCODE);
  const states = page.getByRole('radiogroup', { name: 'Which state is your address in?' });
  await expect(states).toBeVisible();
  await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveCount(0);
  await states.getByText('Goa', { exact: true }).click();
  await expect(answerOf(page, `We don't deliver to ${BORDER_PINCODE} yet`)).toBeVisible();
  await states.getByText('Maharashtra', { exact: true }).click();
  await expect(answerOf(page, `We deliver to ${BORDER_PINCODE}`)).toBeVisible();

  await check(page, '999999');
  await expect(page.getByText("We don't know the pincode 999999")).toBeVisible();
});

test('on a phone with text twice as large, the answer is not cut off at a side (DS-8.11)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await check(page, '411001');
  await expect(answerOf(page, 'We deliver to 411001')).toBeVisible();
  // As the browser's own setting for larger text does it: every size of the design is in rem.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(inspectCutOff), `at ${String(width)} px`).toEqual([]);
  }
});

test('D-542: "Check" pressed before the code of the check is here waits for it', async ({
  page,
}) => {
  const held = Promise.withResolvers<undefined>();
  await page.route(/\/assets\/data-.*\.js$/, async (route) => {
    await held.promise;
    await route.continue();
  });
  await page.goto('/');
  await check(page, '411001');
  await expect(page.getByRole('button', { name: 'Check', exact: true })).toHaveAttribute(
    'data-pending',
    'true',
  );
  held.resolve(undefined);
  await expect(answerOf(page, 'We deliver to 411001')).toBeVisible();
});

test('on a phone: the tabs at the bottom, and the check in a sheet from any page', async ({
  browser,
}, info) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices['Pixel 7'];
  const phone = { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
  const context = await browser.newContext({
    ...phone,
    baseURL: info.project.use.baseURL ?? '',
  });
  const page = await context.newPage();
  await page.goto('/orders');
  const tabs = page.getByRole('navigation', { name: 'Tabs' });
  await expect(tabs.getByRole('link')).toHaveText(['Home', 'Orders', 'Cart', 'Account']);
  await expect(tabs.getByRole('link', { name: 'Orders' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Check delivery' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Where do you want it delivered?' });
  await sheet.getByRole('textbox', { name: 'Pincode' }).fill('411001');
  await sheet.getByRole('button', { name: 'Check', exact: true }).tap();
  await expect(
    sheet.getByRole('heading', { level: 3, name: 'We deliver to 411001' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Home' }).tap();
  // Home shows the answer that was asked for in the sheet.
  await expect(answerOf(page, 'We deliver to 411001')).toBeVisible();
  await context.close();
});

test("Vercel's headers on every answer, no search engine yet, and no way round the app", async ({
  page,
  request,
}, info) => {
  const headers = (await request.get('/cart')).headers();
  expect(headers['content-security-policy']).toContain(
    `connect-src 'self' ${GATEWAY_ORIGIN}/wake;`,
  );
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  // Till the store has products (D-542 rule 5).
  expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  expect(await (await request.get('/.well-known/security.txt')).text()).toContain('Contact: ');

  // Straight to the gateway is refused (SR-002); through the app, only with the app's own header.
  const path = '/api/v1/logistics/pincodes/411001';
  expect((await request.get(`${GATEWAY_ORIGIN}${path}`)).status()).toBe(403);
  const asked = page.waitForRequest((sent) => new URL(sent.url()).pathname === path);
  await page.goto('/');
  await check(page, '411001');
  const sent = await (await asked).allHeaders();
  const version = { 'x-app-version': sent['x-app-version'] ?? '' };
  const app = { 'x-beautinique-app': sent['x-beautinique-app'] ?? '' };
  expect((await request.get(path, { headers: version })).status()).toBe(403);
  expect((await request.get(path, { headers: { ...version, ...app } })).status()).toBe(200);

  await expectNoFraming(page, `${info.project.use.baseURL ?? ''}/`);
});

test('every page passes axe in 4 themes, reflow, focus and reduced motion', async ({ page }) => {
  expect(
    await checkPages(page, {
      '/': 'Do we deliver to you?',
      '/orders': 'No orders yet',
      '/cart': 'Your cart is empty',
      '/account': 'Accounts are not open yet',
      '/credits': 'Credits',
    }),
  ).toEqual([]);
});

// Last: the store is closed after it.
test('AC-LOGISTICS-1: a sub-district turned off is unavailable from the next check', async ({
  page,
}) => {
  await page.goto('/');
  await check(page, '411001');
  await expect(answerOf(page, 'We deliver to 411001')).toBeVisible();
  await closeAllAreas();
  await check(page, '411001');
  await expect(answerOf(page, "We don't deliver to 411001 yet")).toBeVisible();
  await expect(page.getByText(/for delivery/)).toHaveCount(0);
});
