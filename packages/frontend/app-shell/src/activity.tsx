import { systemClock, type Clock } from '@beautinique/shared-clock';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// What the person does on the screen (D-349 rule 4, D-503): a press, a key, the wheel or a touch.
// Not a scroll, which code also makes (focus, a scroll lock). Polling, prefetch and the wake ping
// are never activity (SR-094). The open tabs of the app
// tell each other only times, never what was done or who did it.

/** The events that count as the person's own act. */
export const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/** The `BroadcastChannel` the tabs of one app share. */
export const ACTIVITY_CHANNEL = 'bq-activity';

/** What a tab tells the others: only times (epoch ms). */
export type ActivityMessage =
  | { kind: 'activity'; at: number }
  | { kind: 'touch'; at: number }
  | { kind: 'deadline'; at: number }
  | { kind: 'stay'; at: number };

export interface ActivityTracker {
  clock: Clock;
  /** The last act in this tab or another tab of the app. */
  lastActivityAt: () => number;
  /** An act in this tab: the `local` flag is false for one another tab told. */
  onActivity: (listener: (at: number, local: boolean) => void) => () => void;
  /** Tell the other tabs. */
  post: (message: ActivityMessage) => void;
  /** What the other tabs said. */
  onMessage: (listener: (message: ActivityMessage) => void) => () => void;
  start: () => () => void;
}

/** Tell the other tabs at most this often about acts, so a scroll is not a flood of messages. */
export const SHARE_ACTIVITY_EVERY_MS = 10_000;

const isMessage = (data: unknown): data is ActivityMessage => {
  if (typeof data !== 'object' || data === null) return false;
  const { kind, at } = data as Record<string, unknown>;
  return (
    (kind === 'activity' || kind === 'touch' || kind === 'deadline' || kind === 'stay') &&
    typeof at === 'number' &&
    Number.isFinite(at)
  );
};

/** One tracker per app, from `AppShell` (or `ActivityProvider` in a test). */
export function createActivityTracker(clock: Clock = systemClock): ActivityTracker {
  let last = clock.now().getTime();
  let sharedAt = Number.NEGATIVE_INFINITY;
  let channel: BroadcastChannel | null = null;
  const activityListeners = new Set<(at: number, local: boolean) => void>();
  const messageListeners = new Set<(message: ActivityMessage) => void>();

  const record = (at: number, local: boolean) => {
    last = Math.max(last, at);
    for (const listener of activityListeners) listener(at, local);
  };
  const post = (message: ActivityMessage) => {
    channel?.postMessage(message);
  };
  const onLocal = () => {
    const at = clock.now().getTime();
    record(at, true);
    if (at - sharedAt >= SHARE_ACTIVITY_EVERY_MS) {
      sharedAt = at;
      post({ kind: 'activity', at });
    }
  };

  return {
    clock,
    lastActivityAt: () => last,
    onActivity: (listener) => {
      activityListeners.add(listener);
      return () => {
        activityListeners.delete(listener);
      };
    },
    post,
    onMessage: (listener) => {
      messageListeners.add(listener);
      return () => {
        messageListeners.delete(listener);
      };
    },
    start: () => {
      const options = { capture: true, passive: true } as const;
      for (const name of ACTIVITY_EVENTS) document.addEventListener(name, onLocal, options);
      channel =
        typeof BroadcastChannel === 'function' ? new BroadcastChannel(ACTIVITY_CHANNEL) : null;
      const onChannel = (event: MessageEvent) => {
        if (!isMessage(event.data)) return;
        const message = event.data;
        if (message.kind === 'activity') record(message.at, false);
        for (const listener of messageListeners) listener(message);
      };
      channel?.addEventListener('message', onChannel);
      return () => {
        for (const name of ACTIVITY_EVENTS) document.removeEventListener(name, onLocal, options);
        channel?.removeEventListener('message', onChannel);
        channel?.close();
        channel = null;
      };
    },
  };
}

const ActivityContext = createContext<ActivityTracker | null>(null);

export interface ActivityProviderProps {
  clock?: Clock;
  children: ReactNode;
}

/** Starts one tracker for the screens under it. `AppShell` puts it in. */
export function ActivityProvider({ clock, children }: ActivityProviderProps) {
  const [tracker] = useState(() => createActivityTracker(clock));
  useEffect(() => tracker.start(), [tracker]);
  return <ActivityContext.Provider value={tracker}>{children}</ActivityContext.Provider>;
}

/** The app's tracker; outside `ActivityProvider` it is a mistake of the code. */
export function useActivity(): ActivityTracker {
  const tracker = useContext(ActivityContext);
  if (tracker === null) {
    throw new Error('useActivity needs an ActivityProvider (AppShell puts one in).');
  }
  return tracker;
}
