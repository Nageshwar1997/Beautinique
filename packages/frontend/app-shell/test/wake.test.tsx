import type { WakeAnswer } from '@beautinique/frontend-api-client';
import { UiProvider } from '@beautinique/frontend-components';
import { renderUi } from '@beautinique/frontend-test-utils';
import { act, fireEvent, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ActivityProvider, WakeGate, createShellEvents, type WakeGateProps } from '../src/index.ts';

// DS-6.9, D-349, D-523, AC-CUSTOMER-1: the wake screen and the ping, on fake timers.

const URL = 'https://bq-live.onrender.com/wake';

interface Pending {
  resolve: (answer: WakeAnswer) => void;
}

const MINUTE = 60_000;

/** The last call's answer: awake or not, and the ping's minutes when the server says them. */
function fakeWake() {
  const calls: Pending[] = [];
  const wake = vi.fn(
    () =>
      new Promise<WakeAnswer>((resolve) => {
        calls.push({ resolve });
      }),
  );
  const answer = (awake: boolean, pingMinutes?: number) =>
    calls.at(-1)?.resolve(pingMinutes === undefined ? { awake } : { awake, pingMinutes });
  return { wake, calls, answer };
}

const tick = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

function renderGate(props: Partial<WakeGateProps> & Pick<WakeGateProps, 'wake'>, app?: ReactNode) {
  return renderUi(
    <UiProvider motion="staff">
      <ActivityProvider>
        <WakeGate url={URL} appName="Master" {...props}>
          {app ?? <p>The app</p>}
        </WakeGate>
      </ActivityProvider>
    </UiProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the first wake (AC-CUSTOMER-1)', () => {
  it('a quick answer shows only the thin bar, and the app mounts after it', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake });
    expect(wake).toHaveBeenCalledWith(URL, expect.objectContaining({ timeoutMs: 30_000 }));
    expect(screen.queryByText('The app')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Starting up. This can take up to a minute.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Starting up');
    await tick(1000);
    answer(true);
    await tick(0);
    expect(screen.getByText('The app')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ready');
  });

  it('after 1.5 s the wake screen, then retries with a growing wait', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: false });
    await tick(1500);
    expect(
      screen.getByRole('heading', { name: 'Starting up. This can take up to a minute.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Starting up' })).toBeInTheDocument();
    // D-511: the compact over powder clouds, and the time waited under the bar.
    expect(document.querySelector('[data-compact="empty"]')).not.toBeNull();
    expect(document.querySelector('[data-powder-backdrop]')).not.toBeNull();
    expect(screen.getByText(/^Waiting 0:0\d$/)).toBeInTheDocument();
    answer(false);
    await tick(1999);
    expect(wake).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(wake).toHaveBeenCalledTimes(2);
    answer(false);
    await tick(4000);
    expect(wake).toHaveBeenCalledTimes(3);
    answer(true);
    await tick(0);
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('"Try again" after 150 s, and a new round on press', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: false });
    await tick(150_000);
    expect(
      screen.getByRole('heading', { name: 'This is taking longer than usual.' }),
    ).toBeInTheDocument();
    const before = wake.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await tick(0);
    expect(wake.mock.calls.length).toBe(before + 1);
    answer(true);
    await tick(0);
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('a thrown wake counts as no answer', async () => {
    const wake = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue({ awake: true });
    renderGate({ wake, ping: false });
    await tick(2000);
    expect(screen.getByText('The app')).toBeInTheDocument();
  });
});

