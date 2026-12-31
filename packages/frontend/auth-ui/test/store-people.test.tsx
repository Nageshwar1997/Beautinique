import { formatTime } from '@beautinique/shared-clock';
import { act, screen, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAX_SIGN_IN_CODES } from '../src/email-sign-in.tsx';
import { partnerAppOf } from '../src/family.ts';
import {
  MINUTE,
  apiError,
  fails,
  fakeClockAt,
  renderApp,
  sessionOf,
  type App,
  type AppOptions,
} from './harness.tsx';

// D-554 rules 2, 4, 6 and 7: the pages of the people that a seller invites to their store. A role may
// ask for no authenticator: then the email's code signs in, in a browser that is new to the account.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const EMAIL = 'meera@example.com';
const PASSWORD = 'silver lantern meadow tide';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const MADE = {
  email: EMAIL,
  secret: SECRET,
  otpauthUri: `otpauth://totp/Beautinique%20Seller:meera%40example.com?secret=${SECRET}`,
};
const CODES = ['ABCDE-23456', 'BCDEF-34567'];
const TICKET = 'chl_sign_in';
const EXPIRED = apiError(400, 'IDENTITY_CHALLENGE_EXPIRED', 'Too much time has passed. Sign in.');
const NO_ANSWER = apiError(0, 'TIMEOUT', 'The server took too long to answer.');
const WRONG = apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.');

const click = (app: App, name: string) => app.user.click(screen.getByRole('button', { name }));

/** Fails the first time, then answers as `after` does. */
function lostOnce(after: () => unknown) {
  let tries = 0;
  return () => {
    tries += 1;
    return tries === 1 ? Promise.reject(NO_ANSWER) : after();
  };
}

/** The session of one of a store's people, as identity gives it. */
const sessionIn = (clock: ReturnType<typeof fakeClockAt>, permissions: string[] = []) =>
  sessionOf(clock, {
    app: 'seller',
    email: EMAIL,
    permissions: ['identity.session.read', 'identity.authenticator.add', ...permissions] as never,
  });

