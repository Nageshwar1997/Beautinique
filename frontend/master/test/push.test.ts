import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { SERVICE_WORKER_URL, browserPush, keyBytes, pushKeysOf } from '../src/push.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the browser's push (D-508 rule 5)", () => {
  it('takes the VAPID key as bytes, and a subscription only with both its keys', () => {
    expect([...keyBytes('AQID-_8')]).toEqual([1, 2, 3, 251, 255]);
    const keys = { p256dh: `B${'a'.repeat(86)}`, auth: 'b'.repeat(22) };
    expect(pushKeysOf({ endpoint: 'https://fcm.googleapis.com/x', keys })).toEqual({
      endpoint: 'https://fcm.googleapis.com/x',
      keys,
    });
    expect(() => pushKeysOf({ endpoint: 'https://fcm.googleapis.com/x' })).toThrow(/keys/);
    expect(() => pushKeysOf({ keys })).toThrow(/keys/);
  });

  it('jsdom has no push; an iPhone or an iPad needs the Home Screen', () => {
    const push = browserPush();
    expect(push).toBe(browserPush());
    expect(push.support()).toBe('unsupported');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS)');
    expect(push.support()).toBe('home-screen');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel)');
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    expect(push.support()).toBe('home-screen');
    Reflect.deleteProperty(navigator, 'maxTouchPoints');
    vi.restoreAllMocks();
  });

  it('subscribes anew through the active worker, and unsubscribes', async () => {
    const old = { unsubscribe: vi.fn(() => Promise.resolve(true)) };
    const fresh = {
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/new',
        keys: { p256dh: `B${'a'.repeat(86)}`, auth: 'b'.repeat(22) },
      }),
      unsubscribe: vi.fn(() => Promise.resolve(true)),
    };
    let current: typeof old | typeof fresh | null = old;
    const pushManager = {
      getSubscription: vi.fn(() => Promise.resolve(current)),
      subscribe: vi.fn(() => {
        current = fresh;
        return Promise.resolve(fresh);
      }),
    };
    const registration = { pushManager };
    const serviceWorker = {
      register: vi.fn(() => Promise.resolve(registration)),
      ready: Promise.resolve(registration),
      getRegistration: vi.fn(() => Promise.resolve(registration)),
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true });
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: () => Promise.resolve('granted'),
    });
    vi.stubGlobal('PushManager', function PushManager() {});
    const push = browserPush();
    expect(push.support()).toBe('supported');
    expect(push.permission()).toBe('default');
    expect(await push.requestPermission()).toBe('granted');

    expect(await push.subscribe('AQID')).toEqual(pushKeysOf(fresh.toJSON()));
    expect(serviceWorker.register).toHaveBeenCalledWith(SERVICE_WORKER_URL, {
      scope: '/',
      updateViaCache: 'none',
    });
    expect(old.unsubscribe).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: keyBytes('AQID'),
    });

    await push.unsubscribe();
    expect(fresh.unsubscribe).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, 'serviceWorker');
    await expect(push.unsubscribe()).resolves.toBeUndefined();
  });
});

interface Tab {
  url: string;
  focus: () => Promise<void>;
  navigate: () => Promise<void>;
  /** A tab that was loaded past the worker (a hard reload). */
  uncontrolled?: boolean;
}

/** Master's `sw.js`, run with a fake `self` that keeps its listeners. */
function loadWorker(windows: Tab[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: 'https://beautinique-master.vercel.app' },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, listener);
    },
    skipWaiting: vi.fn(() => Promise.resolve()),
    clients: {
      claim: vi.fn(() => Promise.resolve()),
      matchAll: ({ includeUncontrolled = false }: { includeUncontrolled?: boolean } = {}) =>
        Promise.resolve(
          windows.filter(({ uncontrolled }) => includeUncontrolled || uncontrolled !== true),
        ),
      openWindow: (url: string) => {
        opened.push(url);
        return Promise.resolve(null);
      },
    },
    registration: {
      showNotification: (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
  };
  const code = readFileSync(join(import.meta.dirname, '../public/sw.js'), 'utf8');
  runInNewContext(code, { self, URL });
  /** Fires an event and waits for what it gave `waitUntil`. */
  const fire = async (type: string, event: Record<string, unknown> = {}) => {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    });
    await Promise.all(waits);
  };
  return { self, listeners, shown, opened, fire };
}

