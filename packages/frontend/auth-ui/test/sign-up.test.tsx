import { DATA_NOTICE_VERSIONS } from '@beautinique/shared-contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MAX_SIGN_UP_CODES } from '../src/sign-up/index.ts';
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

// D-551: a seller makes the account at one go, and what the pages of the sign-in say to a partner.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const EMAIL = 'asha@example.com';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const MADE = { email: EMAIL, secret: SECRET, otpauthUri: `otpauth://totp/x?secret=${SECRET}` };
const CODES = Array.from(
  { length: 10 },
  (_, index) => `ABCD${String.fromCharCode(65 + index)}-23456`,
);
const PASSWORD = 'silver lantern meadow tide';
const PAUSED = 'New sign-ups are paused.';
const expired = apiError(
  400,
  'IDENTITY_CHALLENGE_EXPIRED',
  'This step has run out of time or tries. Start again.',
);
const paused = apiError(503, 'IDENTITY_SIGN_UPS_PAUSED', PAUSED);

const openSignUp = (replies: AppOptions['replies'] = {}, clock = fakeClockAt()) => {
  let asked = 0;
  return renderApp({
    app: 'seller',
    path: '/sign-up',
    clock,
    replies: {
      signUpState: () => ({ paused: null }),
      signUpCode: () => {
        asked += 1;
        return { challengeId: `challenge-${String(asked)}` };
      },
      signUpEmail: () => MADE,
      signUpFinish: () => ({ recoveryCodes: CODES }),
      ...replies,
    },
  });
};

const press = async (app: App, name: string) => {
  await app.user.click(await screen.findByRole('button', { name }));
};
const adultTick = () => screen.findByRole('checkbox', { name: 'I am 18 or older' });
const noticeTick = () => screen.findByRole('checkbox', { name: /I have read the Data notice/ });

async function typePerson(app: App) {
  await app.user.type(await screen.findByLabelText('Your full name'), 'Asha Rao');
  await app.user.type(screen.getByLabelText('Email'), EMAIL);
}
async function askCode(app: App) {
  await typePerson(app);
  await app.user.click(await adultTick());
  await app.user.click(await noticeTick());
  await press(app, 'Email me a code');
}
const typeEmailCode = async (app: App, code = '123456') => {
  await app.user.type(await screen.findByLabelText('Code from the email'), code);
};
async function finish(app: App, password = PASSWORD) {
  await app.user.type(await screen.findByLabelText('Password'), password);
  await app.user.type(screen.getByLabelText('Code from your authenticator app'), '654321');
  await press(app, 'Create my account');
}

