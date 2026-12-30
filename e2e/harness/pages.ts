// The check of an app's pages: axe in every theme, reflow, focus and reduced motion. It loads each
// page six times, and each load calls `/wake`, which the gateway takes 30 times a minute from a
// network (SR-089). That count is in the gateway's memory, so `clearRateLimits` does not empty it:
// past it an app stays on "Starting up", and so would the check, which finds nothing wrong there.
import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, type APIResponse, type Page, type Request } from '@playwright/test';

import { clearRateLimits } from './rate-limits.ts';
import { GATEWAY_ORIGIN } from './setup.ts';

/** The rest of the minute whose count an earlier test used up, and the app's next try after it. */
const AWAKE_WITHIN_MS = 75_000;
const WAKE_URL = `${GATEWAY_ORIGIN}/wake`;

/**
 * Room for all the page loads of a flow: the gateway answers one `/wake` of the app at `origin`,
 * once the minute that earlier tests used up is over, and that answer is given to every load of the
 * test, in each of its tabs. Without it the 31st load of a minute stays on "Starting up" for longer
 * than a check waits, on whichever page that happens to be.
 */
export async function wakeOnce(page: Page, origin: string): Promise<void> {
  const ask = () => page.request.get(WAKE_URL, { headers: { origin } });
  let awake = await ask();
  const status = async () => {
    if (!awake.ok()) awake = await ask();
    return awake.status();
  };
  await expect.poll(status, { timeout: AWAKE_WITHIN_MS }).toBe(204);
  await page.context().route(WAKE_URL, (route) => route.fulfill({ response: awake }));
}

/** The page itself: its heading is there, and no part of it still loads. */
async function showsPage(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/**
 * What the app tells the server went wrong in the browser from here on (SR-099): an error, or a
 * resource the CSP blocked. The browser's console does not show every block, such as a caught try of
 * `eval`, so a check of the console alone misses it.
 */
export function clientErrorsOf(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request: Request) => {
    if (new URL(request.url()).pathname !== '/api/v1/logs/client-errors') return;
    const { type, message } = request.postDataJSON() as { type: string; message: string };
    seen.push(`${type}: ${message}`);
  });
  return seen;
}

/**
 * What the CSP blocks on the page from here on, whether or not the app tells of it, such as on the
 * pages before a sign-in. The list is here and not on `window`: each page that is opened has a
 * `window` of its own, so a list there forgets the pages before.
 */
export async function cspBlocksOf(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.exposeFunction('tellCspBlock', (block: string) => {
    seen.push(block);
  });
  await page.addInitScript(() => {
    const { tellCspBlock } = window as unknown as { tellCspBlock: (block: string) => void };
    window.addEventListener('securitypolicyviolation', (event) => {
      tellCspBlock(`${location.pathname}: ${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return seen;
}

/**
 * A page of the app in a frame of another page: the browser refuses it and has its own error page
 * there. Only that says so: a frame with no heading in it may just not have loaded yet.
 */
export async function expectNoFraming(page: Page, url: string): Promise<void> {
  await page.setContent(`<iframe title="app" src="${url}"></iframe>`);
  await expect.poll(() => page.frames()[1]?.url()).toBe('chrome-error://chromewebdata/');
}

/**
 * Every problem of the pages, each with its path; an empty list means they passed. `headings` has
 * each path with the `h1` it shows: a spinner, a sign-in or "Not found" in its place fails. The
 * gateway answers the first `/wake`, and that answer is given again to each later load. Each page
 * starts from no counts of the rate limits: Master's twelve pages, six loads of each, are more reads
 * than an account has in a minute (SR-008), and past them an app has no page to check.
 */
export async function checkPages(
  page: Page,
  headings: Readonly<Record<string, string>>,
): Promise<string[]> {
  let awake: APIResponse | undefined;
  await page.route(WAKE_URL, async (route) => {
    const answer = awake ?? (await route.fetch());
    if (answer.ok()) awake = answer;
    await route.fulfill({ response: answer });
  });
  const clientErrors = clientErrorsOf(page);
  const problems: string[] = [];
  for (const [path, heading] of Object.entries(headings)) {
    await clearRateLimits();
    if (awake === undefined) {
      await page.goto(path);
      await expect.poll(() => awake?.status(), { timeout: AWAKE_WITHIN_MS }).toBe(204);
    }
    const ready = (loaded: Page) => showsPage(loaded, heading);
    for (const problem of await checkPlayground(page, path, { ready })) {
      problems.push(`${path}: ${problem}`);
    }
    for (const error of clientErrors.splice(0)) {
      problems.push(`${path}: the app reported ${error}`);
    }
  }
  return problems;
}
