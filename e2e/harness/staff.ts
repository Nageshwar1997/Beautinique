// A person's side of the E2E of the dashboard apps (FL-3, FL-15): the first Master by the owner's
// command, an authenticator app that gives the codes the person would type, and the run's one session
// of each app's account. The seller makes their own account (D-551).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { totpCode, totpStep } from '@beautinique/backend-crypto';
import { expect, type Page } from '@playwright/test';

import { APP_PORTS, ROOT } from './setup.ts';

/** Each dashboard app's name, as its pages say it. An app not here has no sign-in in the run. */
export const APP_NAMES: Readonly<Record<string, string>> = Object.freeze({
  master: 'Master',
  admin: 'Admin',
  'super-admin': 'Super Admin',
  'support-desk': 'Support Desk',
  seller: 'Seller',
});

/** The heading of each app's first page, up once the sign-in is done. */
export const FIRST_PAGES: Readonly<Record<string, string>> = Object.freeze({
  master: 'Ops',
  admin: 'Choose a sub-district',
  'super-admin': 'Choose a district',
  'support-desk': 'Welcome',
  seller: 'Welcome',
});

/** The email's field on an app's sign-in pages: a seller's email is no work email (D-551). */
export const emailLabelOf = (app: string): string => (app === 'seller' ? 'Email' : 'Work email');

/** The app's first page heading, or an error that names the app with none. */
export function firstPageOf(app: string): string {
  const heading = FIRST_PAGES[app];
  if (heading === undefined) throw new Error(`No first page for the app ${app}.`);
  return heading;
}

/** Each app's one account of the run, made by its setup project: TEST values only. */
export const ACCOUNTS: Readonly<Record<string, { email: string; password: string }>> =
  Object.freeze({
    master: { email: 'owner@example.com', password: 'copper willow harbour dawn' },
    seller: { email: 'seller@example.com', password: 'velvet lantern meadow brick' },
  });

/**
 * The app whose account another app signs in with: the owner's Master account signs in to Admin,
 * Super Admin (D-527) and Support Desk (D-550), so their setups run after Master's and share its
 * authenticator.
 */
export const ACCOUNT_APPS: Readonly<Record<string, string>> = Object.freeze({
  admin: 'master',
  'super-admin': 'master',
  'support-desk': 'master',
});

/** The app whose account `app` signs in with: its own, or the one `ACCOUNT_APPS` names. */
export const accountAppOf = (app: string): string => ACCOUNT_APPS[app] ?? app;

/** The account of an app, or an error that names the app with none. */
export function accountOf(app: string): { email: string; password: string } {
  const account = ACCOUNTS[accountAppOf(app)];
  if (account === undefined) throw new Error(`No E2E account for the app ${app}.`);
  return account;
}

/** The app a page of the run is on, by its port. */
export function appOfPage(page: Page): string {
  const port = Number(new URL(page.url()).port);
  const app = Object.entries(APP_PORTS).find(([, appPort]) => appPort === port)?.[0];
  if (app === undefined) throw new Error(`No app of the run is at ${page.url()}.`);
  return app;
}

/**
 * What a run keeps between its projects, out of git: each app's session (Playwright's storage
 * state) and its authenticator (the secret and the last step a code was given for).
 */
const AUTH_DIR = join(ROOT, 'e2e', '.auth');

/** The session the app's setup signed in with: every test of the app starts in it. */
export const sessionFileOf = (app: string): string => join(AUTH_DIR, `${app}-session.json`);

/** One authenticator an account: two apps of one account never give the same code twice (SR-011). */
const authenticatorFileOf = (app: string): string =>
  join(AUTH_DIR, `${accountAppOf(app)}-authenticator.json`);