describe('asleep again (AC-CUSTOMER-1, D-349 rule 5)', () => {
  it("the client's 502 brings the screen over the app, which keeps its state", async () => {
    const events = createShellEvents();
    const { wake, answer } = fakeWake();
    renderGate({ wake, events, ping: false }, <input aria-label="Note" defaultValue="" />);
    answer(true);
    await tick(0);
    const note = screen.getByRole('textbox', { name: 'Note' });
    fireEvent.change(note, { target: { value: 'half typed' } });

    act(() => {
      events.serverAsleep();
    });
    await tick(1500);
    expect(
      screen.getByRole('heading', { name: 'Starting up. This can take up to a minute.' }),
    ).toBeInTheDocument();
    // The browser's own modal dialog, at the end of the page: over every dialog of the app.
    const over = screen.getByRole('dialog', { name: 'Starting up' });
    expect(over.parentElement).toBe(document.body);
    expect(over).toHaveAttribute('open');
    answer(true);
    await tick(0);
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('half typed');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('only the answer closes the screen: one the browser closes opens again', async () => {
    const events = createShellEvents();
    const { wake, answer } = fakeWake();
    renderGate({ wake, events, ping: false });
    answer(true);
    await tick(0);
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    act(() => {
      events.serverAsleep();
    });
    const over = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Starting up' });
    expect(show).toHaveBeenCalledTimes(1);
    act(() => {
      over.close();
    });
    await tick(0);
    expect(show).toHaveBeenCalledTimes(2);
    expect(over).toHaveAttribute('open');
    answer(true);
    await tick(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('a second 502 while the screen is up does not start the wait again', async () => {
    const events = createShellEvents();
    const { wake, answer } = fakeWake();
    renderGate({ wake, events, ping: false });
    answer(true);
    await tick(0);
    act(() => {
      events.serverAsleep();
    });
    await tick(20_000);
    expect(screen.getByText('Waiting 0:20')).toBeInTheDocument();
    act(() => {
      events.serverAsleep();
    });
    await tick(500);
    expect(screen.getByText('Waiting 0:20')).toBeInTheDocument();
    expect(wake).toHaveBeenCalledTimes(2);
    answer(true);
    await tick(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a failed ping waits for the next act, then shows the screen', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: { everyMs: 60_000, activeWithinMs: 600_000 } });
    answer(true);
    await tick(0);
    fireEvent.pointerDown(document.body);
    await tick(60_000);
    expect(wake).toHaveBeenCalledTimes(2);
    answer(false);
    await tick(0);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'a' });
    await tick(1500);
    expect(
      screen.getByRole('heading', { name: 'Starting up. This can take up to a minute.' }),
    ).toBeInTheDocument();
  });
});

describe('no network is not a sleeping server (DS-6.8, D-349 rule 7)', () => {
  const online = (value: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
  const PING = { everyMs: MINUTE, activeWithinMs: 30 * MINUTE };
  const covered = () => screen.getByRole('status').textContent === 'Starting up';
  /** The app is open; the next ping gets no answer. */
  async function failedPing() {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: PING });
    answer(true);
    await tick(0);
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(2);
    answer(false);
    await tick(0);
    return { wake, answer };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a ping that fails offline marks nothing, also not for when the network is back', async () => {
    online(false);
    await failedPing();
    fireEvent.pointerDown(document.body);
    await tick(0);
    expect(covered()).toBe(false);
    online(true);
    fireEvent.pointerDown(document.body);
    await tick(0);
    expect(covered()).toBe(false);
    expect(screen.getByText('The app')).toBeInTheDocument();
  });

  it('asleep, then offline: the app stays readable, and the screen comes once online', async () => {
    await failedPing();
    online(false);
    fireEvent.pointerDown(document.body);
    await tick(0);
    expect(covered()).toBe(false);
    online(true);
    fireEvent.pointerDown(document.body);
    await tick(0);
    expect(covered()).toBe(true);
  });

  it('a later ping that is answered takes the mark away', async () => {
    const { wake, answer } = await failedPing();
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(3);
    answer(true);
    await tick(0);
    fireEvent.pointerDown(document.body);
    await tick(0);
    expect(covered()).toBe(false);
  });
});

describe('the background ping (D-349 rules 3 and 4)', () => {
  it('pings while used, stops without acts, and pings at once on coming back', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: { everyMs: 60_000, activeWithinMs: 120_000 } });
    answer(true);
    await tick(0);
    await tick(60_000);
    expect(wake).toHaveBeenCalledTimes(2);
    answer(true);
    await tick(60_000);
    // Two minutes without an act: the ping rests.
    await tick(60_000);
    expect(wake).toHaveBeenCalledTimes(3);
    answer(true);
    await tick(60_000);
    expect(wake).toHaveBeenCalledTimes(3);

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick(0);
    expect(wake).toHaveBeenCalledTimes(4);
  });

  describe('back after more than 30 minutes, when the server may be asleep', () => {
    /** The app is open, with the ping of every app (10 and 30 minutes). */
    async function openApp() {
      const { wake, answer } = fakeWake();
      renderGate({ wake });
      answer(true);
      await tick(0);
      return { wake, answer };
    }
    const seen = (state: DocumentVisibilityState) => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('to a hidden tab: one short ping before any act, and the next act shows the screen', async () => {
      const { wake, answer } = await openApp();
      seen('hidden');
      await tick(40 * MINUTE);
      expect(wake).toHaveBeenCalledTimes(1);
      seen('visible');
      expect(wake).toHaveBeenCalledTimes(2);
      expect(wake).toHaveBeenLastCalledWith(URL, expect.objectContaining({ timeoutMs: 5000 }));
      // No answer in that time: the server sleeps.
      answer(false);
      await tick(0);
      expect(screen.getByRole('status')).toHaveTextContent('Ready');
      fireEvent.pointerDown(document.body);
      await tick(0);
      expect(screen.getByRole('status')).toHaveTextContent('Starting up');
    });

    it('to a hidden tab, and the server is awake: the ping goes on at its interval', async () => {
      const { wake, answer } = await openApp();
      seen('hidden');
      await tick(40 * MINUTE);
      seen('visible');
      answer(true);
      await tick(0);
      fireEvent.pointerDown(document.body);
      expect(wake).toHaveBeenCalledTimes(2);
      await tick(10 * MINUTE - 1);
      expect(wake).toHaveBeenCalledTimes(2);
      await tick(1);
      expect(wake).toHaveBeenCalledTimes(3);
      expect(wake).toHaveBeenLastCalledWith(URL, expect.objectContaining({ timeoutMs: 30_000 }));
    });

    it('to a tab that stayed in sight: the first act pings, and once for many acts', async () => {
      const { wake, answer } = await openApp();
      // The pings of the first 30 minutes, then the rest.
      for (let i = 0; i < 6; i += 1) {
        await tick(10 * MINUTE);
        answer(true);
        await tick(0);
      }
      expect(wake).toHaveBeenCalledTimes(4);
      fireEvent.pointerDown(document.body);
      fireEvent.keyDown(document.body, { key: 'a' });
      expect(wake).toHaveBeenCalledTimes(5);
      expect(wake).toHaveBeenLastCalledWith(URL, expect.objectContaining({ timeoutMs: 5000 }));
      answer(true);
      await tick(0);
      fireEvent.keyDown(document.body, { key: 'b' });
      expect(wake).toHaveBeenCalledTimes(5);
    });
  });

  it('a hidden tab does not ping', async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: { everyMs: 60_000, activeWithinMs: 600_000 } });
    answer(true);
    await tick(0);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await tick(60_000);
    expect(wake).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it("the server's interval wins over the app's (D-523)", async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake, ping: { everyMs: MINUTE, activeWithinMs: 30 * MINUTE } });
    answer(true, 2);
    await tick(0);
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(1);
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(2);
  });

  it("a ping's answer of 0 stops the ping, until the next wake says otherwise (D-523)", async () => {
    const events = createShellEvents();
    const { wake, answer } = fakeWake();
    renderGate({ wake, events, ping: { everyMs: MINUTE, activeWithinMs: 30 * MINUTE } });
    answer(true);
    await tick(0);
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(2);
    answer(true, 0);
    await tick(0);
    fireEvent.pointerDown(document.body);
    await tick(10 * MINUTE);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick(0);
    expect(wake).toHaveBeenCalledTimes(2);

    // The server fell asleep: the next wake brings the ping back at its interval.
    act(() => {
      events.serverAsleep();
    });
    await tick(0);
    expect(wake).toHaveBeenCalledTimes(3);
    answer(true, 1);
    await tick(0);
    fireEvent.pointerDown(document.body);
    await tick(MINUTE);
    expect(wake).toHaveBeenCalledTimes(4);
  });

  it("the first wake's 0 never starts the ping", async () => {
    const { wake, answer } = fakeWake();
    renderGate({ wake });
    answer(true, 0);
    await tick(0);
    await tick(30 * MINUTE);
    expect(wake).toHaveBeenCalledTimes(1);
  });
});
