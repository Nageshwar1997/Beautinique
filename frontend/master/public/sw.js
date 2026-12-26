/* global self */
// Master's service worker (D-508 rule 5): the owner's alerts by browser push, and the click that
// opens the Inbox. Nothing else: it keeps no cache and answers no request, so an old build or old
// data never sticks in the browser. Written by hand, without a build step.

const INBOX_URL = '/inbox';
// The app's icon, and the badge: Android shows only a badge's shape, in the status bar.
const ICON_URL = '/icons/icon-192.png';
const BADGE_URL = '/icons/badge-96.png';

// The text when a push comes without its own (a browser that drops the payload).
const FALLBACK = {
  title: 'Beautinique Master',
  body: 'An alert. Open the Beautinique Master app.',
};

self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/** The push's own words, if it has them as text; the fallback otherwise. */
function messageOf(data) {
  let payload;
  try {
    payload = data === null ? {} : data.json();
  } catch {
    payload = {};
  }
  if (typeof payload !== 'object' || payload === null) payload = {};
  const text = (value, fallback) =>
    typeof value === 'string' && value.length > 0 ? value.slice(0, 200) : fallback;
  return {
    title: text(payload.title, FALLBACK.title),
    body: text(payload.body, FALLBACK.body),
    // Severity 1 stays on the screen until it is seen (D-508 rule 5).
    stays: payload.severity === 1 && payload.resolved !== true,
    // A push replaces the one with its tag on the screen. The server says which belong together, so
    // a grave alert goes only for its own next push.
    tag: payload.test === true ? 'bq-test' : text(payload.tag, 'bq-alert'),
  };
}

self.addEventListener('push', (event) => {
  const message = messageOf(event.data);
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      icon: ICON_URL,
      badge: BADGE_URL,
      tag: message.tag,
      renotify: true,
      requireInteraction: message.stays,
    }),
  );
});

// A click opens the Inbox: in a Master tab that is open already, or in a new one. The tabs are only
// those the worker controls: it cannot send another (one that was reloaded past it) to the Inbox,
// and a click allows one act, a tab's focus or a new tab, so there is no trying first.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open !== undefined) {
        await open.focus();
        await open.navigate(INBOX_URL);
        return;
      }
      await self.clients.openWindow(INBOX_URL);
    })(),
  );
});
