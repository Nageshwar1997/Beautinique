import { formatTime } from '@beautinique/shared-clock';
import { screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAX_CODES, RESEND_AFTER_MS } from '../src/index.ts';
import {
  MINUTE,
  apiError,
  fails,
  fakeClockAt,
  renderApp,
  type App,
  type AppOptions,
} from './harness.tsx';

// D-188, D-491, D-504 rule 7: the staff password reset, a code by email and the authenticator.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const NEW_PASSWORD = 'silver lantern meadow tide';

function openReset(replies: AppOptions['replies'] = {}) {
  const clock = fakeClockAt();
  let codes = 0;
  const app = renderApp({
    path: '/reset-password',
    clock,
    replies: {
      passwordResetCode: () => {
        codes += 1;
        return { challengeId: `chl_reset_${String(codes)}` };
      },
      passwordResetFinish: () => undefined,
      ...replies,
    },
  });
  return { app, clock };
}

async function askForCode(app: App, email = 'ravi@example.com') {
  await app.user.type(await screen.findByLabelText('Work email'), email);
  await app.user.click(screen.getByRole('button', { name: 'Email me a code' }));
  await screen.findByText('Step 2 of 2: the codes');
  // The step's line changes at once, its form comes when the one before has left.
  await screen.findByLabelText('Code from the email');
}

async function fillCodes(app: App, proof = '123456') {
  await app.user.type(screen.getByLabelText('Code from the email'), '246810');
  await app.user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
  await app.user.type(screen.getByLabelText('Code from your authenticator app'), proof);
}

