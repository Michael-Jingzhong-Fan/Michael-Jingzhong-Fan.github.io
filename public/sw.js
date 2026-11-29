/* Notifications only: private pages, uploads and API responses are never cached. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
function destination(raw) {
  try {
    if (typeof raw !== 'string' || /[\\\u0000-\u0020\u007f]/.test(raw) || raw.length > 500)
      throw new Error();
    const u = new URL(raw, self.location.origin);
    if (u.origin !== self.location.origin) throw new Error();
    return u.href;
  } catch {
    return new URL('/observatory', self.location.origin).href;
  }
}
self.addEventListener('push', (event) => {
  let p = {};
  try {
    const value = event.data?.json();
    if (value && typeof value === 'object') p = value;
  } catch {}
  event.waitUntil(
    self.registration.showNotification(
      typeof p.title === 'string' ? Array.from(p.title).slice(0, 100).join('') : 'The In-Between',
      {
        body:
          typeof p.body === 'string'
            ? Array.from(p.body).slice(0, 300).join('')
            : 'Something new in your space.',
        data: { url: destination(p.url) },
      },
    ),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = destination(event.notification.data?.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((w) => w.url === url);
      return existing ? existing.focus() : self.clients.openWindow(url);
    })(),
  );
});
