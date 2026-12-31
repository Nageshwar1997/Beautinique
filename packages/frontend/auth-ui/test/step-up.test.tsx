import { createServerClock } from '@beautinique/frontend-api-client';
import { Button } from '@beautinique/frontend-components';
import { systemClock, type Clock } from '@beautinique/shared-clock';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { STEP_UP_MARGIN_MS, StepUpCancelled, isStepUpCancelled, useStepUp } from '../src/index.ts';
import { MINUTE, apiError, renderApp, sessionOf, type App, type AppOptions } from './harness.tsx';

// D-185, DS-10.2, D-504 rule 4: the step-up before an action that needs a fresh code.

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

const ACTION = 'Reset the authenticator of ravi@example.com';
const CODE_MESSAGE = 'Enter the 6-digit code from your authenticator app';
const STEP_UP_REQUIRED = apiError(
  403,
  'STEP_UP_REQUIRED',
  'Enter a new code from your authenticator app.',
);

/** A page with one action that needs a step-up: what it sent, and how it ended. */
function ActionPage({ send, twice = false }: { send: () => Promise<string>; twice?: boolean }) {
  const stepUp = useStepUp();
  const [outcome, setOutcome] = useState<string[]>([]);
  const go = () =>
    stepUp.run(send, ACTION).then(
      (answer) => {
        setOutcome((all) => [...all, `done: ${answer}`]);
      },
      (error: unknown) => {
        setOutcome((all) => [
          ...all,
          isStepUpCancelled(error) ? 'cancelled' : `failed: ${(error as Error).message}`,
        ]);
      },
    );
  return (
    <div>
      <h1>Actions</h1>
      <Button
        onPress={() => {
          void go();
          if (twice) void go();
        }}
      >
        Reset
      </Button>
      <ul aria-label="Outcome">
        {outcome.map((line, index) => (
          <li key={`${String(index)}:${line}`}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function openAction(
  options: {
    send?: () => Promise<string>;
    stepUpUntil?: string | null;
    twice?: boolean;
    replies?: AppOptions['replies'];
    clock?: Clock;
  } = {},
) {
  const send = vi.fn(options.send ?? (() => Promise.resolve('reset')));
  const app = renderApp({
    home: <ActionPage send={send} {...(options.twice ? { twice: true } : {})} />,
    replies: {
      currentSession: () => sessionOf(systemClock, { stepUpUntil: options.stepUpUntil ?? null }),
      stepUp: () => ({
        stepUpUntil: new Date(systemClock.now().getTime() + 5 * MINUTE).toISOString(),
        recoveryCodesLeft: 10,
      }),
      ...options.replies,
    },
    ...(options.clock ? { clock: options.clock } : {}),
  });
  open.push(app);
  return { app, send };
}

const outcome = () => within(screen.getByRole('list', { name: 'Outcome' }));

async function press(app: App) {
  await app.user.click(await screen.findByRole('button', { name: 'Reset' }));
}

describe('the step-up', () => {
  it('a code that is still fresh: the action goes at once', async () => {
    const until = new Date(systemClock.now().getTime() + 2 * MINUTE).toISOString();
    const { app, send } = openAction({ stepUpUntil: until });
    await press(app);
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
    expect(send).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a code about to end counts as gone (the margin)', async () => {
    const until = new Date(systemClock.now().getTime() + STEP_UP_MARGIN_MS - 1_000).toISOString();
    const { app, send } = openAction({ stepUpUntil: until });
    await press(app);
    expect(await screen.findByRole('dialog', { name: "Confirm it's you" })).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('asks first, names the action, then sends it; the next one goes at once', async () => {
    const { app, send } = openAction();
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    expect(dialog).toHaveTextContent(ACTION);
    expect(dialog).toHaveTextContent(
      "Enter the code from your authenticator app. It confirms it's you for 5 minutes.",
    );
    // The code is all it asks, so the field has the focus as it opens (and a phone its number keys).
    expect(within(dialog).getByLabelText('Code from your authenticator app')).toHaveFocus();
    await app.user.keyboard('123456');
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
    expect(app.fake.inputs('stepUp')).toEqual([{ body: { code: '123456' } }]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(await within(region).findAllByText('Verified for 5 minutes')).not.toHaveLength(0);
    // The session in the cache has the new end of the step-up.
    await press(app);
    await waitFor(() => {
      expect(send).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("the server's 403 asks, then sends the same request once more", async () => {
    let tries = 0;
    const until = new Date(systemClock.now().getTime() + 2 * MINUTE).toISOString();
    const { app, send } = openAction({
      stepUpUntil: until,
      send: () => {
        tries += 1;
        return tries === 1 ? Promise.reject(STEP_UP_REQUIRED) : Promise.resolve('reset');
      },
    });
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(
      within(dialog).getByLabelText('Code from your authenticator app'),
      '123456',
    );
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('Cancel: the action does not go', async () => {
    const { app, send } = openAction();
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await outcome().findByText('cancelled')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
    expect(isStepUpCancelled(new StepUpCancelled())).toBe(true);
    expect(isStepUpCancelled(new Error('other'))).toBe(false);
  });

  it('Escape closes it like Cancel', async () => {
    const { app } = openAction();
    await press(app);
    await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.keyboard('{Escape}');
    expect(await outcome().findByText('cancelled')).toBeInTheDocument();
  });

  it('closing it says nothing about the code: the field is checked on Confirm only (D-521)', async () => {
    const { app, send } = openAction();
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    const field = within(dialog).getByLabelText('Code from your authenticator app');
    await app.user.type(field, '12');
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    // Pressing Cancel down takes the focus out of the field: no message, so Cancel stays put.
    await app.user.pointer({ keys: '[MouseLeft>]', target: cancel });
    expect(field).not.toHaveFocus();
    expect(within(dialog).queryByText(CODE_MESSAGE)).not.toBeInTheDocument();
    await app.user.pointer({ keys: '[/MouseLeft]', target: cancel });
    expect(await outcome().findByText('cancelled')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('Confirm with a short code says what is wrong, and typing clears it', async () => {
    const { app } = openAction();
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    const field = within(dialog).getByLabelText('Code from your authenticator app');
    await app.user.type(field, '12');
    await app.user.tab();
    expect(within(dialog).queryByText(CODE_MESSAGE)).not.toBeInTheDocument();
    await app.user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await within(dialog).findByText(CODE_MESSAGE)).toBeInTheDocument();
    expect(app.fake.inputs('stepUp')).toEqual([]);
    await app.user.type(field, '3456');
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
  });

  it('a wrong code keeps the dialog, with the hint', async () => {
    const { app, send } = openAction({
      replies: {
        stepUp: () =>
          Promise.reject(apiError(400, 'IDENTITY_CODE_WRONG', 'The code is not right.')),
      },
    });
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(
      within(dialog).getByLabelText('Code from your authenticator app'),
      '000000',
    );
    expect(await within(dialog).findByText('The code is not right.')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Check that the time on your phone is right, then try the newest code.',
      ),
    ).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('a recovery code instead; few left gets the warning', async () => {
    const { app } = openAction({
      replies: {
        stepUp: () => ({
          stepUpUntil: new Date(systemClock.now().getTime() + 5 * MINUTE).toISOString(),
          recoveryCodesLeft: 1,
        }),
      },
    });
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.click(within(dialog).getByRole('button', { name: 'Use a recovery code' }));
    expect(dialog).toHaveTextContent(
      "Enter one of your recovery codes. It confirms it's you for 5 minutes.",
    );
    // The field it asks for has the focus, and back on the authenticator so has the code.
    expect(within(dialog).getByRole('textbox', { name: 'Recovery code' })).toHaveFocus();
    await app.user.click(within(dialog).getByRole('button', { name: 'Use the authenticator app' }));
    expect(within(dialog).getByLabelText('Code from your authenticator app')).toHaveFocus();
    await app.user.click(within(dialog).getByRole('button', { name: 'Use a recovery code' }));
    await app.user.type(
      within(dialog).getByRole('textbox', { name: 'Recovery code' }),
      'ABCDE-23456',
    );
    await app.user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
    expect(app.fake.inputs('stepUp')).toEqual([{ body: { recoveryCode: 'ABCDE-23456' } }]);
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(
      await within(region).findAllByText('Only 1 recovery code left. Make new ones.'),
    ).not.toHaveLength(0);
  });

  it('two actions at once share one dialog', async () => {
    const { app, send } = openAction({ twice: true });
    await press(app);
    const dialog = await screen.findByRole('dialog', { name: "Confirm it's you" });
    await app.user.type(
      within(dialog).getByLabelText('Code from your authenticator app'),
      '123456',
    );
    await waitFor(() => {
      expect(outcome().getAllByText('done: reset')).toHaveLength(2);
    });
    expect(app.fake.inputs('stepUp')).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("the action's own error comes back as it is", async () => {
    const until = new Date(systemClock.now().getTime() + 2 * MINUTE).toISOString();
    const { app } = openAction({
      stepUpUntil: until,
      send: () => Promise.reject(apiError(409, 'CONFLICT', 'Someone changed it first.')),
    });
    await press(app);
    expect(await outcome().findByText('failed: Someone changed it first.')).toBeInTheDocument();
  });

  it('useStepUp needs the session', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Outside() {
      useStepUp();
      return null;
    }
    expect(() => render(<Outside />)).toThrow('useStepUp works only inside DashboardSession.');
  });
});

// D-507: the step-up's end is the server's, on the API client's clock.
describe.each([
  ['ahead of', 40 * MINUTE],
  ['behind', -40 * MINUTE],
])('the step-up on a device clock 40 minutes %s the server', (_, skew) => {
  /** The API client's clock after one answer: the server's time on a device that is off. */
  function serverClock() {
    const clock = createServerClock({ now: () => new Date(Date.now() + skew) });
    clock.observe(new Date().toUTCString());
    return clock;
  }

  it('a code the server still counts: the action goes at once', async () => {
    const until = new Date(systemClock.now().getTime() + 2 * MINUTE).toISOString();
    const { app, send } = openAction({ stepUpUntil: until, clock: serverClock() });
    await press(app);
    expect(await outcome().findByText('done: reset')).toBeInTheDocument();
    expect(send).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a code the server no longer counts: the dialog asks first', async () => {
    const until = new Date(systemClock.now().getTime() - MINUTE).toISOString();
    const { app, send } = openAction({ stepUpUntil: until, clock: serverClock() });
    await press(app);
    expect(await screen.findByRole('dialog', { name: "Confirm it's you" })).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });
});
