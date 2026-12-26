import { signInPath } from '@beautinique/frontend-app-shell';
import { systemClock } from '@beautinique/shared-clock';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSessionEvents } from '../src/index.ts';
import { apiError, fails, renderApp, sessionOf, type App } from './harness.tsx';

// D-489, D-491, D-504: the two steps of the staff sign-in, on the pages of an app.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const PASSWORD = 'amber kettle orchard sky';
const TICKET = { challengeId: 'chl_test_1', next: 'authenticator' as const };

const signedIn = { recoveryCodesLeft: 10 };

function openSignIn(path = '/sign-in', replies: Parameters<typeof renderApp>[0] = {}) {
  return renderApp({
    path,
    ...replies,
    replies: {
      signInPassword: () => TICKET,
      signInAuthenticator: () => signedIn,
      currentSession: () => sessionOf(systemClock),
      ...replies.replies,
    },
  });
}

async function typePassword(app: App, email = 'asha@example.com', password = PASSWORD) {
  await app.user.type(await screen.findByLabelText('Work email'), email);
  await app.user.type(screen.getByLabelText('Password'), password);
  await app.user.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('the brand panel of a wide screen (D-516)', () => {
  it("shows the app's headline and points, then what Beautinique is, and leaves the one h1 to the form", async () => {
    openSignIn('/sign-in', {
      pitch: {
        headline: 'Run Beautinique from one place.',
        points: [
          { icon: <span />, title: 'Ops at a glance', text: 'Every service on one page.' },
          { icon: <span />, title: 'Alerts on every device', text: 'Push, email and the inbox.' },
        ],
      },
    });
    const panel = await screen.findByRole('complementary', { name: 'About Beautinique' });
    expect(panel).toHaveTextContent('Run Beautinique from one place.');
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Ops at a glanceEvery service on one page.',
      'Alerts on every devicePush, email and the inbox.',
      'Expiry on every product',
      'Sellers checked first',
      'Every charge shown',
    ]);
    expect(within(panel).queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('without a pitch it shows the brand alone', async () => {
    openSignIn();
    const panel = await screen.findByRole('complementary', { name: 'About Beautinique' });
    expect(panel).toHaveTextContent('Beauty, from sellers you can trust.');
    expect(within(panel).getAllByRole('listitem')).toHaveLength(3);
  });
});

describe('the sign-in page', () => {
  it('names the app, its one host, the two steps, and the links out (DS-5.10)', async () => {
    openSignIn();
    const heading = await screen.findByRole('heading', { level: 1, name: 'Sign in to Master' });
    expect(heading).toBeInTheDocument();
    // A new page's focus lands on it (DS-8.7): it shows no ring, as on every page.
    expect(heading).toHaveClass('focus:outline-none');
    expect(screen.getByText('Step 1 of 2: your password')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent(
      'Beautinique Master is only at beautinique-master.vercel.app. Check the address before you type your password.',
    );
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/reset-password',
    );
    expect(screen.getByRole('link', { name: 'Set up your account' })).toHaveAttribute(
      'href',
      '/setup',
    );
    expect(document.title).toBe('Sign in · Master');
  });

  it('checks the form before a call', async () => {
    const app = openSignIn();
    await app.user.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Enter your password')).toBeInTheDocument();
    expect(app.fake.calls).toHaveLength(0);
  });

  it("a field the server refused says so at the field, with the server's words", async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInPassword: fails(
          apiError(400, 'VALIDATION_FAILED', 'The request is not valid.', {
            details: { issues: [{ path: 'body.email', message: 'email is not valid.' }] },
          }),
        ),
      },
    });
    await typePassword(app);
    expect(await screen.findByText('email is not valid.')).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveAccessibleDescription('email is not valid.');
  });

  it('the password, then the code: the session opens, the old one goes, and the page opens', async () => {
    const app = openSignIn();
    const broadcast = vi.spyOn(app.events, 'broadcastSignedOut');
    await typePassword(app);
    expect(app.fake.inputs('signInPassword')).toEqual([
      { body: { email: 'asha@example.com', password: PASSWORD, app: 'master' } },
    ]);
    expect(await screen.findByText('Step 2 of 2: your authenticator')).toBeInTheDocument();
    // The step's line changes at once, its form comes when the one before has left.
    expect(await screen.findByText(/Signing in as/)).toHaveTextContent(
      'Signing in as asha@example.com.',
    );
    // The code is next, so the field has the focus (and a phone its number keys).
    expect(screen.getByLabelText('Code from your authenticator app')).toHaveFocus();
    // Six digits send the form on their own.
    await app.user.type(screen.getByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findByRole('heading', { level: 1, name: 'Welcome' })).toBeInTheDocument();
    expect(app.fake.inputs('signInAuthenticator')).toEqual([
      { body: { challengeId: 'chl_test_1', app: 'master', code: '123456' } },
    ]);
    expect(broadcast).toHaveBeenCalledOnce();
    expect(app.onClear).toHaveBeenCalledOnce();
    expect(app.where()).toBe('/');
  });

  it('goes back to the page the person came from, never off the app (SR-021)', async () => {
    const app = openSignIn(signInPath('/allowlist?page=2'));
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '123456');
    await waitFor(() => {
      expect(app.where()).toBe('/allowlist?page=2');
    });

    const away = openSignIn('/sign-in?returnTo=%2F%2Fevil.example%2Fx');
    await typePassword(away);
    await away.user.type(
      (await screen.findAllByLabelText('Code from your authenticator app'))[0] as HTMLElement,
      '123456',
    );
    await waitFor(() => {
      expect(away.where()).toBe('/');
    });
  });

  it('a wrong password says so, with the Ref', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInPassword: fails(
          apiError(401, 'IDENTITY_SIGN_IN_FAILED', 'The email or the password is not right.'),
        ),
      },
    });
    await typePassword(app, 'asha@example.com', 'not the password');
    expect(await screen.findByText('The email or the password is not right.')).toBeInTheDocument();
    expect(screen.getByText('req_test_1')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 2: your password')).toBeInTheDocument();
  });

  it('a leaked password leads to the reset, with the email carried over in memory', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInPassword: fails(
          apiError(
            403,
            'IDENTITY_PASSWORD_RESET_REQUIRED',
            'This password has appeared in a data leak. Reset your password to sign in.',
          ),
        ),
      },
    });
    await typePassword(app);
    await app.user.click(await screen.findByRole('link', { name: 'Reset your password' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reset your password' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveValue('asha@example.com');
    expect(app.where()).toBe('/reset-password');
  });

  it('too many tries: the button waits for Retry-After', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInPassword: fails(
          apiError(429, 'RATE_LIMITED', 'Too many tries. Wait a moment, then try again.', {
            retryAfterSeconds: 15,
          }),
        ),
      },
    });
    await typePassword(app);
    const button = await screen.findByRole('button', { name: 'Try again in 0:15' });
    expect(button).toBeDisabled();
  });

  it('a recovery code instead of the authenticator, and its hint when it is wrong', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInAuthenticator: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
      },
    });
    await typePassword(app);
    await app.user.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    expect(screen.getByRole('textbox', { name: 'Recovery code' })).toHaveFocus();
    await app.user.type(screen.getByRole('textbox', { name: 'Recovery code' }), 'abcd');
    await app.user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a recovery code, like ABCDE-23456')).toBeInTheDocument();
    await app.user.clear(screen.getByRole('textbox', { name: 'Recovery code' }));
    await app.user.type(screen.getByRole('textbox', { name: 'Recovery code' }), 'abcde-23456');
    await app.user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    expect(
      screen.getByText('Each recovery code works once. Check it, or try another one.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('signInAuthenticator')).toEqual([
      { body: { challengeId: 'chl_test_1', app: 'master', recoveryCode: 'abcde-23456' } },
    ]);
    await app.user.click(screen.getByRole('button', { name: 'Use the authenticator app' }));
    expect(screen.getByLabelText('Code from your authenticator app')).toBeInTheDocument();
  });

  it('a wrong code gets the hint about the phone clock', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInAuthenticator: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
      },
    });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '000000');
    expect(
      await screen.findByText(
        'Check that the time on your phone is right, then try the newest code.',
      ),
    ).toBeInTheDocument();
  });

  it('an account whose role is in another app hears so after the code, and stays there (D-545)', async () => {
    const message = 'This account has no role in this app.';
    const app = openSignIn('/sign-in', {
      replies: { signInAuthenticator: fails(apiError(403, 'IDENTITY_NO_ROLE_HERE', message)) },
    });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '123456');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(app.where()).toBe('/sign-in');
  });

  it('a step that ran out goes back to the password, with the email kept', async () => {
    const app = openSignIn('/sign-in', {
      replies: {
        signInAuthenticator: fails(
          apiError(
            400,
            'IDENTITY_CHALLENGE_EXPIRED',
            'This step has run out of time or tries. Start again.',
          ),
        ),
      },
    });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '999999');
    expect(
      await screen.findByText('This step has run out of time or tries. Start again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 2: your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveValue('asha@example.com');
  });

  it('"Use another account" starts again with an empty email', async () => {
    const app = openSignIn();
    await typePassword(app);
    await app.user.click(await screen.findByRole('button', { name: 'Use another account' }));
    expect(await screen.findByLabelText('Work email')).toHaveValue('');
  });

  it('few recovery codes left: a toast that leads to the security page (D-504 rule 3)', async () => {
    const app = openSignIn('/sign-in', {
      replies: { signInAuthenticator: () => ({ recoveryCodesLeft: 2 }) },
    });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '123456');
    const region = screen.getByRole('region', { name: 'Notifications' });
    await within(region).findAllByText('Only 2 recovery codes left. Make new ones.');
    const [toast, ...others] = within(region).getAllByRole('listitem');
    expect(others).toHaveLength(0);
    await app.user.click(
      within(toast as HTMLElement).getByRole('button', { name: 'Make new codes' }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Security' })).toBeInTheDocument();
  });
});