const pushOf = (payload: unknown) => ({
  data:
    payload === null
      ? null
      : {
          json: () => {
            if (payload instanceof Error) throw payload;
            return payload;
          },
        },
});

describe("Master's service worker (D-508 rule 5)", () => {
  it('only takes over, shows pushes and opens clicks: no fetch, so no cache', async () => {
    const worker = loadWorker();
    expect([...worker.listeners.keys()].sort()).toEqual([
      'activate',
      'install',
      'notificationclick',
      'push',
    ]);
    await worker.fire('install');
    await worker.fire('activate');
    expect(worker.self.skipWaiting).toHaveBeenCalled();
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it("shows the push's own words; severity 1 stays until it is seen; others fall back", async () => {
    const worker = loadWorker();
    await worker.fire(
      'push',
      pushOf({ severity: 1, title: 'Beautinique Master', body: 'A severity 1 alert.' }),
    );
    await worker.fire(
      'push',
      pushOf({ severity: 1, resolved: true, title: 'T', body: 'Put right.' }),
    );
    await worker.fire('push', pushOf({ test: true, title: 'T', body: 'A test.' }));
    await worker.fire('push', pushOf(null));
    await worker.fire('push', pushOf(new SyntaxError('not JSON')));
    await worker.fire('push', pushOf(42));
    expect(
      worker.shown.map(({ title, options }) => [
        title,
        options['body'],
        options['tag'],
        options['requireInteraction'],
      ]),
    ).toEqual([
      ['Beautinique Master', 'A severity 1 alert.', 'bq-alert', true],
      ['T', 'Put right.', 'bq-alert', false],
      ['T', 'A test.', 'bq-test', false],
      ['Beautinique Master', 'An alert. Open the Beautinique Master app.', 'bq-alert', false],
      ['Beautinique Master', 'An alert. Open the Beautinique Master app.', 'bq-alert', false],
      ['Beautinique Master', 'An alert. Open the Beautinique Master app.', 'bq-alert', false],
    ]);
  });

  it("a push replaces only the one of its own tag: the server's, whole, but a test push's", async () => {
    const worker = loadWorker();
    // 22 characters of a hash, as notify sends them, `-` and `_` among them.
    const tag = '-_'.repeat(11);
    await worker.fire('push', pushOf({ severity: 1, tag, title: 'T', body: 'A grave one.' }));
    await worker.fire(
      'push',
      pushOf({ severity: 1, resolved: true, tag, title: 'T', body: 'Put right.' }),
    );
    await worker.fire('push', pushOf({ test: true, tag, title: 'T', body: 'A test.' }));
    // No tag, or none that is text: a server from before it.
    await worker.fire('push', pushOf({ severity: 2, title: 'T', body: 'Another.' }));
    await worker.fire('push', pushOf({ severity: 2, tag: 7, title: 'T', body: 'Another.' }));
    expect(worker.shown.map(({ options }) => options['tag'])).toEqual([
      tag,
      tag,
      'bq-test',
      'bq-alert',
      'bq-alert',
    ]);
  });

  it("a click opens the Inbox in Master's open tab, or in a new one", async () => {
    const tab = {
      url: 'https://beautinique-master.vercel.app/',
      focus: vi.fn(() => Promise.resolve()),
      navigate: vi.fn(() => Promise.resolve()),
    };
    const other = { ...tab, url: 'https://example.com/' };
    const close = vi.fn();
    const withTab = loadWorker([other, tab]);
    await withTab.fire('notificationclick', { notification: { close } });
    expect(close).toHaveBeenCalled();
    expect(tab.focus).toHaveBeenCalled();
    expect(tab.navigate).toHaveBeenCalledWith('/inbox');
    expect(withTab.opened).toEqual([]);

    const without = loadWorker([other]);
    await without.fire('notificationclick', { notification: { close } });
    expect(without.opened).toEqual(['/inbox']);
  });

  it('a click opens a new tab when the open one is not its own to move', async () => {
    const worker = loadWorker([
      {
        url: 'https://beautinique-master.vercel.app/audit',
        uncontrolled: true,
        focus: () => Promise.resolve(),
        // What a browser says of a tab that the worker does not control.
        navigate: () =>
          Promise.reject(
            new TypeError("This service worker is not the client's active service worker."),
          ),
      },
    ]);
    await worker.fire('notificationclick', { notification: { close: vi.fn() } });
    expect(worker.opened).toEqual(['/inbox']);
  });
});
