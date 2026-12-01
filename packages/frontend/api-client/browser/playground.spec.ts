import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, test, type Page } from '@playwright/test';

// AC-FRONTEND-KIT-1, RT-27, RT-28, DS-4.12: the playground page itself.
test('the client page passes axe, reflow, focus and reduced motion', async ({ page }) => {
  expect(await checkPlayground(page, '/')).toEqual([]);
});

// AC-FRONTEND-KIT-7 and 8 in a real browser, so axios runs its XHR path.
async function run(page: Page, title: string): Promise<string> {
  await page.getByRole('button', { name: `Run: ${title}` }).click();
  const result = page.getByRole('status', { name: `Result: ${title}` });
  await expect(result).toContainText('Tries', { timeout: 20_000 });
  return result.innerText();
}

test.describe('every way a call can go', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('an answer, with the headers of the app (SR-030, §5 rule 5)', async ({ page }) => {
    const text = await run(page, 'Answers at once');
    expect(text).toContain('Here is the answer.');
    expect(text).toMatch(/Tries\s+1/);
    expect(text).toContain('X-Beautinique-App: customer, X-App-Version: 1.4.0');
  });

  test('a busy GET is tried again and then answers (§5 rule 11)', async ({ page }) => {
    const text = await run(page, 'Busy once');
    expect(text).toContain('Answered on the second try.');
    expect(text).toMatch(/Tries\s+2/);
  });

  test('an always busy GET is tried three times, then the screen gets "unavailable"', async ({
    page,
  }) => {
    const text = await run(page, 'Always busy');
    expect(text).toMatch(/Tries\s+3/);
    expect(text).toContain('unavailable: The service is busy.');
    expect(text).toContain('req_demo_service_unavailable');
    expect(text).toMatch(/Try again\s+shown/);
  });

  test('an expired session is refreshed once and the call answers (SR-028)', async ({ page }) => {
    const text = await run(page, 'Session expired');
    expect(text).toContain('Answered after the refresh.');
    expect(text).toMatch(/Refreshes\s+1/);
    expect(text).toMatch(/Tries\s+2/);
  });

  test('a 429 is not tried again and gives its countdown (DS-6.6)', async ({ page }) => {
    const text = await run(page, 'Too many requests');
    expect(text).toContain('rate-limited');
    expect(text).toMatch(/Wait\s+30 s/);
    expect(text).toMatch(/Tries\s+1/);
  });

  test('a 426 tells the app once', async ({ page }) => {
    await run(page, 'App too old');
    await run(page, 'App too old');
    const notices = page.getByRole('status', { name: 'Notices' });
    await expect(notices.getByText('A new version is available.')).toHaveCount(1);
  });

  test('a slow call times out three times, then the screen gets "timeout" (RT-47)', async ({
    page,
  }) => {
    const text = await run(page, 'Too slow');
    expect(text).toContain('timeout: The server took too long to answer.');
    expect(text).toMatch(/Tries\s+3/);
  });

  test('a dropped connection is "offline"', async ({ page }) => {
    const text = await run(page, 'Connection drops');
    expect(text).toContain("offline: The server can't be reached.");
  });

  test('a proxy page never reaches the screen as text (RT-47)', async ({ page }) => {
    const text = await run(page, 'Proxy error page');
    expect(text).toContain('unknown: The server answered with something unexpected.');
    expect(text).not.toContain('Bad Gateway');
  });

  test('a 400 gives the message of its field, and no "Try again"', async ({ page }) => {
    const text = await run(page, 'Form not valid');
    expect(text).toContain('validation: The request is not valid.');
    expect(text).toContain('note must not be empty.');
    expect(text).toMatch(/Try again\s+not shown/);
  });

  test('an order busy once is sent again with the same key (§5 rule 10)', async ({ page }) => {
    const text = await run(page, 'Order busy once');
    expect(text).toContain('Order placed once, with the same key.');
    expect(text).toMatch(/Tries\s+2/);
    expect(text).toMatch(/Key\s+the same on every try/);
  });
});