/** The first Master, by `seed-master.ts`: its setup code, which the command shows once. */
export function seedMaster(email: string): string {
  const output = execFileSync(process.execPath, ['e2e/harness/seed-master.ts', email], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const token = /^Setup code \(shown once\): (\S+)$/m.exec(output)?.[1];
  if (token === undefined) throw new Error(`No setup code in:\n${output}`);
  return token;
}

/** The longest a code takes from the authenticator to identity: typed, sent, checked. */
const CODE_IN_USE_MS = 10_000;

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

interface SavedAuthenticator {
  secret: string;
  /** The step of the last code given, or null before the first. */
  lastStep: number | null;
}

function readAuthenticator(app: string): SavedAuthenticator {
  return JSON.parse(readFileSync(authenticatorFileOf(app), 'utf8')) as SavedAuthenticator;
}

function writeAuthenticator(app: string, saved: SavedAuthenticator): void {
  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(authenticatorFileOf(app), JSON.stringify(saved));
}

/** The app's setup keeps the account's new secret, for every project of the run after it. */
export function saveAuthenticator(app: string, secret: string): void {
  writeAuthenticator(app, { secret, lastStep: null });
}

/** An authenticator app's codes. */
export interface Authenticator {
  next(): Promise<string>;
  wrong(): string;
}

/**
 * The person's authenticator app, one for the account in every file and project of the run: its
 * last step is read and written at each code. Identity takes a code of the step now, or one either
 * side, and never a step it already took (SR-011): so each code is of a step after the last one,
 * waiting for the clock when the next step is still too far ahead. A code of the step before now is
 * taken only till the step now ends, so it is given only while `CODE_IN_USE_MS` of that step is
 * left: a code typed and sent across a step's end is not refused.
 */
export function authenticatorOf(app: string): Authenticator {
  return {
    async next(): Promise<string> {
      const saved = readAuthenticator(app);
      // The oldest step identity still takes once the code is typed and sent.
      const oldest = totpStep(Date.now() + CODE_IN_USE_MS) - 1;
      const step = Math.max((saved.lastStep ?? Number.NEGATIVE_INFINITY) + 1, oldest);
      while (step > totpStep(Date.now()) + 1) await sleep(1_000);
      writeAuthenticator(app, { ...saved, lastStep: step });
      return totpCode(saved.secret, step);
    },
    /** A code no step near now has: a wrong code. */
    wrong(): string {
      const { secret } = readAuthenticator(app);
      const now = totpStep(Date.now());
      const near = new Set([-2, -1, 0, 1, 2].map((offset) => totpCode(secret, now + offset)));
      for (let offset = 10; ; offset += 1) {
        const code = totpCode(secret, now + offset);
        if (!near.has(code)) return code;
      }
    },
  };
}

/** Signs in to the app with its account's password and a code: done once its first page is up. */
export async function signIn(page: Page, app: string, codes: Authenticator): Promise<void> {
  const { email, password } = accountOf(app);
  await page.goto('/sign-in');
  await expect(
    page.getByRole('heading', { level: 1, name: `Sign in to ${APP_NAMES[app] ?? app}` }),
  ).toBeVisible();
  await page.getByLabel(emailLabelOf(app), { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Code from your authenticator app').fill(await codes.next());
  // Signed in only once the first page is up: a navigation before it would cut the sign-in's request.
  await expect(page.getByRole('heading', { level: 1, name: firstPageOf(app) })).toBeVisible();
}

/** The longest a test of big acts runs, with room: the step-up it starts with lasts it through. */
const STEP_UP_LEFT_MS = 2 * 60_000;

/**
 * Opens the app in the run's session with its step-up good for the whole test (SR-026, D-185), so
 * no big act of the test asks a code. The session's 5 minutes are shared by its tests: a fresh code
 * goes only when less than `STEP_UP_LEFT_MS` is left, to the route StepUpDialog sends it to, with
 * the headers the gateway checks (SR-030, SR-035) taken from the app's own read of the session.
 * The page is then loaded again: the app knows the step-up from that read. The dialog itself is
 * seen in a test that signs in by itself (Audit).
 */
export async function openWithStepUp(page: Page, codes: Authenticator): Promise<void> {
  const read = page.waitForResponse(
    (answer) =>
      new URL(answer.url()).pathname === '/api/v1/identity/me' &&
      answer.request().method() === 'GET' &&
      answer.ok(),
  );
  await page.goto('/');
  const answer = await read;
  const { stepUpUntil } = (await answer.json()) as { stepUpUntil: string | null };
  if (stepUpUntil !== null && Date.parse(stepUpUntil) - Date.now() >= STEP_UP_LEFT_MS) return;
  const sent = await answer.request().allHeaders();
  const stepped = await page.request.post('/api/v1/identity/step-up', {
    headers: {
      origin: new URL(page.url()).origin,
      'x-beautinique-app': sent['x-beautinique-app'] ?? '',
      'x-app-version': sent['x-app-version'] ?? '',
    },
    data: { code: await codes.next() },
  });
  expect(stepped.status(), await stepped.text()).toBe(200);
  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: firstPageOf(appOfPage(page)) }),
  ).toBeVisible();
}