describe('the password reset', () => {
  it('the same answer for any email, and when the code ends (SR-019, DS-10.3)', async () => {
    const { app, clock } = openReset();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reset your password' }),
    ).toBeInTheDocument();
    await askForCode(app);
    expect(app.fake.inputs('passwordResetCode')).toEqual([
      { body: { email: 'ravi@example.com', app: 'master' } },
    ]);
    const expires = formatTime(new Date(clock.now().getTime() + 10 * MINUTE));
    expect(
      screen.getByText(/If an account exists, we've sent a code to/).closest('[role="alert"], div'),
    ).toHaveTextContent(
      `If an account exists, we've sent a code to ravi@example.com. Code expires at ${expires}.`,
    );
    expect(screen.getByRole('button', { name: 'Resend code in 1:00' })).toBeDisabled();
  });

  it('the codes and the new password, then sign-in with the email and a note', async () => {
    const { app } = openReset();
    await askForCode(app);
    await fillCodes(app);
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(
      await screen.findByText('Your password is changed. Sign in with your new password.'),
    ).toBeInTheDocument();
    expect(app.fake.inputs('passwordResetFinish')).toEqual([
      {
        body: {
          challengeId: 'chl_reset_1',
          emailCode: '246810',
          password: NEW_PASSWORD,
          app: 'master',
          code: '123456',
        },
      },
    ]);
    expect(app.where()).toBe('/sign-in');
    expect(screen.getByLabelText('Work email')).toHaveValue('ravi@example.com');
  });

  it('a recovery code instead, keeping what was typed', async () => {
    const { app } = openReset();
    await askForCode(app);
    await app.user.type(screen.getByLabelText('Code from the email'), '246810');
    await app.user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await app.user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    expect(screen.getByLabelText('Code from the email')).toHaveValue('246810');
    expect(screen.getByLabelText('New password')).toHaveValue(NEW_PASSWORD);
    await app.user.type(screen.getByRole('textbox', { name: 'Recovery code' }), 'ABCDE-23456');
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    await screen.findByText('Your password is changed. Sign in with your new password.');
    expect(app.fake.inputs('passwordResetFinish')).toEqual([
      {
        body: {
          challengeId: 'chl_reset_1',
          emailCode: '246810',
          password: NEW_PASSWORD,
          app: 'master',
          recoveryCode: 'ABCDE-23456',
        },
      },
    ]);
  });

  it('checks the new password by its length in characters, before a call', async () => {
    const { app } = openReset();
    await askForCode(app);
    await app.user.type(screen.getByLabelText('Code from the email'), '246810');
    await app.user.type(screen.getByLabelText('New password'), 'short words');
    await app.user.type(screen.getByLabelText('Code from your authenticator app'), '123456');
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Use at least 12 characters.')).toBeInTheDocument();
    expect(app.fake.inputs('passwordResetFinish')).toHaveLength(0);
  });

  it('a wrong code: check both codes', async () => {
    const { app } = openReset({
      passwordResetFinish: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
    });
    await askForCode(app);
    await fillCodes(app);
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Check the code from the email too. Check that the time on your phone is right, then try the newest code.',
      ),
    ).toBeInTheDocument();
  });

  it("the server's word on the recovery code shows under the one proof field", async () => {
    const { app } = openReset({
      passwordResetFinish: fails(
        apiError(400, 'VALIDATION_FAILED', 'Check the form.', {
          details: { issues: [{ path: 'recoveryCode', message: 'This is not a recovery code.' }] },
        }),
      ),
    });
    await askForCode(app);
    await app.user.type(screen.getByLabelText('Code from the email'), '246810');
    await app.user.type(screen.getByLabelText('New password'), NEW_PASSWORD);
    await app.user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    const field = screen.getByRole('textbox', { name: 'Recovery code' });
    await app.user.type(field, 'ABCDE-23456');
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('This is not a recovery code.')).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
  });

  it('a reset that ran out starts again from the email, kept', async () => {
    const { app } = openReset({
      passwordResetFinish: fails(
        apiError(
          400,
          'IDENTITY_CHALLENGE_EXPIRED',
          'This step has run out of time or tries. Start again.',
        ),
      ),
    });
    await askForCode(app);
    await fillCodes(app);
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(
      await screen.findByText('This step has run out of time or tries. Start again.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 2: your email')).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveValue('ravi@example.com');
  });

  it('a try without an answer may have changed the password: sign-in says so', async () => {
    const { app } = openReset({
      passwordResetFinish: fails(
        apiError(0, 'TIMEOUT', 'The server took too long to answer. Try again.'),
      ),
    });
    await askForCode(app);
    await fillCodes(app);
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    await screen.findByText('The server took too long to answer. Try again.');
    // The first try spent the codes.
    app.fake.reply(
      'passwordResetFinish',
      fails(
        apiError(
          400,
          'IDENTITY_CHALLENGE_EXPIRED',
          'This step has run out of time or tries. Start again.',
        ),
      ),
    );
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(
      await screen.findByText(
        'Your password may be changed: the last answer did not reach us. Sign in with the new one, and reset it again if that does not work.',
      ),
    ).toBeInTheDocument();
    expect(app.where()).toBe('/sign-in');
    expect(screen.getByLabelText('Work email')).toHaveValue('ravi@example.com');
  });

  it('a new code after a minute, three codes in all; the new code is a new form', async () => {
    const { app, clock } = openReset();
    await askForCode(app);
    await app.user.type(screen.getByLabelText('Code from the email'), '111111');
    for (let sent = 2; sent <= MAX_CODES; sent += 1) {
      clock.advance(RESEND_AFTER_MS);
      await app.user.click(
        await screen.findByRole('button', { name: 'Resend code' }, { timeout: 3000 }),
      );
      await screen.findByText('Step 2 of 2: the codes');
      expect(screen.getByLabelText('Code from the email')).toHaveValue('');
      if (sent < MAX_CODES) {
        expect(screen.getByRole('button', { name: 'Resend code in 1:00' })).toBeDisabled();
      }
    }
    expect(app.fake.inputs('passwordResetCode')).toHaveLength(MAX_CODES);
    expect(screen.getByText('You can ask for a new code again later.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Resend code/ })).not.toBeInTheDocument();
    await fillCodes(app);
    await app.user.click(screen.getByRole('button', { name: 'Change password' }));
    await screen.findByText('Your password is changed. Sign in with your new password.');
    expect(app.fake.inputs('passwordResetFinish')[0]).toMatchObject({
      body: { challengeId: `chl_reset_${String(MAX_CODES)}` },
    });
  }, 15_000);

  it('a refused resend says why, and waits for Retry-After', async () => {
    const { app, clock } = openReset();
    await askForCode(app);
    app.fake.reply(
      'passwordResetCode',
      fails(
        apiError(429, 'RATE_LIMITED', 'Too many tries. Wait a moment, then try again.', {
          retryAfterSeconds: 120,
        }),
      ),
    );
    clock.advance(RESEND_AFTER_MS);
    await app.user.click(
      await screen.findByRole('button', { name: 'Resend code' }, { timeout: 3000 }),
    );
    expect(
      await screen.findByText('Too many tries. Wait a moment, then try again.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend code in 2:00' })).toBeDisabled();
  });

  it('an email off the allowlist is told so at once', async () => {
    const { app } = openReset({
      passwordResetCode: fails(
        apiError(
          403,
          'IDENTITY_NOT_ALLOWLISTED',
          'This is a demo store: only invited emails can have an account.',
        ),
      ),
    });
    await app.user.type(await screen.findByLabelText('Work email'), 'someone@gmail.com');
    await app.user.click(screen.getByRole('button', { name: 'Email me a code' }));
    expect(
      await screen.findByText('This is a demo store: only invited emails can have an account.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });
});
