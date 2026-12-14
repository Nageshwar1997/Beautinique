// The browser's side of "Alerts on this device" (D-508): Master's service worker, the person's
// permission and the push subscription. The screens use it through `PushPlatform`, so their tests
// run without a browser's push.

/** The service worker: only the alerts' push and its click; it keeps no cache (`public/sw.js`). */
export const SERVICE_WORKER_URL = '/sw.js';

/**
 * Whether this browser can get the alerts here. An iPhone or iPad gets them only in the app opened
 * from the Home Screen (iOS 16.4 and later).
 */
export type PushSupport = 'supported' | 'home-screen' | 'unsupported';

/** A push subscription as the notify route takes it (`PushSubscription.toJSON()`). */
export interface PushKeys {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushPlatform {
  support: () => PushSupport;
  /** The person's answer so far: `default` until they are asked. */
  permission: () => NotificationPermission;
  /** Asks the person; only ever from their own click on "Turn on". */
  requestPermission: () => Promise<NotificationPermission>;
  /** Registers the service worker and subscribes anew with the server's key. */
  subscribe: (publicKey: string) => Promise<PushKeys>;
  /** Ends this browser's subscription, if it has one. */
  unsubscribe: () => Promise<void>;
}

/** A VAPID public key in base64url, as the bytes `applicationServerKey` takes. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replaceAll('-', '+').replaceAll('_', '/');
  const text = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** The parts of a subscription the server keeps; a browser that leaves one out is not used. */
export function pushKeysOf(json: PushSubscriptionJSON): PushKeys {
  const { endpoint, keys } = json;
  const p256dh = keys?.['p256dh'];
  const auth = keys?.['auth'];
  if (endpoint === undefined || p256dh === undefined || auth === undefined) {
    throw new Error('The browser gave a push subscription without its keys.');
  }
  return { endpoint, keys: { p256dh, auth } };
}

function supportOf(): PushSupport {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
    return 'supported';
  }
  // An iPad says "Macintosh" and has touch.
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return apple ? 'home-screen' : 'unsupported';
}

let platform: PushPlatform | undefined;

/** The browser's own push: one for the page. */
export function browserPush(): PushPlatform {
  platform ??= {
    support: supportOf,
    permission: () => Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    subscribe: async (publicKey) => {
      await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
        scope: '/',
        updateViaCache: 'none',
      });
      // A push subscription needs the worker active.
      const registration = await navigator.serviceWorker.ready;
      // A new subscription each time: an old one may be of another key or already gone.
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      });
      return pushKeysOf(subscription.toJSON());
    },
    unsubscribe: async () => {
      if (!('serviceWorker' in navigator)) return;
      const registration = await navigator.serviceWorker.getRegistration('/');
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
    },
  };
  return platform;
}
