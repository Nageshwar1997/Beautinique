import { Button } from '@beautinique/frontend-components';
import { screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { useStepUp } from '../src/index.ts';
import {
  MINUTE,
  apiError,
  fakeClockAt,
  renderApp,
  sessionOf,
  type App,
  type AppOptions,
  type Reply,
  type RouteName,
} from './harness.tsx';

// DS-6.6: a 429's `Retry-After` holds every form of the sign-in, the setup, the reset and the
// security page: its button is off and counts down, and a whole code does not go out by itself.

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const PASSWORD = 'silver lantern meadow tide';
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const RECOVERY_CODE = 'ABCDE-23456';
const APP_CODE = 'Code from your authenticator app';

const type = async (app: App, label: string, text: string) => {
  await app.user.type(await screen.findByLabelText(label), text);
};
const press = async (app: App, name: string) => {
  await app.user.click(await screen.findByRole('button', { name }));
};

function StepUpPage() {
  const stepUp = useStepUp();
  return (
    <Button
      onPress={() => {
        stepUp.run(() => Promise.resolve(), 'Approve it').catch(() => undefined);
      }}
    >
      Approve
    </Button>
  );
}

const openCodes = async (app: App) => {
  await type(app, 'Work email', 'asha@example.com');
  await press(app, 'Email me a code');
};
const pasteToken = async (app: App) => {
  await type(app, 'Invite code or setup token', 'test-setup-token-aaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await press(app, 'Continue');
};
const signInTo = async (app: App) => {
  await type(app, 'Work email', 'asha@example.com');
  await type(app, 'Password', PASSWORD);
  await press(app, 'Continue');
};

interface Case {
  form: string;
  path: string;
  route: RouteName;
  /** Fills the form and sends it. */
  send: (app: App) => Promise<void>;
  /** The button once the wait is over. */
  button: string;
}

const CASES: readonly Case[] = [
  {
    form: 'the password',
    path: '/sign-in',
    route: 'signInPassword',
    send: signInTo,
    button: 'Continue',
  },
  {
    form: 'the code of the sign-in',
    path: '/sign-in',
    route: 'signInAuthenticator',
    send: async (app) => {
      await signInTo(app);
      await type(app, APP_CODE, '111111');
    },
    button: 'Sign in',
  },
  {
    form: 'the setup token',
    path: '/setup',
    route: 'setupAuthenticator',
    send: pasteToken,
    button: 'Continue',
  },
  {
    form: 'the end of the setup',
    path: '/setup',
    route: 'setupFinish',
    send: async (app) => {
      await pasteToken(app);
      await type(app, 'New password', PASSWORD);
      await type(app, APP_CODE, '111111');
      await press(app, 'Finish setup');
    },
    button: 'Finish setup',
  },
  {
    form: 'the email of the reset',
    path: '/reset-password',
    route: 'passwordResetCode',
    send: openCodes,
    button: 'Email me a code',
  },
  {
    form: 'the end of the reset',
    path: '/reset-password',
    route: 'passwordResetFinish',
    send: async (app) => {
      await openCodes(app);
      await type(app, 'Code from the email', '222222');
      await type(app, 'New password', PASSWORD);
      await type(app, APP_CODE, '111111');
      await press(app, 'Change password');
    },
    button: 'Change password',
  },
  {
    form: 'the step-up',
    path: '/',
    route: 'stepUp',
    send: async (app) => {
      await press(app, 'Approve');
      await type(app, APP_CODE, '111111');
    },
    button: 'Confirm',
  },
  {
    form: 'new recovery codes',
    path: '/account/security',
    route: 'newRecoveryCodes',
    send: async (app) => {
      await type(app, APP_CODE, '111111');
      await press(app, 'Make new recovery codes');
    },
    button: 'Make new recovery codes',
  },
];

function open(path: string, replies: Partial<Record<RouteName, Reply>>, clock = fakeClockAt()) {
  const all: AppOptions['replies'] = {
    signInPassword: () => ({ challengeId: 'chl_test_1' }),
    setupAuthenticator: () => ({
      email: 'new.staff@example.com',
      secret: SECRET,
      otpauthUri: `otpauth://totp/x?secret=${SECRET}`,
    }),
    passwordResetCode: () => ({ challengeId: 'chl_reset_1' }),
    currentSession: () => sessionOf(clock),
    deviceSessions: () => ({ sessions: [] }),
    ...replies,
  };
  const app = renderApp({ path, clock, replies: all, home: <StepUpPage /> });
  return { app, clock };
}

const limited = () =>
  Promise.reject(
    apiError(429, 'RATE_LIMITED', 'Too many tries. Wait a moment, then try again.', {
      retryAfterSeconds: 60,
    }),
  );

describe('a form that the server asks to wait (DS-6.6)', () => {
  it.each(CASES)(
    '$form: its button counts down, then works again',
    async ({ path, route, send, button }) => {
      const { app, clock } = open(path, { [route]: limited });
      await send(app);
      const waiting = await screen.findByRole('button', { name: 'Try again in 1:00' });
      expect(waiting).toBeDisabled();
      expect(
        screen.getByText('Too many tries. Wait a moment, then try again.'),
      ).toBeInTheDocument();
      expect(app.fake.inputs(route)).toHaveLength(1);

      clock.advance(MINUTE);
      const again = await screen.findByRole('button', { name: button }, { timeout: 3000 });
      expect(again).toBeEnabled();
      await app.user.click(again);
      await waitFor(() => {
        expect(app.fake.inputs(route)).toHaveLength(2);
      });
    },
    15_000,
  );

  it.each(CASES.filter(({ form }) => form === 'the code of the sign-in' || form === 'the step-up'))(
    '$form: a whole code typed while it waits is not sent, and goes with the button after it',
    async ({ path, route, send, button }) => {
      const { app, clock } = open(path, { [route]: limited });
      await send(app);
      await screen.findByRole('button', { name: 'Try again in 1:00' });
      const field = screen.getByLabelText(APP_CODE);
      for (const code of ['222222', '333333']) {
        await app.user.clear(field);
        await app.user.type(field, code);
        await app.user.keyboard('{Enter}');
      }
      expect(app.fake.inputs(route)).toHaveLength(1);

      clock.advance(MINUTE);
      await app.user.click(await screen.findByRole('button', { name: button }, { timeout: 3000 }));
      await waitFor(() => {
        expect(app.fake.inputs(route)).toHaveLength(2);
      });
      expect(JSON.stringify(app.fake.inputs(route)[1])).toContain('333333');
    },
    15_000,
  );

  it('the wait holds for the other kind of code too: the sign-in, the reset and the step-up', async () => {
    const waiting = () => screen.findByRole('button', { name: 'Try again in 1:00' });
    for (const form of ['the code of the sign-in', 'the end of the reset', 'the step-up']) {
      const one = CASES.find((item) => item.form === form);
      if (one === undefined) throw new Error(form);
      const { app } = open(one.path, { [one.route]: limited });
      await one.send(app);
      await waiting();
      await press(app, 'Use a recovery code');
      expect(await waiting()).toBeDisabled();
      await app.user.type(
        await screen.findByRole('textbox', { name: 'Recovery code' }),
        `${RECOVERY_CODE}{Enter}`,
      );
      expect(app.fake.inputs(one.route)).toHaveLength(1);
      app.unmount();
    }
  }, 20_000);

  it('the step-up asked for again still waits, and "Cancel" is never off', async () => {
    const { app } = open('/', { stepUp: limited });
    await press(app, 'Approve');
    await type(app, APP_CODE, '111111');
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(await within(dialog).findByRole('button', { name: 'Try again in 1:00' })).toBeDisabled();
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await press(app, 'Approve');
    expect(await screen.findByRole('button', { name: 'Try again in 1:00' })).toBeDisabled();
  });
});

describe('a server that is busy: a 503 with Retry-After (DS-6.6)', () => {
  const busy = () =>
    Promise.reject(
      apiError(503, 'SERVICE_UNAVAILABLE', 'The service is busy. Try again in a moment.', {
        retryAfterSeconds: 5,
      }),
    );

  it.each(CASES)(
    '$form: it says to try again, never that something typed is wrong',
    async ({ path, route, send, button }) => {
      const { app, clock } = open(path, { [route]: busy });
      await send(app);
      expect(await screen.findByRole('button', { name: 'Try again in 0:05' })).toBeDisabled();
      expect(screen.getByText('The service is busy. Try again in a moment.')).toBeInTheDocument();
      expect(
        screen.queryByText(/not right|no longer works|newest code|Check the code/),
      ).not.toBeInTheDocument();
      for (const field of screen.getAllByRole('textbox')) {
        expect(field).not.toHaveAttribute('aria-invalid', 'true');
      }
      // What was typed is still there, so one press is all it takes.
      clock.advance(5000);
      await app.user.click(await screen.findByRole('button', { name: button }, { timeout: 3000 }));
      await waitFor(() => {
        expect(app.fake.inputs(route)).toHaveLength(2);
      });
      expect(app.fake.inputs(route)[1]).toEqual(app.fake.inputs(route)[0]);
    },
    15_000,
  );
});
