/* Reminder notifications (imported into the generated service worker, see vite.config.ts).
   The reminder service sends { title, body, url, tag }; tapping opens the app at `url` (a hash route). */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Workout Tracker', {
      body: data.body || '',
      icon: 'icon-192.png',
      // Same tag per gym day: a new reminder replaces the last one instead of stacking up, and still buzzes.
      tag: data.tag || 'reminder',
      renotify: true,
      data: { url: data.url || '#/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '#/', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => w.url.startsWith(self.registration.scope));
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(target).catch(() => {});
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
