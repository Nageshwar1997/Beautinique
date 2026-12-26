import { ApiError } from '@beautinique/frontend-api-client';
import { signInPath } from '@beautinique/frontend-app-shell';
import { systemClock } from '@beautinique/shared-clock';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSessionEvents } from '../src/index.ts';
import { MINUTE, apiError, fails, renderApp, sessionOf, type App } from './harness.tsx';

// A sign-out holds even when the server did not answer it: the browser keeps a mark, with nothing of
// the person in it, until the server has (CR-28), and the next visit finishes the sign-out first.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
const open: App[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const app of open.splice(0)) app.events.close();
  localStorage.clear();
});

const NOT_YET = /You are not signed out yet: the server has not confirmed it/;
const noNetwork = () => new ApiError(0, 'NETWORK_ERROR', "The server can't be reached.", undefined);

function openApp(options: Parameters<typeof renderApp>[0] = {}) {
  const app = renderApp({
    ...options,
    replies: {
      currentSession: () => sessionOf(systemClock),
      signOut: () => undefined,
      ...options.replies,
    },
  });
  open.push(app);
  return app;
}

/** The page is closed and the app is opened again in the same browser. */
function openAgain(options: Parameters<typeof renderApp>[0] = {}) {
  cleanup();
  for (const app of open.splice(0)) app.events.close();
  return openApp(options);
}

async function pressSignOut(app: App) {
  await screen.findByRole('heading', { level: 1, name: 'Welcome' });
  await app.user.click(screen.getByRole('button', { name: 'Account' }));
  await app.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
}

describe('a sign-out the server did not answer', () => {
  it.each([
    ['no network', noNetwork()],
    ['a fault of the server', apiError(500, 'INTERNAL_ERROR', 'Something went wrong.')],
    ['a busy server', apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.')],
  ])('%s: sign-in says so in place of the form, and "Try again" finishes it', async (_, error) => {
    const app = openApp({ replies: { signOut: fails(error) } });
    await pressSignOut(app);
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    expect(app.where()).toBe('/sign-in');
    expect(screen.queryByLabelText('Work email')).not.toBeInTheDocument();
    // Still no answer: it says so again.
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    app.fake.reply('signOut', () => undefined);
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(screen.queryByText(NOT_YET)).not.toBeInTheDocument();
    expect(localStorage).toHaveLength(0);
  });

  it('goes by itself when the network is back', async () => {
    const app = openApp({ replies: { signOut: fails(noNetwork()) } });
    await pressSignOut(app);
    await screen.findByText(NOT_YET);
    app.fake.reply('signOut', () => undefined);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
  });

  it('the next visit finishes it before it takes the session up again', async () => {
    const first = openApp({ replies: { signOut: fails(noNetwork()) } });
    await pressSignOut(first);
    await screen.findByText(NOT_YET);
    // The mark says nothing of who it was.
    expect(Object.entries(localStorage)).toEqual([['bq-signing-out', '1']]);
    // Still no answer on the next visit: the account stays closed.
    const next = openAgain({ path: '/allowlist', replies: { signOut: fails(noNetwork()) } });
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    expect(next.where()).toBe('/sign-in');
    expect(next.fake.inputs('currentSession')).toHaveLength(0);
    const last = openAgain({ path: '/allowlist' });
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(last.fake.calls.map((call) => call.name)).toEqual(['signOut']);
    // And the visit after a new sign-in opens as always.
    const after = openAgain();
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(after.fake.inputs('signOut')).toHaveLength(0);
  });

  it('a page closed right after the press: the next visit finishes it too', async () => {
    const app = openApp({ replies: { signOut: () => new Promise(() => undefined) } });
    await pressSignOut(app);
    const next = openAgain();
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(next.fake.calls.map((call) => call.name)).toEqual(['signOut']);
  });

  it('two tabs: the other one closes the account too, and takes the end of it from the first', async () => {
    const app = openApp({ path: '/allowlist', replies: { signOut: fails(noNetwork()) } });
    await screen.findByRole('heading', { level: 1, name: 'Allowlist' });
    // The other tab: the person signed out there, with no answer.
    localStorage.setItem('bq-signing-out', '1');
    const other = createSessionEvents();
    other.broadcastSignedOut();
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    expect(app.where()).toBe(signInPath('/allowlist'));
    expect(screen.queryByText('Your session ended. Sign in again to go on.')).toBeNull();
    const sent = app.fake.inputs('signOut').length;
    // Finished there: this tab opens its form and sends nothing more, so a new session stays.
    localStorage.removeItem('bq-signing-out');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'bq-signing-out' }));
    });
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(screen.getByText('Your session ended. Sign in again to go on.')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(app.fake.inputs('signOut')).toHaveLength(sent);
    other.close();
  });

  it('two tabs: a try that is still out is dropped once the other tab is through', async () => {
    localStorage.setItem('bq-signing-out', '1');
    const app = openApp({
      path: '/sign-in',
      replies: { signOut: () => new Promise(() => undefined) },
    });
    await screen.findByRole('button', { name: 'Signing you out' });
    // The button is there a moment before the page has sent its first try and listens.
    await waitFor(() => {
      expect(app.fake.inputs('signOut')).toHaveLength(1);
    });
    const sent = vi.spyOn(app.fake.client, 'signOut');
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    const signal = sent.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);
    localStorage.removeItem('bq-signing-out');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'bq-signing-out' }));
    });
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
  });

  it('a browser that refuses to keep anything still signs out, and says it as long as the page is open', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked.', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked.', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('Blocked.', 'SecurityError');
    });
    const app = openApp({ replies: { signOut: fails(noNetwork()) } });
    await pressSignOut(app);
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    app.fake.reply('signOut', () => undefined);
    await app.user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
  });
});

