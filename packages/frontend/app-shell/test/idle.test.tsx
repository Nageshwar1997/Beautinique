import { createServerClock } from '@beautinique/frontend-api-client';
import { UiProvider } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import type { Clock } from '@beautinique/shared-clock';
import { act, fireEvent, screen } from '@testing-library/react';
import { MotionGlobalConfig } from 'motion/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ACTIVITY_CHANNEL,
  ActivityProvider,
  IdleWatcher,
  createActivityTracker,
  type ActivityMessage,
  type IdleWatcherProps,
} from '../src/index.ts';

// D-181, DS-6.10, Q-459 (D-503): the idle warning of the staff apps, on fake timers.

const MINUTE = 60_000;
const START = new Date('2026-12-12T10:00:00.000Z').getTime();

const tick = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

function renderIdle(props: Partial<IdleWatcherProps> = {}, clock?: Clock) {
  const onTouch = vi.fn<IdleWatcherProps['onTouch']>();
  const onIdleTimeout = vi.fn();
  const view = renderUi(
    <UiProvider motion="staff">
      <ActivityProvider {...(clock ? { clock } : {})}>
        <IdleWatcher
          idleExpiresAt={new Date(START + 30 * MINUTE)}
          onTouch={onTouch}
          onIdleTimeout={onIdleTimeout}
          {...props}
        />
      </ActivityProvider>
    </UiProvider>,
  );
  return { ...view, onTouch, onIdleTimeout };
}

