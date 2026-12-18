/* Sticknotes Service Worker — Web Push & PWA Shell */
const CACHE_NAME = 'sticknotes-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first navigation fallback so updates deploy cleanly on Cloudflare Pages
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/'))
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {
    type: 'reminder',
    title: 'Sticknotes',
    body: 'You have a Sticknotes update.',
    url: '/',
    tag: 'sticknotes-default',
  };

  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch {
      const text = event.data.text();
      if (text) data.body = text;
    }
  }

  const options = {
    body: data.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || `sticknotes-${Date.now()}`,
    renotify: true,
    data,
  };

  if (data.type === 'checkin') {
    options.requireInteraction = true;
    const maxActions =
      typeof self.Notification !== 'undefined' && typeof self.Notification.maxActions === 'number'
        ? self.Notification.maxActions
        : 0;

    if (maxActions >= 3) {
      options.actions = [
        { action: 'yes_done', title: 'Yes, done' },
        { action: 'not_yet', title: 'Not yet' },
        { action: 'skip', title: 'Skip' },
      ];
    } else if (maxActions === 2) {
      // Chrome Desktop & Android support up to 2 action buttons; tapping Not yet / Skip opens the answer screen
      options.actions = [
        { action: 'yes_done', title: 'Yes, done' },
        { action: 'choose', title: 'Not yet / Skip' },
      ];
    } else if (maxActions === 1) {
      options.actions = [{ action: 'yes_done', title: 'Yes, done' }];
    }
    // iOS Safari (maxActions === 0) omits actions; tapping the notification opens the answer screen
  }

  event.waitUntil(self.registration.showNotification(data.title || 'Sticknotes', options));
});

async function openOrFocusApp(targetPath) {
  const targetUrl = new URL(targetPath, self.location.origin).href;
  const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

  for (const client of clientList) {
    if (client.url.startsWith(self.location.origin)) {
      if ('navigate' in client) {
        try {
          await client.navigate(targetUrl);
        } catch {
          // ignore if navigation blocked
        }
      }
      client.postMessage({ type: 'OPEN_URL', url: targetPath });
      return client.focus();
    }
  }

  return self.clients.openWindow(targetUrl);
}

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  const action = event.action || '';
  notification.close();

  if (action === 'yes_done' && data.checkinId && data.actionToken && data.respondUrl) {
    event.waitUntil(
      (async () => {
        try {
          const resp = await fetch(data.respondUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              checkinId: data.checkinId,
              actionToken: data.actionToken,
              answer: 'done',
            }),
          });

          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }

          const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          let hasFocusedClient = false;
          for (const client of clientsList) {
            client.postMessage({ type: 'CHECKIN_UPDATED', checkinId: data.checkinId });
            if (client.focused) hasFocusedClient = true;
          }

          if (!hasFocusedClient) {
            await self.registration.showNotification('Sticknotes', {
              body: `Logged "Yes, done" for: ${data.taskTitle || 'your task'}`,
              icon: '/icons/icon-192.png',
              tag: `done-${data.checkinId}`,
            });
          }
        } catch {
          // Fallback to opening the answer screen if offline or network failed
          await openOrFocusApp(`/?checkin=${encodeURIComponent(data.checkinId)}&choice=yes_done`);
        }
      })()
    );
    return;
  }

  if (data.type === 'checkin' && data.checkinId) {
    const choiceParam = action ? `&choice=${encodeURIComponent(action)}` : '';
    event.waitUntil(openOrFocusApp(`/?checkin=${encodeURIComponent(data.checkinId)}${choiceParam}`));
    return;
  }

  event.waitUntil(openOrFocusApp(data.url || '/'));
});
