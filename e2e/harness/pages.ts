// The check of an app's pages: axe in every theme, reflow, focus and reduced motion. It loads each
// page six times, and each load calls `/wake`, which the gateway takes 30 times a minute from a
// network (SR-089). That count is in the gateway's memory, so `clearRateLimits` does not empty it:
// past it an app stays on "Starting up", and so would the check, which finds nothing wrong there.
import { checkPlayground } from '@beautinique/frontend-test-utils/browser';
import { expect, type APIResponse, type Page } from '@playwright/test';

import { GATEWAY_ORIGIN } from './setup.ts';

/** The rest of the minute whose count an earlier test used up, and the app's next try after it. */
const AWAKE_WITHIN_MS = 75_000;

/** The page itself: its heading is there, and no part of it still loads. */
async function showsPage(page: Page, heading: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

/**
 * Every problem of the pages, each with its path; an empty list means they passed. `headings` has
 * each path with the `h1` it shows: a spinner, a sign-in or "Not found" in its place fails. The
 * gateway answers the first `/wake`, and that answer is given again to each later load.
 */
export async function checkPages(
  page: Page,
  headings: Readonly<Record<string, string>>,
): Promise<string[]> {
  let awake: APIResponse | undefined;
  await page.route(`${GATEWAY_ORIGIN}/wake`, async (route) => {
    const answer = awake ?? (await route.fetch());
    if (answer.ok()) awake = answer;
    await route.fulfill({ response: answer });
  });
  const problems: string[] = [];
  for (const [path, heading] of Object.entries(headings)) {
    if (awake === undefined) {
      await page.goto(path);
      await expect.poll(() => awake?.status(), { timeout: AWAKE_WITHIN_MS }).toBe(204);
    }
    const ready = (loaded: Page) => showsPage(loaded, heading);
    for (const problem of await checkPlayground(page, path, { ready })) {
      problems.push(`${path}: ${problem}`);
    }
  }
  return problems;
}
