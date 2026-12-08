self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', () => {}); // فقط برای قابل‌نصب‌بودن؛ هیچ‌چیزی ذخیره نمی‌کند