// The dialog closes without its animation, so the fake clock decides.
beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});
beforeEach(() => {
  // Timers and the date only: BroadcastChannel and motion keep their own scheduling.
  vi.useFakeTimers({
    now: START,
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('IdleWatcher', () => {
  it('warns 2 minutes before the end, counts down, and ends once', async () => {
    const { onIdleTimeout } = renderIdle();
    await tick(27 * MINUTE);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(MINUTE);
    const dialog = screen.getByRole('alertdialog', { name: 'Are you still there?' });
    expect(dialog).toHaveTextContent('2:00');
    expect(dialog).toHaveTextContent('2 minutes left.');
    await tick(61_000);
    expect(dialog).toHaveTextContent('0:59');
    expect(dialog).toHaveTextContent('1 minute left.');
    await tick(MINUTE);
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
    await tick(MINUTE);
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it('"Stay signed in" tells the server and closes the warning', async () => {
    const { onTouch, onIdleTimeout } = renderIdle();
    await tick(29 * MINUTE);
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(onTouch).toHaveBeenCalledTimes(1);
    await tick(1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(27 * MINUTE);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onIdleTimeout).not.toHaveBeenCalled();
  });

  it('takes the end time the server gives back', async () => {
    const onTouchAnswer = vi.fn(() => Promise.resolve(new Date(START + 29 * MINUTE + 3 * MINUTE)));
    renderIdle({ onTouch: onTouchAnswer });
    await tick(28 * MINUTE + 1000);
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await tick(0);
    // The server gave 32 minutes from the start: the warning comes back at 30.
    await tick(MINUTE + 59_000);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('"Sign out" ends at once', async () => {
    const { onIdleTimeout } = renderIdle();
    await tick(28 * MINUTE);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it('an act tells the server at most every 5 minutes, so working never warns', async () => {
    const { onTouch } = renderIdle();
    // The session route was just called: an act now tells the server nothing new.
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(onTouch).not.toHaveBeenCalled();
    await tick(5 * MINUTE);
    fireEvent.keyDown(document.body, { key: 'b' });
    expect(onTouch).toHaveBeenCalledTimes(1);
    await tick(MINUTE);
    fireEvent.pointerDown(document.body);
    expect(onTouch).toHaveBeenCalledTimes(1);
    await tick(4 * MINUTE);
    fireEvent.pointerDown(document.body);
    expect(onTouch).toHaveBeenCalledTimes(2);
    for (let minute = 0; minute < 40; minute += 5) {
      await tick(5 * MINUTE);
      fireEvent.wheel(document.body);
    }
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('a later end time from the session route moves the warning', async () => {
    const { rerender } = renderIdle();
    await tick(10 * MINUTE);
    rerender(
      <UiProvider motion="staff">
        <ActivityProvider>
          <IdleWatcher
            idleExpiresAt={new Date(START + 50 * MINUTE).toISOString()}
            onTouch={() => undefined}
            onIdleTimeout={() => undefined}
          />
        </ActivityProvider>
      </UiProvider>,
    );
    await tick(30 * MINUTE);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('the last moment of a session (D-504)', () => {
  it('a notice 10 minutes before; no act moves the end past it; then no "stay"', async () => {
    const onTouch = vi.fn(() => Promise.resolve(new Date(START + 90 * MINUTE)));
    const { onIdleTimeout } = renderIdle({ endsAt: new Date(START + 35 * MINUTE), onTouch });
    await tick(25 * MINUTE - 1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(1000);
    const notice = screen.getByRole('alertdialog', { name: 'Your session ends soon' });
    expect(notice).toHaveTextContent(
      "Your session ends at 4:05 pm. Save your work; you'll need to sign in again.",
    );
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await tick(1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    // The idle warning first: "stay" asks the server, whose later end the last moment caps.
    await tick(2 * MINUTE + 59_000);
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(onTouch).toHaveBeenCalledTimes(1);
    await tick(1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(4 * MINUTE + 59_000);
    const last = screen.getByRole('alertdialog', { name: 'Your session is ending' });
    expect(last).toHaveTextContent('2:00');
    expect(screen.queryByRole('button', { name: 'Stay signed in' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await tick(1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onIdleTimeout).not.toHaveBeenCalled();
    await tick(2 * MINUTE);
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it('the notice waits while the idle warning is open, and "Sign out" ends at once', async () => {
    const { onIdleTimeout } = renderIdle({ endsAt: new Date(START + 38 * MINUTE).toISOString() });
    await tick(28 * MINUTE);
    expect(screen.getByRole('alertdialog', { name: 'Are you still there?' })).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog', { name: 'Your session ends soon' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await tick(1000);
    expect(screen.getByRole('alertdialog', { name: 'Your session ends soon' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await tick(8 * MINUTE);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it('an end that is not a time is no last moment', async () => {
    const { onIdleTimeout } = renderIdle({ endsAt: 'not a time' });
    await tick(28 * MINUTE);
    expect(screen.getByRole('alertdialog', { name: 'Are you still there?' })).toBeInTheDocument();
    await tick(2 * MINUTE);
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });
});

describe('the tabs of one app (BroadcastChannel)', () => {
  it('share only times, and a "stay" in another tab closes the warning', async () => {
    const other = new BroadcastChannel(ACTIVITY_CHANNEL);
    const seen: ActivityMessage[] = [];
    other.addEventListener('message', (event: MessageEvent<ActivityMessage>) => {
      seen.push(event.data);
    });
    const { onTouch } = renderIdle();
    await tick(28 * MINUTE);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    other.postMessage({ kind: 'stay', at: START + 60 * MINUTE } satisfies ActivityMessage);
    await act(async () => {
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onTouch).not.toHaveBeenCalled();
    expect(seen.every((message) => Object.keys(message).sort().join() === 'at,kind')).toBe(true);
    other.close();
  });

  it('the tracker shares acts at most every 10 s and ignores strange messages', async () => {
    const tracker = createActivityTracker();
    const stop = tracker.start();
    const other = new BroadcastChannel(ACTIVITY_CHANNEL);
    const seen: ActivityMessage[] = [];
    other.addEventListener('message', (event: MessageEvent<ActivityMessage>) => {
      seen.push(event.data);
    });
    const remote = vi.fn();
    tracker.onActivity(remote);
    fireEvent.pointerDown(document.body);
    fireEvent.pointerDown(document.body);
    await tick(10_000);
    fireEvent.wheel(document.body);
    other.postMessage({ kind: 'activity', at: START + 99 * MINUTE });
    other.postMessage({ kind: 'nonsense', at: 1 });
    other.postMessage('nonsense');
    await act(async () => {
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    });
    expect(seen.filter((message) => message.kind === 'activity')).toHaveLength(2);
    expect(tracker.lastActivityAt()).toBe(START + 99 * MINUTE);
    expect(remote).toHaveBeenLastCalledWith(START + 99 * MINUTE, false);
    stop();
    other.close();
  });
});

// D-507: the server's times on a device whose clock is 40 minutes off, on the API client's clock.
describe.each([
  ['ahead of', 40 * MINUTE],
  ['behind', -40 * MINUTE],
])('IdleWatcher on a device clock 40 minutes %s the server', (_, skew) => {
  /** The device's clock is off; the server's first answer, at START, says by how much. */
  function serverClock() {
    vi.setSystemTime(START + skew);
    const clock = createServerClock();
    clock.observe(new Date(START).toUTCString());
    return clock;
  }

  it("warns 2 minutes before the server's end and ends at it: not at once, not late", async () => {
    const { onIdleTimeout } = renderIdle({}, serverClock());
    await tick(1000);
    expect(onIdleTimeout).not.toHaveBeenCalled();
    // The header's half second: the server's 28:00 is 27:59.5 here.
    await tick(27 * MINUTE + 58_000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(1000);
    expect(screen.getByRole('alertdialog', { name: 'Are you still there?' })).toHaveTextContent(
      '2:00',
    );
    await tick(MINUTE + 58_000);
    expect(onIdleTimeout).not.toHaveBeenCalled();
    await tick(2000);
    expect(onIdleTimeout).toHaveBeenCalledTimes(1);
  });

  it('"Stay signed in" gives the 30 minutes of the server\'s answer, not what is left of them', async () => {
    const onTouch = vi.fn(() => Promise.resolve(new Date(START + 29 * MINUTE + 30 * MINUTE)));
    const { onIdleTimeout } = renderIdle({ onTouch }, serverClock());
    await tick(29 * MINUTE);
    fireEvent.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(onTouch).toHaveBeenCalledTimes(1);
    await tick(1000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    // The new end is the server's 59:00: the warning at its 57:00, 56:59.5 here.
    await tick(27 * MINUTE + 57_000);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await tick(2000);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onIdleTimeout).not.toHaveBeenCalled();
  });
});