// D-504 rule 6: a sign-in tells the other tabs "signed out", as a sign-out does. A tab that stands on
// the sign-in page asks the session route which of the two it was.
describe('a sign-in in another tab', () => {
  const refused = () => Promise.reject(apiError(401, 'UNAUTHENTICATED', 'Sign in to go on.'));
  const here = signInPath('/allowlist');
  let other: ReturnType<typeof createSessionEvents>;
  let app: App | undefined;
  beforeEach(() => {
    localStorage.clear();
    other = createSessionEvents();
  });
  afterEach(() => {
    other.close();
    app?.events.close();
    localStorage.clear();
  });
  /** The other tab says it, and this one has heard it. */
  async function hear(byOtherDevice = false) {
    const heard = vi.fn();
    const off = app?.events.onSignedOutElsewhere(heard);
    other.broadcastSignedOut({ byOtherDevice });
    await waitFor(() => {
      expect(heard).toHaveBeenCalledOnce();
    });
    off?.();
  }

  it('a sign-out there leaves the form; a sign-in there opens the page this tab came from', async () => {
    app = openSignIn(here, { replies: { currentSession: refused } });
    const email = await screen.findByLabelText('Work email');
    await app.user.type(email, 'asha@exa');
    await hear();
    await waitFor(() => {
      expect(app?.fake.inputs('currentSession')).toHaveLength(1);
    });
    expect(app.where()).toBe(here);
    expect(email).toHaveValue('asha@exa');
    expect(screen.queryByRole('alert')).toBeNull();

    app.fake.reply('currentSession', () => sessionOf(systemClock));
    await hear();
    expect(await screen.findByRole('heading', { level: 1, name: 'Allowlist' })).toBeInTheDocument();
    expect(app.where()).toBe('/allowlist');
    // One session in the browser: this tab made no second one, which would end the first.
    expect(app.fake.inputs('signInPassword')).toHaveLength(0);
    expect(app.fake.inputs('signOut')).toHaveLength(0);
  });

  it('goes on from the second step too', async () => {
    app = openSignIn(here);
    await typePassword(app);
    await screen.findByLabelText('Code from your authenticator app');
    await hear();
    expect(await screen.findByRole('heading', { level: 1, name: 'Allowlist' })).toBeInTheDocument();
    expect(app.fake.inputs('signInAuthenticator')).toHaveLength(0);
  });

  it('asks nothing after another device ended the session, or while a sign-out has no answer', async () => {
    app = openSignIn(here);
    await screen.findByLabelText('Work email');
    await hear(true);
    localStorage.setItem('bq-signing-out', '1');
    await hear();
    expect(app.fake.inputs('currentSession')).toHaveLength(0);
    expect(app.where()).toBe(here);
  });

  it('an answer that comes when the person has left the page opens nothing', async () => {
    const session = Promise.withResolvers<ReturnType<typeof sessionOf>>();
    app = openSignIn(here, { replies: { currentSession: () => session.promise } });
    await screen.findByLabelText('Work email');
    await hear();
    await waitFor(() => {
      expect(app?.fake.inputs('currentSession')).toHaveLength(1);
    });
    await app.user.click(await screen.findByRole('link', { name: 'Set up your account' }));
    await screen.findByRole('heading', { level: 1, name: /Set up/ });
    session.resolve(sessionOf(systemClock));
    await act(() => session.promise);
    expect(app.where()).toBe('/setup');
  });
});