describe('the sign-in with no authenticator (D-554 rule 7)', () => {
  function openSignIn(replies: AppOptions['replies'] = {}, path = '/sign-in') {
    const clock = fakeClockAt();
    const app = renderApp({
      app: 'seller',
      path,
      clock,
      replies: {
        signInPassword: () => ({ challengeId: TICKET, next: 'emailCode' }),
        signInEmail: () => ({ authenticator: null }),
        signInSendCode: () => undefined,
        signInEnroll: () => ({ recoveryCodes: CODES }),
        currentSession: () => sessionIn(clock),
        ...replies,
      },
    });
    return { app, clock };
  }

  async function typePassword(app: App) {
    await app.user.type(await screen.findByLabelText('Email'), EMAIL);
    await app.user.type(screen.getByLabelText('Password'), PASSWORD);
    await click(app, 'Continue');
  }

  async function typeCode(app: App, code = '246810') {
    await app.user.type(await screen.findByLabelText('Code from the email'), code);
  }

  it('a browser that signed in before: the password opens the page the person came from', async () => {
    const { app } = openSignIn(
      { signInPassword: () => ({ challengeId: TICKET, next: 'done' }) },
      '/sign-in?returnTo=%2Fallowlist',
    );
    await typePassword(app);
    await waitFor(() => {
      expect(app.where()).toBe('/allowlist');
    });
    expect(app.onClear).toHaveBeenCalledOnce();
    expect(app.fake.inputs('signInAuthenticator')).toEqual([]);
  });

  it('a server that says nothing of the next step means the authenticator', async () => {
    const { app } = openSignIn({ signInPassword: () => ({ challengeId: TICKET }) });
    await typePassword(app);
    expect(await screen.findByLabelText('Code from your authenticator app')).toBeInTheDocument();
  });

  it("a new browser: the email's code goes out by itself once whole, and opens the session", async () => {
    const { app, clock } = openSignIn({}, '/sign-in?returnTo=%2Fallowlist');
    await typePassword(app);
    expect(await screen.findByText('Step 2 of 2: the code from the email')).toBeInTheDocument();
    const until = formatTime(new Date(clock.now().getTime() + 10 * MINUTE));
    expect(await screen.findByText(/^This browser is new to your account/)).toHaveTextContent(
      `We've sent a code to ${EMAIL}: it works until ${until}, in this browser only.`,
    );
    expect(await screen.findByLabelText('Code from the email')).toHaveFocus();
    await typeCode(app);
    await waitFor(() => {
      expect(app.where()).toBe('/allowlist');
    });
    expect(app.fake.inputs('signInEmail')).toEqual([
      { body: { challengeId: TICKET, emailCode: '246810', app: 'seller' } },
    ]);
    expect(app.onClear).toHaveBeenCalledOnce();
  });

  it('a wrong code stays on the step; one that ran out goes back to the password, email kept', async () => {
    const { app } = openSignIn({ signInEmail: fails(WRONG) });
    await typePassword(app);
    await typeCode(app);
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    app.fake.reply('signInEmail', fails(EXPIRED));
    await click(app, 'Sign in');
    expect(await screen.findByText('Too much time has passed. Sign in.')).toBeInTheDocument();
    expect(await screen.findByLabelText('Email')).toHaveValue(EMAIL);
    expect(screen.getByText('Step 1 of 2: your password')).toBeInTheDocument();
  });

  it('too many tries: the button waits', async () => {
    const { app } = openSignIn({
      signInEmail: fails(
        apiError(429, 'RATE_LIMITED', 'Too many tries.', { retryAfterSeconds: 45 }),
      ),
    });
    await typePassword(app);
    await typeCode(app);
    expect(await screen.findByRole('button', { name: 'Try again in 0:45' })).toBeDisabled();
  });

  it('"Use another account" starts again with an empty email', async () => {
    const { app } = openSignIn();
    await typePassword(app);
    await screen.findByLabelText('Code from the email');
    await click(app, 'Use another account');
    expect(await screen.findByLabelText('Email')).toHaveValue('');
  });

  it('a new code after a minute, for the same ticket: the form is new, and there are 4 in all', async () => {
    const { app, clock } = openSignIn();
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from the email'), '1234');
    for (let sent = 1; sent < MAX_SIGN_IN_CODES; sent += 1) {
      expect(screen.getByRole('button', { name: 'Resend code in 1:00' })).toBeDisabled();
      act(() => {
        clock.advance(MINUTE);
      });
      await app.user.click(await screen.findByRole('button', { name: 'Resend code' }));
      await waitFor(() => {
        expect(app.fake.inputs('signInSendCode')).toHaveLength(sent);
      });
      expect(screen.getByLabelText('Code from the email')).toHaveValue('');
    }
    expect(app.fake.inputs('signInSendCode')[0]).toEqual({
      body: { challengeId: TICKET, app: 'seller' },
    });
    expect(await screen.findByText('You can ask for a new code again later.')).toBeInTheDocument();
  });

  it('a new code for a sign-in that ran out goes back to the password', async () => {
    const { app, clock } = openSignIn({ signInSendCode: fails(EXPIRED) });
    await typePassword(app);
    await screen.findByLabelText('Code from the email');
    act(() => {
      clock.advance(MINUTE);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Resend code' }));
    expect(await screen.findByText('Too much time has passed. Sign in.')).toBeInTheDocument();
    expect(await screen.findByLabelText('Email')).toHaveValue(EMAIL);
  });

  it('a refused resend keeps the step, and says why', async () => {
    const { app, clock } = openSignIn({
      signInSendCode: fails(apiError(503, 'EMAIL_FAILED', 'The email did not go. Try again.')),
    });
    await typePassword(app);
    await screen.findByLabelText('Code from the email');
    act(() => {
      clock.advance(MINUTE);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Resend code' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
  });

  describe('a role that now needs an authenticator (D-554 rule 2)', () => {
    const enrolling = { signInEmail: () => ({ authenticator: MADE }) };

    it('the key, its first code, the recovery codes once, then the app', async () => {
      const { app } = openSignIn(enrolling, '/sign-in?returnTo=%2Fallowlist');
      await typePassword(app);
      await typeCode(app);
      expect(await screen.findByText('One more step: your new authenticator')).toBeInTheDocument();
      expect(
        await screen.findByText(/^Your role now needs an authenticator app/),
      ).toHaveTextContent(EMAIL);
      expect(screen.getByLabelText(`Key: ${SECRET.split('').join(' ')}`)).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument();
      await app.user.type(screen.getByLabelText('Code from your authenticator app'), '135790');
      expect(await screen.findByText('Last step: your recovery codes')).toBeInTheDocument();
      expect(app.fake.inputs('signInEnroll')).toEqual([
        { body: { challengeId: TICKET, code: '135790', app: 'seller' } },
      ]);
      expect(await screen.findByText('ABCDE-23456')).toBeInTheDocument();
      expect(app.where()).toBe('/sign-in?returnTo=%2Fallowlist');
      const go = screen.getByRole('button', { name: 'Continue to Seller' });
      expect(go).toBeDisabled();
      await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
      await app.user.click(go);
      await waitFor(() => {
        expect(app.where()).toBe('/allowlist');
      });
    });

    it('a wrong first code gets the hint about the clock; one that ran out starts again', async () => {
      const { app } = openSignIn({ ...enrolling, signInEnroll: fails(WRONG) });
      await typePassword(app);
      await typeCode(app);
      await app.user.type(
        await screen.findByLabelText('Code from your authenticator app'),
        '135790',
      );
      expect(
        await screen.findByText(
          'Check that the time on your phone is right, then try the newest code.',
        ),
      ).toBeInTheDocument();
      app.fake.reply('signInEnroll', fails(EXPIRED));
      await click(app, 'Set up and sign in');
      expect(await screen.findByText('Too much time has passed. Sign in.')).toBeInTheDocument();
      expect(await screen.findByLabelText('Email')).toHaveValue(EMAIL);
    });

    it('its lost answer may have set it up: sign-in says so', async () => {
      const { app } = openSignIn({
        ...enrolling,
        signInEnroll: lostOnce(() => Promise.reject(EXPIRED)),
      });
      await typePassword(app);
      await typeCode(app);
      await app.user.type(
        await screen.findByLabelText('Code from your authenticator app'),
        '135790',
      );
      await screen.findByText('The server took too long to answer.');
      await click(app, 'Set up and sign in');
      expect(await screen.findByText(/^Your account may be ready/)).toBeInTheDocument();
    });
  });
});

describe('an invite of a store (D-554 rules 4 and 6)', () => {
  const CODE = 'test-invite-code';

  function openSetup(replies: AppOptions['replies'] = {}) {
    return renderApp({
      app: 'seller',
      path: '/setup',
      clock: fakeClockAt(),
      replies: {
        setupAuthenticator: () => ({
          email: EMAIL,
          secret: null,
          otpauthUri: null,
          store: { role: 'catalogManager' },
        }),
        setupFinish: () => ({ recoveryCodes: [] }),
        ...replies,
      },
    });
  }

  async function pasteCode(app: App) {
    await app.user.type(await screen.findByLabelText('Invite code or setup token'), CODE);
    await click(app, 'Continue');
    await app.user.type(await screen.findByLabelText('New password'), PASSWORD);
  }

  const tick = async (app: App) => {
    await app.user.click(screen.getByRole('checkbox', { name: 'I am 18 or older' }));
    await app.user.click(screen.getByRole('checkbox', { name: /^I have read the Data notice/ }));
  };

  it('a role with no authenticator: a password and two empty ticks, then sign-in', async () => {
    const app = openSetup();
    await pasteCode(app);
    expect(screen.getByText('Last step: your password')).toBeInTheDocument();
    expect(screen.getByText(/^You are joining a store as Catalog Manager/)).toHaveTextContent(
      `Setting up ${EMAIL}.`,
    );
    expect(screen.queryByLabelText('Code from your authenticator app')).not.toBeInTheDocument();
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(screen.getByRole('link', { name: /Data notice/ })).toHaveAttribute(
      'href',
      '/data-notice',
    );
    await click(app, 'Finish setup');
    expect(
      await screen.findByText('An account is only for a person of 18 or older.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Read the Data notice, then tick this.')).toBeInTheDocument();
    expect(app.fake.inputs('setupFinish')).toEqual([]);
    await tick(app);
    await click(app, 'Finish setup');
    expect(await screen.findByText(/^Your account is ready/)).toBeInTheDocument();
    expect(app.fake.inputs('setupFinish')).toEqual([
      {
        body: {
          token: CODE,
          password: PASSWORD,
          app: 'seller',
          adult: true,
          noticeVersion: 'v1.0.2',
        },
      },
    ]);
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
  });

  it('a role with one: the key and its first code too, then the recovery codes', async () => {
    const app = openSetup({
      setupAuthenticator: () => ({ ...MADE, store: { role: 'sellerFinance' } }),
      setupFinish: () => ({ recoveryCodes: CODES }),
    });
    await pasteCode(app);
    expect(screen.getByText('Step 2 of 3: password and authenticator')).toBeInTheDocument();
    expect(screen.getByText(/^You are joining a store as Finance/)).toBeInTheDocument();
    await app.user.type(screen.getByLabelText('Code from your authenticator app'), '135790');
    await tick(app);
    await click(app, 'Finish setup');
    expect(await screen.findByText('ABCDE-23456')).toBeInTheDocument();
    expect(app.fake.inputs('setupFinish')).toEqual([
      {
        body: {
          token: CODE,
          password: PASSWORD,
          code: '135790',
          app: 'seller',
          adult: true,
          noticeVersion: 'v1.0.2',
        },
      },
    ]);
  });

  it("a seller's own setup token has no ticks, and no consent goes with it", async () => {
    const app = openSetup({
      setupAuthenticator: () => ({ ...MADE, store: null }),
      setupFinish: () => ({ recoveryCodes: CODES }),
    });
    await pasteCode(app);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await app.user.type(screen.getByLabelText('Code from your authenticator app'), '135790');
    await click(app, 'Finish setup');
    await screen.findByText('ABCDE-23456');
    expect(app.fake.inputs('setupFinish')).toEqual([
      { body: { token: CODE, password: PASSWORD, code: '135790', app: 'seller' } },
    ]);
  });

  it('a new Data notice since the page opened: its words show at the tick', async () => {
    const message = 'The Data notice has changed. Reload the page and read it again.';
    const app = openSetup({
      setupFinish: fails(
        apiError(400, 'VALIDATION_FAILED', 'Check the form.', {
          details: { issues: [{ path: 'noticeVersion', message }] },
        }),
      ),
    });
    await pasteCode(app);
    await tick(app);
    await click(app, 'Finish setup');
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('its lost answer may have made the account: sign-in says so, and of no authenticator', async () => {
    const app = openSetup({
      setupFinish: lostOnce(() =>
        Promise.reject(apiError(400, 'IDENTITY_SETUP_INVALID', 'This code no longer works.')),
      ),
    });
    await pasteCode(app);
    await tick(app);
    await click(app, 'Finish setup');
    await screen.findByText('The server took too long to answer.');
    await click(app, 'Finish setup');
    expect(await screen.findByText(/^Your account may be ready/)).toHaveTextContent(
      'Sign in with the password you just chose.',
    );
  });
});

describe('the password reset of a partner (D-554 rule 7)', () => {
  const NEEDED = 'This account signs in with an authenticator app. Enter its code.';
  const asksForIt = apiError(400, 'VALIDATION_FAILED', 'Check the form.', {
    details: { issues: [{ path: 'code', message: NEEDED }] },
  });

  async function openCodes(replies: AppOptions['replies']) {
    const app = renderApp({
      app: 'seller',
      path: '/reset-password',
      clock: fakeClockAt(),
      replies: { passwordResetCode: () => ({ challengeId: 'chl_reset' }), ...replies },
    });
    await app.user.type(await screen.findByLabelText('Email'), EMAIL);
    expect(screen.getByText(/^We will email you a code/)).toHaveTextContent(
      'If you sign in with an authenticator app, you also need its code',
    );
    await click(app, 'Email me a code');
    await app.user.type(await screen.findByLabelText('Code from the email'), '246810');
    await app.user.type(screen.getByLabelText('New password'), PASSWORD);
    return app;
  }
  const body = {
    challengeId: 'chl_reset',
    emailCode: '246810',
    password: PASSWORD,
    app: 'seller',
  };

  it("an account with no authenticator: the email's code is enough", async () => {
    const app = await openCodes({ passwordResetFinish: () => undefined });
    expect(screen.queryByLabelText('Code from your authenticator app')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use a recovery code' })).not.toBeInTheDocument();
    await click(app, 'Change password');
    expect(await screen.findByText(/^Your password is changed/)).toBeInTheDocument();
    expect(app.fake.inputs('passwordResetFinish')).toEqual([{ body }]);
  });

  it('an account that has one is asked once the server says so, with what was typed kept', async () => {
    const app = await openCodes({ passwordResetFinish: fails(asksForIt) });
    await click(app, 'Change password');
    expect(await screen.findByText(NEEDED)).toBeInTheDocument();
    expect(screen.getByLabelText('Code from the email')).toHaveValue('246810');
    expect(screen.getByLabelText('New password')).toHaveValue(PASSWORD);
    app.fake.reply('passwordResetFinish', () => undefined);
    await app.user.type(screen.getByLabelText('Code from your authenticator app'), '135790');
    await click(app, 'Change password');
    expect(await screen.findByText(/^Your password is changed/)).toBeInTheDocument();
    expect(app.fake.inputs('passwordResetFinish')).toEqual([
      { body },
      { body: { ...body, code: '135790' } },
    ]);
  });

  it('a recovery code does as well', async () => {
    const app = await openCodes({ passwordResetFinish: fails(asksForIt) });
    await click(app, 'Change password');
    await app.user.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    app.fake.reply('passwordResetFinish', () => undefined);
    await app.user.type(screen.getByLabelText('Recovery code'), 'ABCDE-23456');
    await click(app, 'Change password');
    await screen.findByText(/^Your password is changed/);
    expect(app.fake.inputs('passwordResetFinish').at(-1)).toEqual({
      body: { ...body, recoveryCode: 'ABCDE-23456' },
    });
  });

  it('a wrong code of the email says so, with no word of an authenticator', async () => {
    const app = await openCodes({ passwordResetFinish: fails(WRONG) });
    await click(app, 'Change password');
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    expect(screen.queryByText(/phone/)).not.toBeInTheDocument();
  });
});

describe('an authenticator by choice, on the Security page (D-554 rule 7)', () => {
  function openSecurity(replies: AppOptions['replies'] = {}, permissions?: string[]) {
    const clock = fakeClockAt();
    let has = false;
    const app = renderApp({
      app: 'seller',
      path: '/account/security',
      clock,
      replies: {
        currentSession: () =>
          sessionIn(clock, permissions ?? (has ? ['identity.authenticator.use'] : [])),
        deviceSessions: () => ({ sessions: [] }),
        authenticatorStart: () => ({ ...MADE, challengeId: 'chl_add' }),
        authenticatorAdd: () => {
          has = true;
          return { recoveryCodes: CODES };
        },
        ...replies,
      },
    });
    return {
      app,
      /** The account has one from now, whoever set it up. */
      hasOne: () => {
        has = true;
      },
    };
  }

  async function typePassword(app: App) {
    await app.user.type(await screen.findByLabelText('Your password'), PASSWORD);
    await click(app, 'Add an authenticator app');
  }

  it('the password, the first code, the recovery codes once, then new codes in its place', async () => {
    const { app } = openSecurity();
    expect(await screen.findByRole('heading', { name: 'Authenticator app' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recovery codes' })).not.toBeInTheDocument();
    await typePassword(app);
    expect(app.fake.inputs('authenticatorStart')).toEqual([{ body: { password: PASSWORD } }]);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '135790');
    expect(await screen.findByText('ABCDE-23456')).toBeInTheDocument();
    expect(app.fake.inputs('authenticatorAdd')).toEqual([
      { body: { challengeId: 'chl_add', code: '135790' } },
    ]);
    // The session is read again behind the page, and says so: the codes stay until they are saved.
    await app.readAgain('currentSession');
    expect(screen.getByText('ABCDE-23456')).toBeInTheDocument();
    await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    const devices = app.fake.inputs('deviceSessions').length;
    await click(app, 'Done');
    expect(await screen.findByRole('heading', { name: 'Recovery codes' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Authenticator app' })).not.toBeInTheDocument();
    expect(await screen.findByText('Your authenticator app is on')).toBeInTheDocument();
    expect(screen.queryByText(/you were not shown/)).not.toBeInTheDocument();
    expect(app.fake.inputs('deviceSessions').length).toBeGreaterThan(devices);
  });

  it('a wrong password says so at its field; "Not now" goes back to it', async () => {
    const { app } = openSecurity({
      authenticatorStart: fails(
        apiError(400, 'VALIDATION_FAILED', 'Check the form.', {
          details: { issues: [{ path: 'password', message: 'The password is not right.' }] },
        }),
      ),
    });
    await typePassword(app);
    expect(await screen.findByText('The password is not right.')).toBeInTheDocument();
    app.fake.reply('authenticatorStart', () => ({ ...MADE, challengeId: 'chl_add' }));
    await click(app, 'Add an authenticator app');
    await screen.findByLabelText('Code from your authenticator app');
    await click(app, 'Not now');
    expect(await screen.findByLabelText('Your password')).toHaveValue('');
  });

  it('a key that ran out asks for the password again, saying why', async () => {
    const { app } = openSecurity({ authenticatorAdd: fails(EXPIRED) });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '135790');
    expect(await screen.findByText('Too much time has passed. Sign in.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your password')).toBeInTheDocument();
  });

  it('its lost answer may have turned it on: then the page asks for new recovery codes', async () => {
    const { app, hasOne } = openSecurity({
      authenticatorAdd: lostOnce(() => Promise.reject(EXPIRED)),
    });
    await typePassword(app);
    await app.user.type(await screen.findByLabelText('Code from your authenticator app'), '135790');
    await screen.findByText('The server took too long to answer.');
    hasOne();
    await click(app, 'Turn it on');
    expect(
      await screen.findByText(/^Your authenticator app is on, but you were not shown/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make new recovery codes' })).toBeInTheDocument();
  });

  it('one that another tab added is there at the password already', async () => {
    const { app, hasOne } = openSecurity({
      authenticatorStart: fails(
        apiError(
          409,
          'IDENTITY_AUTHENTICATOR_EXISTS',
          'Your account has an authenticator already.',
        ),
      ),
    });
    await screen.findByLabelText('Your password');
    hasOne();
    await typePassword(app);
    expect(await screen.findByRole('heading', { name: 'Recovery codes' })).toBeInTheDocument();
  });

  it('an account that may do neither has no such card', async () => {
    const clock = fakeClockAt();
    openSecurity({
      currentSession: () =>
        sessionOf(clock, { app: 'seller', permissions: ['identity.session.read'] }),
    });
    expect(await screen.findByRole('heading', { name: 'Security' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Authenticator app' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Recovery codes' })).not.toBeInTheDocument();
  });
});

it('a page of the partner apps has no place in a staff app', () => {
  expect(partnerAppOf('seller')).toBe('seller');
  expect(() => partnerAppOf('master')).toThrow('master is not a partner app.');
});
