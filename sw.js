// نسخه کش را با هر تغییر در آیکن/منیفست/صفحه بالا ببرید تا کش قدیمی پاک شود
const CACHE = "dong-app-v2";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./config.js",
  "./icon-192.png",
  "./icon-512.png",
];

// این فایل‌ها همیشه اول از شبکه گرفته می‌شوند تا تغییر آیکن/منیفست
// هیچ‌وقت پشت کش قدیمی گیر نکند
const NETWORK_FIRST = /(manifest\.webmanifest|icon[^/]*\.png|config\.js)(\?.*)?$/;
const MATCH_OPTIONS = { ignoreSearch: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // اصلاح نصب: قبلاً اگر شلِ اپ روی شبکهٔ ضعیف کش نمی‌شد، throw کل
      // سرویس‌ورکر را از کار می‌انداخت و کروم سایت را «قابل نصب» نمی‌دانست.
      // حالا هیچ فایلی نمی‌تواند نصب سرویس‌ورکر را fail کند.
      .then((cache) =>
        Promise.allSettled(
          FILES.map((file) => cache.add(new Request(file, { cache: "reload" }))),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("dong-app-") && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope)) return;

  const fromCache = (request) => caches.match(request, MATCH_OPTIONS);

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(async (response) => {
          if (response.ok) (await caches.open(CACHE)).put("./index.html", response.clone());
          return response;
        })
        .catch(() => fromCache(req).then((cached) => cached || caches.match("./index.html", MATCH_OPTIONS))),
    );
  } else if (NETWORK_FIRST.test(req.url)) {
    event.respondWith(
      fetch(req, { cache: "reload" })
        .then(async (response) => {
          if (response.ok) (await caches.open(CACHE)).put(req, response.clone());
          return response;
        })
        .catch(() => fromCache(req)),
    );
  } else {
    event.respondWith(fromCache(req).then((cached) => cached || fetch(req)));
  }
});
