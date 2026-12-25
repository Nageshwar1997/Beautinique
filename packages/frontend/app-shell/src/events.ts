// What the API client tells the shell, outside React: the app made a client before the first
// render, so it passes these two functions to `createApiClient` and the store to `AppShell`.

export interface ShellSignals {
  /** The server said the app is too old (426). It stays until a reload. */
  outdated: boolean;
  /** How many times the server could not be reached (a 502, 503, 504 or 429 without its JSON). */
  asleep: number;
}

export interface ShellEvents {
  /** For `createApiClient({ onAppOutdated })`. */
  appOutdated: () => void;
  /** For `createApiClient({ onServerAsleep })`. */
  serverAsleep: () => void;
  subscribe: (listener: () => void) => () => void;
  snapshot: () => ShellSignals;
}

/** The store of the two signals; one per app. */
export function createShellEvents(): ShellEvents {
  let signals: ShellSignals = { outdated: false, asleep: 0 };
  const listeners = new Set<() => void>();
  const set = (next: ShellSignals) => {
    signals = next;
    for (const listener of listeners) listener();
  };
  return {
    appOutdated: () => {
      if (!signals.outdated) set({ ...signals, outdated: true });
    },
    serverAsleep: () => {
      set({ ...signals, asleep: signals.asleep + 1 });
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => signals,
  };
}