// A server that slept takes longer to answer than a person waits (D-504 rule 6: the tabs close at once).
describe('an end the server is slow to answer', () => {
  const never = () => new Promise<never>(() => undefined);

  it('"Sign out" closes the account at once, here and in the other tabs, and is sent once', async () => {
    const app = openApp({ path: '/allowlist', replies: { signOut: never } });
    const heard = vi.fn();
    const other = createSessionEvents();
    other.onSignedOutElsewhere(heard);
    await screen.findByRole('heading', { level: 1, name: 'Allowlist' });
    await app.user.click(screen.getByRole('button', { name: 'Account' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('button', { name: 'Signing you out' })).toBeInTheDocument();
    expect(app.where()).toBe('/sign-in');
    expect(screen.queryByRole('heading', { level: 1, name: 'Allowlist' })).toBeNull();
    await waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
    expect(app.onClear).toHaveBeenCalledOnce();
    // Two calls of one tab could let the late one take a new session's cookies away.
    await waitFor(() => {
      expect(app.fake.inputs('signOut')).toHaveLength(1);
    });
    other.close();
  });

  it.each([
    ['30 minutes without an act', 3_600_000],
    ['the 12 hours', 600],
  ])('%s: the page is covered while the answer is waited for', async (_, endsIn) => {
    const now = systemClock.now().getTime();
    const app = openApp({
      path: '/allowlist',
      replies: {
        signOut: never,
        currentSession: () =>
          sessionOf(systemClock, {
            idleExpiresAt: new Date(now + 600).toISOString(),
            endsAt: new Date(now + endsIn).toISOString(),
          }),
      },
    });
    const page = { level: 1, name: 'Allowlist', hidden: true };
    await screen.findByRole('heading', page);
    expect(await screen.findByText('Signing you out', undefined, { timeout: 4_000 })).toBeVisible();
    expect(screen.queryByRole('heading', page)).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(app.fake.inputs('signOut')).toHaveLength(1);
    expect(localStorage).toHaveLength(0);
  });
});

describe('"Sign out" in the idle warning', () => {
  it('is the same sign-out as in the menu: kept until the server has answered', async () => {
    const app = openApp({
      replies: {
        currentSession: () =>
          sessionOf(systemClock, {
            idleExpiresAt: new Date(systemClock.now().getTime() + MINUTE).toISOString(),
          }),
        signOut: fails(noNetwork()),
      },
    });
    const warning = await screen.findByRole('alertdialog', { name: 'Are you still there?' });
    await app.user.click(within(warning).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(NOT_YET)).toBeInTheDocument();
    expect(app.where()).toBe('/sign-in');
    expect(Object.entries(localStorage)).toEqual([['bq-signing-out', '1']]);
    expect(screen.queryByText(/because nothing happened for a while/)).not.toBeInTheDocument();
  });
});

describe('a sign-out the server answered', () => {
  it('is sent once and leaves nothing in the browser', async () => {
    const app = openApp();
    await pressSignOut(app);
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(app.fake.inputs('signOut')).toHaveLength(1);
    expect(localStorage).toHaveLength(0);
  });

  it('an end the server makes by itself leaves no mark, also when its call is lost', async () => {
    const app = openApp({
      replies: {
        currentSession: () =>
          sessionOf(systemClock, {
            idleExpiresAt: new Date(systemClock.now().getTime() + 300).toISOString(),
          }),
        signOut: fails(noNetwork()),
      },
    });
    expect(
      await screen.findByText(
        'For your security, you were signed out because nothing happened for a while.',
        undefined,
        { timeout: 4_000 },
      ),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Work email')).toBeInTheDocument();
    expect(app.fake.inputs('signOut')).toHaveLength(1);
    expect(localStorage).toHaveLength(0);
  });
});

describe('the toasts of an account', () => {
  it('go with its session, and at a new sign-in; its own warning stays', async () => {
    let codesLeft = 2;
    const app = openApp({
      path: '/sign-in',
      replies: {
        signInPassword: () => ({ challengeId: 'c'.repeat(43) }),
        signInAuthenticator: () => ({ recoveryCodesLeft: codesLeft }),
      },
    });
    const signIn = async (email: string) => {
      await app.user.type(await screen.findByLabelText('Work email'), email);
      await app.user.type(screen.getByLabelText('Password'), 'amber kettle orchard sky');
      await app.user.click(screen.getByRole('button', { name: 'Continue' }));
      await app.user.type(
        await screen.findByLabelText('Code from your authenticator app'),
        '123456',
      );
      await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    };
    const titles = () => app.toasts.getSnapshot().map((toast) => toast.title);
    await signIn('asha@example.com');
    expect(titles()).toEqual(['Only 2 recovery codes left. Make new ones.']);
    app.toasts.add({ title: 'Not saved', tone: 'error' });
    await pressSignOut(app);
    await screen.findByLabelText('Work email');
    await waitFor(() => {
      expect(titles()).toEqual([]);
    });
    expect(app.onClear).toHaveBeenCalled();
    codesLeft = 10;
    app.toasts.add({ title: 'Left behind', tone: 'error' });
    await signIn('meera@example.com');
    expect(titles()).toEqual([]);
  });
});
