// نسخه کش را با هر تغییر در آیکن/منیفست/صفحه بالا ببرید تا کش قدیمی پاک شود
const CACHE = "dong-app-v3";
const FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./config.js",
  "./icon-v4-192.png",
  "./icon-v4-512.png",
];

// این فایل‌ها همیشه اول از شبکه گرفته می‌شوند تا تغییر آیکن/منیفست
// هیچ‌وقت پشت کش قدیمی گیر نکند
const NETWORK_FIRST = /(manifest\.webmanifest|icon[^/]*\.png|config\.js)(\?.*)?$/;
const MATCH_OPTIONS = { ignoreSearch: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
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
  if (req.method !== "GET") return;

  // کش سبک فونت‌های گوگل برای حفظ ظاهر در حالت آفلاین
  if (
    req.url.startsWith("https://fonts.googleapis.com/") ||
    req.url.startsWith("https://fonts.gstatic.com/")
  ) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || net;
      }),
    );
    return;
  }

  if (!req.url.startsWith(self.registration.scope)) return;

  const fromCache = (request) => caches.match(request, MATCH_OPTIONS);

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put("./index.html", response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await fromCache(req)) ||
            (await caches.match("./index.html", MATCH_OPTIONS));
          return cached || Response.error();
        }),
    );
  } else if (NETWORK_FIRST.test(req.url)) {
    event.respondWith(
      fetch(req, { cache: "reload" })
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(req, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = await fromCache(req);
          if (cached) return cached;
          if (/\/config\.js(\?.*)?$/.test(req.url)) {
            return new Response("", {
              headers: { "Content-Type": "application/javascript; charset=utf-8" },
            });
          }
          return Response.error();
        }),
    );
  } else {
    event.respondWith(fromCache(req).then((cached) => cached || fetch(req)));
  }
});
