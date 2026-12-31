import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { groupSecret } from '../src/authenticator-key.tsx';
import { apiError, fails, fakeClockAt, renderApp, type App, type AppOptions } from './harness.tsx';

// D-488, D-491, D-504 rules 1 to 3: the first setup of a staff account, in its own chunk.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const URI = `otpauth://totp/Beautinique%20Master:new.staff%40example.com?secret=${SECRET}&issuer=Beautinique%20Master`;
const CODES = Array.from({ length: 10 }, (_, index) => `ABCDE-2345${String(index % 8)}`).map(
  (code, index) => `${code.slice(0, 4)}${String.fromCharCode(65 + index)}${code.slice(5)}`,
);
const PASSWORD = 'silver lantern meadow tide';
const TOKEN = 'test-setup-token-aaaaaaaaaaaaaaaaaaaaaaaaaaa';

function openSetup(replies: AppOptions['replies'] = {}) {
  return renderApp({
    path: '/setup',
    clock: fakeClockAt(),
    replies: {
      setupAuthenticator: () => ({
        email: 'new.staff@example.com',
        secret: SECRET,
        otpauthUri: URI,
      }),
      setupFinish: () => ({ recoveryCodes: CODES }),
      ...replies,
    },
  });
}

async function pasteToken(app: App, token = TOKEN) {
  await app.user.type(await screen.findByLabelText('Invite code or setup token'), token);
  await app.user.click(screen.getByRole('button', { name: 'Continue' }));
}

async function finish(app: App, password = PASSWORD, code = '123456') {
  await app.user.type(await screen.findByLabelText('New password'), password);
  await app.user.type(screen.getByLabelText('Code from your authenticator app'), code);
  await app.user.click(screen.getByRole('button', { name: 'Finish setup' }));
}