describe('the sign-up, step by step', () => {
  it('the person, the code, the authenticator, the recovery codes, then sign-in', async () => {
    const app = openSignUp();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Create your account' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 4: your name and email')).toBeInTheDocument();
    await askCode(app);
    expect(app.fake.inputs('signUpCode')).toEqual([
      {
        body: {
          name: 'Asha Rao',
          email: EMAIL,
          app: 'seller',
          adult: true,
          noticeVersion: DATA_NOTICE_VERSIONS.seller,
        },
      },
    ]);

    expect(await screen.findByText('Step 2 of 4: the code from the email')).toBeInTheDocument();
    // Six digits go out by themselves.
    await typeEmailCode(app);
    await waitFor(() => {
      expect(app.fake.inputs('signUpEmail')).toEqual([
        { body: { challengeId: 'challenge-1', emailCode: '123456', app: 'seller' } },
      ]);
    });

    expect(await screen.findByText('Step 3 of 4: password and authenticator')).toBeInTheDocument();
    // 30 minutes from 7:00 pm in India.
    expect(await screen.findByText(/Your email is confirmed\. Finish by 7:30/)).toBeInTheDocument();
    expect(screen.getByText(/Making the account of/)).toHaveTextContent(EMAIL);
    expect(screen.getByRole('img', { name: /^QR code of the key/ })).toBeInTheDocument();
    await finish(app);
    expect(app.fake.inputs('signUpFinish')).toEqual([
      {
        body: { challengeId: 'challenge-1', password: PASSWORD, code: '654321', app: 'seller' },
      },
    ]);

    const list = await screen.findByRole('list', { name: 'Recovery codes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    // Codes that are not saved yet have no way out beside them.
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    await app.user.click(screen.getByRole('checkbox', { name: 'I saved them' }));
    await press(app, 'Continue to sign in');
    expect(
      await screen.findByText('Your account is ready. Sign in with your new password.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(app.where()).toBe('/sign-in');
  });

  it('D-515: every step says that it is a demo, and the way to sign in is beside it', async () => {
    const app = openSignUp();
    const expectFooter = async (step: string) => {
      expect(await screen.findByText(step)).toBeInTheDocument();
      expect(
        screen.getByText('This is a demo: it has no real payments, sales or deliveries.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
    };
    await expectFooter('Step 1 of 4: your name and email');
    await askCode(app);
    await expectFooter('Step 2 of 4: the code from the email');
    await typeEmailCode(app);
    await expectFooter('Step 3 of 4: password and authenticator');
  });

  it('D-255: both ticks start empty, and without them nothing goes out', async () => {
    const app = openSignUp();
    expect(await adultTick()).not.toBeChecked();
    expect(await noticeTick()).not.toBeChecked();
    await typePerson(app);
    await press(app, 'Email me a code');
    expect(
      await screen.findByText('An account is only for a person of 18 or older.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Read the Data notice, then tick this.')).toBeInTheDocument();
    expect(app.fake.inputs('signUpCode')).toHaveLength(0);
  });

  it('the Data notice opens in a page of its own, and does not tick the box', async () => {
    openSignUp();
    const link = await screen.findByRole('link', { name: /Data notice/ });
    expect(link).toHaveAttribute('href', '/data-notice');
    expect(link).toHaveAttribute('target', '_blank');
    // The page's own click: user-event's presses a label's box for a link in it too, no browser does.
    act(() => {
      link.click();
    });
    expect(await noticeTick()).not.toBeChecked();
  });

  it('a notice that changed since shows under its tick', async () => {
    const message = 'The Data notice has changed. Reload this page and read it again.';
    const app = openSignUp({
      signUpCode: fails(
        apiError(400, 'VALIDATION_FAILED', 'Check the fields.', {
          details: { issues: [{ path: 'noticeVersion', message }] },
        }),
      ),
    });
    await askCode(app);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(await noticeTick()).toHaveAttribute('aria-invalid', 'true');
  });

  it('SR-018: an email outside the allowlist is told of the demo store', async () => {
    const message = 'This is a demo store. New accounts are only for invited testers.';
    const app = openSignUp({
      signUpCode: fails(apiError(403, 'IDENTITY_NOT_ALLOWLISTED', message)),
    });
    await askCode(app);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
  });

  it('SR-020: the limit of the day counts down in hours', async () => {
    const app = openSignUp({
      signUpCode: fails(
        apiError(429, 'RATE_LIMITED', 'Too many tries.', {
          retryAfterSeconds: 11 * 3600 + 20 * 60,
        }),
      ),
    });
    await askCode(app);
    expect(await screen.findByRole('button', { name: 'Try again in 11 h 20 min' })).toBeDisabled();
  });
});

describe('SR-019: the page never says whether the email has an account', () => {
  it('its words are of an email, not of a code that was sent', async () => {
    const app = openSignUp();
    await askCode(app);
    expect(await screen.findByText(/We've sent an email to/)).toHaveTextContent(
      `We've sent an email to ${EMAIL}. Its code works until 7:10 pm, in this browser only.`,
    );
  });

  it('a wrong code says so and can be typed again', async () => {
    const app = openSignUp({
      signUpEmail: fails(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
    });
    await askCode(app);
    await typeEmailCode(app);
    expect(await screen.findByText('The code is not right.')).toBeInTheDocument();
    expect(screen.getByText('Step 2 of 4: the code from the email')).toBeInTheDocument();
  });

  it('after the last try the form comes back as it was typed, saying to start again', async () => {
    const app = openSignUp({ signUpEmail: fails(expired) });
    await askCode(app);
    await typeEmailCode(app);
    expect(await screen.findByText(/^This sign-up ran out of time/)).toBeInTheDocument();
    expect(await screen.findByLabelText('Your full name')).toHaveValue('Asha Rao');
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
  });
});

describe('"Resend code"', () => {
  it('sends the same again after its wait, and the new code is the one that counts', async () => {
    const clock = fakeClockAt();
    const app = openSignUp({}, clock);
    await askCode(app);
    expect(await screen.findByRole('button', { name: /^Resend code in/ })).toBeDisabled();
    for (let codes = 2; codes <= MAX_SIGN_UP_CODES; codes += 1) {
      clock.advance(MINUTE);
      const resend = await screen.findByRole('button', { name: 'Resend code' }, { timeout: 3000 });
      await app.user.click(resend);
      await waitFor(() => {
        expect(app.fake.inputs('signUpCode')).toHaveLength(codes);
      });
    }
    const [first, ...others] = app.fake.inputs('signUpCode');
    for (const other of others) expect(other).toEqual(first);
    // As many as a mailbox gets in a day: then no more from this page.
    expect(await screen.findByText('You can ask for a new code again later.')).toBeInTheDocument();
    await typeEmailCode(app);
    await waitFor(() => {
      expect(app.fake.inputs('signUpEmail')).toEqual([
        {
          body: {
            challengeId: `challenge-${String(MAX_SIGN_UP_CODES)}`,
            emailCode: '123456',
            app: 'seller',
          },
        },
      ]);
    });
  });
});

describe('the check of a code and "Resend code" go one at a time', () => {
  const resendButton = () =>
    screen.findByRole('button', { name: 'Resend code' }, { timeout: 3000 });

  it('while the code is checked no new one can be asked for: it would end this sign-up', async () => {
    const clock = fakeClockAt();
    const { promise, resolve } = Promise.withResolvers<typeof MADE>();
    const app = openSignUp({ signUpEmail: () => promise }, clock);
    await askCode(app);
    await screen.findByText('Step 2 of 4: the code from the email');
    clock.advance(MINUTE);
    expect(await resendButton()).toBeEnabled();
    await typeEmailCode(app);
    await waitFor(() => {
      expect(app.fake.inputs('signUpEmail')).toHaveLength(1);
    });
    expect(await resendButton()).toBeDisabled();
    resolve(MADE);
    expect(await screen.findByText('Step 3 of 4: password and authenticator')).toBeInTheDocument();
    expect(app.fake.inputs('signUpCode')).toHaveLength(1);
  });

  it('while a new code is on its way the old one does not go out, and the new one does', async () => {
    const clock = fakeClockAt();
    const { promise, resolve } = Promise.withResolvers<{ challengeId: string }>();
    let asked = 0;
    const app = openSignUp(
      {
        signUpCode: () => {
          asked += 1;
          return asked === 1 ? { challengeId: 'challenge-1' } : promise;
        },
      },
      clock,
    );
    await askCode(app);
    await screen.findByText('Step 2 of 4: the code from the email');
    clock.advance(MINUTE);
    await app.user.click(await resendButton());
    await typeEmailCode(app, '111111');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(app.fake.inputs('signUpEmail')).toHaveLength(0);
    resolve({ challengeId: 'challenge-2' });
    await waitFor(() => {
      expect(screen.getByLabelText('Code from the email')).toHaveValue('');
    });
    await typeEmailCode(app, '222222');
    await waitFor(() => {
      expect(app.fake.inputs('signUpEmail')).toEqual([
        { body: { challengeId: 'challenge-2', emailCode: '222222', app: 'seller' } },
      ]);
    });
  });
});

describe('SR-009: sign-ups are paused', () => {
  it('the page says so in place of the form, with the way to sign in', async () => {
    openSignUp({ signUpState: () => ({ paused: PAUSED }) });
    expect(await screen.findByText(new RegExp(`^${PAUSED}`))).toBeInTheDocument();
    expect(screen.queryByLabelText('Your full name')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('the form is there while the server has not said, or does not answer', async () => {
    openSignUp({
      signUpState: fails(apiError(0, 'NETWORK_ERROR', "The server can't be reached.")),
    });
    expect(await screen.findByLabelText('Your full name')).toBeInTheDocument();
  });

  it.each(['signUpCode', 'signUpEmail'] as const)('refused at %s: the same words', async (step) => {
    const app = openSignUp({ [step]: fails(paused) });
    await askCode(app);
    if (step === 'signUpEmail') await typeEmailCode(app);
    expect(await screen.findByText(new RegExp(`^${PAUSED}`))).toBeInTheDocument();
  });

  it('refused at the last step: the form stays, to try again once they are on', async () => {
    let tries = 0;
    const app = openSignUp({
      signUpFinish: () => {
        tries += 1;
        return tries === 1 ? Promise.reject(paused) : { recoveryCodes: CODES };
      },
    });
    await askCode(app);
    await typeEmailCode(app);
    await finish(app);
    expect(await screen.findByText(PAUSED)).toBeInTheDocument();
    await press(app, 'Create my account');
    expect(await screen.findByRole('list', { name: 'Recovery codes' })).toBeInTheDocument();
  });
});

describe('the last step', () => {
  it('a sign-up that ran out goes back to the form, saying so', async () => {
    const app = openSignUp({ signUpFinish: fails(expired) });
    await askCode(app);
    await typeEmailCode(app);
    await finish(app);
    expect(await screen.findByText(/^This sign-up ran out of time/)).toBeInTheDocument();
    expect(app.where()).toBe('/sign-up');
  });

  it('its lost answer may have made the account: sign-in says so, with the email', async () => {
    let tries = 0;
    const app = openSignUp({
      signUpFinish: () => {
        tries += 1;
        return Promise.reject(
          tries === 1 ? apiError(0, 'TIMEOUT', 'The server took too long to answer.') : expired,
        );
      },
    });
    await askCode(app);
    await typeEmailCode(app);
    await finish(app);
    await screen.findByText('The server took too long to answer.');
    await press(app, 'Create my account');
    expect(await screen.findByText(/^Your account may be ready/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL);
    expect(app.where()).toBe('/sign-in');
  });
});

describe('what the shared pages say to a partner (D-551 rule 7)', () => {
  it('sign-in: "Email", the sign-up, and the setup only for a token', async () => {
    renderApp({ app: 'seller', path: '/sign-in' });
    expect(await screen.findByLabelText('Email')).toBeInTheDocument();
    expect(screen.queryByText(/Work email/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your account' })).toHaveAttribute(
      'href',
      '/sign-up',
    );
    expect(screen.getByRole('link', { name: 'Set up your account again' })).toHaveAttribute(
      'href',
      '/setup',
    );
  });

  it('sign-in of a staff app has no sign-up', async () => {
    renderApp({ path: '/sign-in' });
    expect(await screen.findByRole('link', { name: 'Set up your account' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument();
  });

  it('the setup asks for the token of a reset, and speaks of no invite', async () => {
    renderApp({ app: 'seller', path: '/setup' });
    expect(await screen.findByLabelText('Setup token')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3: your setup token')).toBeInTheDocument();
    expect(screen.queryByText(/invite/i)).not.toBeInTheDocument();
  });

  it.each([
    ['seller', 60],
    ['master', 5],
  ] as const)('D-181: %s tells the server of an act every %i minutes', async (name, every) => {
    const clock = fakeClockAt();
    const now = clock.now().getTime();
    const app = renderApp({
      app: name,
      clock,
      replies: {
        currentSession: () =>
          sessionOf(clock, {
            app: name,
            permissions: ['identity.session.read'],
            idleExpiresAt: new Date(now + 7 * 24 * 60 * MINUTE).toISOString(),
            endsAt: new Date(now + 30 * 24 * 60 * MINUTE).toISOString(),
          }),
      },
    });
    const page = await screen.findByRole('heading', { name: 'Welcome' });
    clock.advance((every - 1) * MINUTE);
    await app.user.click(page);
    expect(app.fake.inputs('currentSession')).toHaveLength(1);
    clock.advance(MINUTE);
    await app.user.click(page);
    await waitFor(() => {
      expect(app.fake.inputs('currentSession')).toHaveLength(2);
    });
  });
});
