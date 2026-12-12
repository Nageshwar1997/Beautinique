import { signInPath } from '@beautinique/frontend-app-shell';
import { systemClock } from '@beautinique/shared-clock';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  StaffAuthProvider,
  createSessionEvents,
  useStaffAuth,
  useStaffSession,
} from '../src/index.ts';
import { MINUTE, apiError, fails, renderApp, sessionOf, type App } from './harness.tsx';

// D-498, D-504 rules 5, 6 and 8: the session route first, its answer in memory, and every end.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
const open: App[] = [];
afterEach(() => {
  for (const app of open.splice(0)) app.events.close();
});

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

function Who() {
  const { session } = useStaffSession();
  return <h1>{`Hello ${session.email}`}</h1>;
}

describe('the signed-in part of a staff app', () => {
  it('asks the session route first, with the shape of the layout meanwhile', async () => {
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof sessionOf>>();
    const app = openApp({ replies: { currentSession: () => promise }, home: <Who /> });
    expect(await screen.findByText('Loading your account')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('aria-busy', 'true');
    resolve(sessionOf(systemClock));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hello asha@example.com' }),
    ).toBeInTheDocument();
    expect(app.fake.inputs('currentSession')).toHaveLength(1);
  });

  it("the route's permissions decide the nav and the pages (ST-9)", async () => {
    const app = openApp();
    await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'Allowlist' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Staff' })).not.toBeInTheDocument();
    await app.router.navigate('/allowlist');
    expect(await screen.findByRole('heading', { level: 1, name: 'Allowlist' })).toBeInTheDocument();
  });

  it('a page the account cannot open says so', async () => {
    openApp({
      path: '/allowlist',
      replies: {
        currentSession: () => sessionOf(systemClock, { permissions: ['identity.session.read'] }),
      },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: "You can't open this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText('identity.allowlist.read')).toBeInTheDocument();
    expect(screen.getByText(/Ask the owner to give it to you/)).toBeInTheDocument();
  });

  it('no session at the start: sign-in, with the page to come back to and no note', async () => {
    const app = openApp({
      path: '/allowlist?page=2',
      replies: { currentSession: fails(apiError(401, 'UNAUTHENTICATED', 'Sign in to go on.')) },
    });
    await waitFor(() => {
      expect(app.where()).toBe(signInPath('/allowlist?page=2'));
    });
    expect(await screen.findByRole('heading', { name: 'Sign in to Master' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(app.fake.inputs('signOut')).toHaveLength(0);
  });

  it('another failure of the route: an error with "Try again"', async () => {
    let tries = 0;
    const app = openApp({
      replies: {
        currentSession: () => {
          tries += 1;
          if (tries === 1) throw apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy.');
          return sessionOf(systemClock);
        },
      },
    });
    await app.user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
  });

  it('a refused refresh ends the session: the cache and the stores go, the other tabs hear it', async () => {
    const app = openApp({ path: '/allowlist' });
    await screen.findByRole('heading', { level: 1, name: 'Allowlist' });
    const broadcast = vi.spyOn(app.events, 'broadcastSignedOut');
    app.events.sessionEnded();
    expect(
      await screen.findByText('Your session ended. Sign in again to go on.'),
    ).toBeInTheDocument();
    expect(app.where()).toBe(signInPath('/allowlist'));
    expect(broadcast).toHaveBeenCalledOnce();
    expect(app.onClear).toHaveBeenCalledOnce();
    expect(app.fake.inputs('signOut')).toHaveLength(0);
    await waitFor(() => {
      expect(app.queryClient.getQueryCache().getAll()).toHaveLength(0);
    });
    // A second end (the 401 the client also turned down) changes nothing.
    app.events.sessionEnded();
    expect(broadcast).toHaveBeenCalledOnce();
  });

  it('a sign-out in another tab ends this one, without telling the tabs again', async () => {
    const app = openApp();
    await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    const broadcast = vi.spyOn(app.events, 'broadcastSignedOut');
    const other = createSessionEvents();
    other.broadcastSignedOut();
    expect(
      await screen.findByText('Your session ended. Sign in again to go on.'),
    ).toBeInTheDocument();
    expect(broadcast).not.toHaveBeenCalled();
    other.close();
  });

  it('"Sign out" ends the session on the server and opens a plain sign-in', async () => {
    const app = openApp({ path: '/allowlist' });
    await screen.findByRole('heading', { level: 1, name: 'Allowlist' });
    const broadcast = vi.spyOn(app.events, 'broadcastSignedOut');
    await app.user.click(screen.getByRole('button', { name: 'Account' }));
    await app.user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => {
      expect(app.where()).toBe('/sign-in');
    });
    expect(app.fake.inputs('signOut')).toHaveLength(1);
    expect(broadcast).toHaveBeenCalledOnce();
    expect(await screen.findByRole('heading', { name: 'Sign in to Master' })).toBeInTheDocument();
    expect(screen.queryByText(/Your session/)).not.toBeInTheDocument();
  });

  it('the account menu has the email and the security page', async () => {
    const app = openApp();
    await screen.findByRole('heading', { level: 1, name: 'Welcome' });
    await app.user.click(screen.getByRole('button', { name: 'Account' }));
    await screen.findByRole('menu');
    expect(screen.getByText('asha@example.com')).toBeInTheDocument();
    await app.user.click(screen.getByRole('menuitem', { name: 'Security' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Security' })).toBeInTheDocument();
  });

  it('30 minutes without an act: signed out on the server, with the reason', async () => {
    const app = openApp({
      path: '/allowlist',
      replies: {
        currentSession: () =>
          sessionOf(systemClock, {
            idleExpiresAt: new Date(systemClock.now().getTime() + 1_000).toISOString(),
          }),
      },
    });
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(
      await screen.findByText(
        'For your security, you were signed out because nothing happened for a while.',
        undefined,
        { timeout: 4_000 },
      ),
    ).toBeInTheDocument();
    expect(app.fake.inputs('signOut')).toHaveLength(1);
    expect(app.where()).toBe(signInPath('/allowlist'));
  });

  it('the 12 hours: the end at the last moment says it reached its limit', async () => {
    const soon = new Date(systemClock.now().getTime() + 1_000).toISOString();
    const app = openApp({
      replies: {
        currentSession: () => sessionOf(systemClock, { idleExpiresAt: soon, endsAt: soon }),
      },
    });
    expect(
      await screen.findByText(
        'Your session reached its time limit. Sign in again to go on.',
        undefined,
        { timeout: 4_000 },
      ),
    ).toBeInTheDocument();
    expect(app.fake.inputs('signOut')).toHaveLength(1);
  });

  it('"Stay signed in" asks the session route, which moves the end (ST-7 onTouch)', async () => {
    let calls = 0;
    const app = openApp({
      replies: {
        currentSession: () => {
          calls += 1;
          const now = systemClock.now().getTime();
          return sessionOf(systemClock, {
            idleExpiresAt: new Date(now + (calls === 1 ? MINUTE : 30 * MINUTE)).toISOString(),
          });
        },
      },
    });
    const warning = await screen.findByRole('alertdialog');
    await app.user.click(within(warning).getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(app.fake.inputs('currentSession')).toHaveLength(2);
    expect(app.where()).toBe('/');
  });

  it('the hooks need their providers', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function NoSession() {
      useStaffSession();
      return null;
    }
    function NoAuth() {
      useStaffAuth();
      return null;
    }
    expect(() =>
      render(
        <StaffAuthProvider
          config={{
            app: 'master',
            appName: 'Master',
            host: 'beautinique-master.vercel.app',
            client: {} as never,
            events: createSessionEvents(),
            toasts: {} as never,
          }}
        >
          <NoSession />
        </StaffAuthProvider>,
      ),
    ).toThrow('useStaffSession works only inside StaffSession.');
    expect(() => render(<NoAuth />)).toThrow(
      'useStaffAuth needs a StaffAuthProvider around the router.',
    );
  });
});