describe('the setup', () => {
  it('groups the key in fours, as people type it', () => {
    expect(groupSecret(SECRET)).toBe('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
    expect(groupSecret('ABCDEF')).toBe('ABCD EF');
    expect(groupSecret('')).toBe('');
  });

  it('loads its chunk, then asks for the invite code or setup token', async () => {
    const app = openSetup();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Set up your account' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3: your invite code')).toBeInTheDocument();
    await app.user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Paste the code you were given')).toBeInTheDocument();
    expect(app.fake.calls).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });

  it('a token that no longer works says to ask for a new one', async () => {
    const app = openSetup({
      setupAuthenticator: fails(
        apiError(
          400,
          'IDENTITY_SETUP_INVALID',
          'This setup code no longer works. Ask for a new one.',
        ),
      ),
    });
    await pasteToken(app, 'expired-token');
    expect(
      await screen.findAllByText('This code no longer works. Ask for a new one.'),
    ).not.toHaveLength(0);
    expect(screen.getByLabelText('Invite code or setup token')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('the QR code with its text, the key in fours, a copy button and the app link', async () => {
    const app = openSetup();
    await pasteToken(app);
    // With the app they are in: an invite of another app's role says so at this first step.
    expect(app.fake.inputs('setupAuthenticator')).toEqual([
      { body: { token: TOKEN, app: 'master' } },
    ]);
    expect(await screen.findByText('Step 2 of 3: password and authenticator')).toBeInTheDocument();
    // The step's line changes at once, its form comes when the one before has left.
    expect(await screen.findByText(/Setting up/)).toHaveTextContent(
      'Setting up new.staff@example.com.',
    );
    const qr = screen.getByRole('img', {
      name: 'QR code of the key for your authenticator app. The key is also written next to it.',
    });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    const key = screen.getByLabelText(`Key: ${SECRET.split('').join(' ')}`);
    expect(key).toHaveTextContent('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP');
    await app.user.click(screen.getByRole('button', { name: 'Copy key' }));
    expect(await navigator.clipboard.readText()).toBe(SECRET);
    expect(await screen.findByRole('button', { name: 'Key copied' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in authenticator app' })).toHaveAttribute(
      'href',
      URI,
    );
  });

  it('the password, the first code, then the recovery codes once, then sign-in', async () => {
    const app = openSetup();
    await pasteToken(app);
    await finish(app);
    expect(app.fake.inputs('setupFinish')).toEqual([
      { body: { token: TOKEN, password: PASSWORD, code: '123456', app: 'master' } },
    ]);
    expect(await screen.findByText('Step 3 of 3: your recovery codes')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(CODES);
    expect(screen.queryByRole('link', { name: 'Back to sign in' })).not.toBeInTheDocument();
    const go = screen.getByRole('button', { name: 'Continue to sign in' });
    expect(go).toBeDisabled();
    await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    await app.user.click(go);
    expect(
      await screen.findByText('Your account is ready. Sign in with your new password.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveValue('new.staff@example.com');
    expect(app.where()).toBe('/sign-in');
  });

  it('a short password is stopped in the browser; a wrong first code gets its hint', async () => {
    const app = openSetup({
      setupFinish: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
    });
    await pasteToken(app);
    await finish(app, 'too short');
    expect(await screen.findByText('Use at least 12 characters.')).toBeInTheDocument();
    expect(app.fake.inputs('setupFinish')).toHaveLength(0);
    await app.user.clear(screen.getByLabelText('New password'));
    await app.user.type(screen.getByLabelText('New password'), PASSWORD);
    await app.user.click(screen.getByRole('button', { name: 'Finish setup' }));
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    expect(
      screen.getByText('Check that the time on your phone is right, then try the newest code.'),
    ).toBeInTheDocument();
  });

  it("the server's word on the password shows under it", async () => {
    const app = openSetup({
      setupFinish: fails(
        apiError(400, 'VALIDATION_FAILED', 'Check the password.', {
          details: {
            issues: [
              {
                path: 'password',
                message:
                  'This password has appeared in a data leak. Choose a password you have not used elsewhere.',
              },
            ],
          },
        }),
      ),
    });
    await pasteToken(app);
    await finish(app);
    expect(
      await screen.findByText(
        'This password has appeared in a data leak. Choose a password you have not used elsewhere.',
      ),
    ).toBeInTheDocument();
  });

  it('a token that ran out during the setup goes back to the first step, saying so', async () => {
    const app = openSetup({
      setupFinish: fails(
        apiError(
          400,
          'IDENTITY_SETUP_INVALID',
          'This setup code no longer works. Ask for a new one.',
        ),
      ),
    });
    await pasteToken(app);
    await finish(app);
    expect(await screen.findByText('Step 1 of 3: your invite code')).toBeInTheDocument();
    expect(
      await screen.findByText('This code no longer works. Ask for a new one.'),
    ).toBeInTheDocument();
  });

  it('an invite finished in another app says which app it is for (D-545)', async () => {
    const message = 'This invite is for the Admin app. Open that app and use the code there.';
    const app = openSetup({
      setupFinish: fails(apiError(400, 'IDENTITY_INVITE_OTHER_APP', message)),
    });
    await pasteToken(app);
    await finish(app);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(app.where()).toBe('/setup');
  });

  describe('the last answer was lost, and the token is spent', () => {
    const spent = apiError(
      400,
      'IDENTITY_SETUP_INVALID',
      'This setup code no longer works. Ask for a new one.',
    );
    /** The first try fails with `first`, every later one says that the token is spent. */
    async function finishTwice(first: Error, says: string) {
      let tries = 0;
      const app = openSetup({
        setupFinish: () => {
          tries += 1;
          return Promise.reject(tries === 1 ? first : spent);
        },
      });
      await pasteToken(app);
      await finish(app);
      await screen.findByText(says);
      await app.user.click(await screen.findByRole('button', { name: 'Finish setup' }));
      return app;
    }

    it.each([
      ['no answer', apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.')],
      ['no network', apiError(0, 'NETWORK_ERROR', "The server can't be reached.")],
      ['a 500', apiError(500, 'INTERNAL', 'Something went wrong. Try again.')],
      ['a 503', apiError(503, 'SERVICE_UNAVAILABLE', 'This is busy. Try again in a moment.')],
    ])('%s: the account may be ready, so sign-in says so with the email', async (_, first) => {
      const app = await finishTwice(first, first.message);
      await waitFor(() => {
        expect(app.where()).toBe('/sign-in');
      });
      expect(
        await screen.findByText(
          'Your account may be ready: the last answer did not reach us. Sign in with the password and the authenticator app you just set up, then make new recovery codes on the Security page. You were not shown the first ones.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Work email')).toHaveValue('new.staff@example.com');
    });

    it('a wrong code first was an answer: the token ran out, so ask for a new one', async () => {
      const app = await finishTwice(
        apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.'),
        'The code is not right.',
      );
      expect(
        await screen.findByText('This code no longer works. Ask for a new one.'),
      ).toBeInTheDocument();
      expect(app.where()).toBe('/setup');
    });

    it('on a later visit the first step leads to sign-in too, only once the token is refused', async () => {
      const app = openSetup({ setupAuthenticator: () => Promise.reject(spent) });
      await screen.findByLabelText('Invite code or setup token');
      expect(screen.queryByText(/Finished the setup already/)).not.toBeInTheDocument();
      await pasteToken(app);
      expect(await screen.findByText(/Finished the setup already/)).toHaveTextContent(
        'Finished the setup already? Sign in with your new password. If you set up an authenticator and were not shown its recovery codes, make new ones on the Security page.',
      );
      await app.user.click(screen.getByRole('link', { name: 'Sign in with your new password' }));
      expect(app.where()).toBe('/sign-in');
    });
  });

  it('a new step takes the focus on the heading, which says the step (DS-8.9)', async () => {
    const app = openSetup();
    const heading = await screen.findByRole('heading', { level: 1 });
    await pasteToken(app);
    await screen.findByLabelText('New password');
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(heading).toHaveAccessibleDescription('Step 2 of 3: password and authenticator');
    await finish(app);
    await screen.findByRole('list', { name: 'Recovery codes' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(heading).toHaveAccessibleDescription('Step 3 of 3: your recovery codes');
  });
});
