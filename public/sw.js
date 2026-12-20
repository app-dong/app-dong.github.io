const CACHE = "dong-app-v4";
const FILES = [
  "./",
  "./manifest.webmanifest",
  "./config.js",
  "./icon-v4-192.png",
  "./icon-v4-512.png",
];
const NETWORK_FIRST = /(manifest\.webmanifest|icon[^/]*\.png|config\.js)(\?.*)?$/;
const MATCH_OPTIONS = { ignoreSearch: true };

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(FILES.map((file) => cache.add(new Request(file, { cache: "reload" })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("dong-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === "https://fonts.googleapis.com" || url.origin === "https://fonts.gstatic.com") {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const net = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || net;
      }),
    );
    return;
  }

  if (!req.url.startsWith(self.registration.scope) || url.pathname.startsWith("/api")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put("./", response.clone());
          }
          return response;
        })
        .catch(async () => (await caches.match(req, MATCH_OPTIONS)) || (await caches.match("./", MATCH_OPTIONS)) || Response.error()),
    );
    return;
  }

  if (NETWORK_FIRST.test(req.url)) {
    event.respondWith(
      fetch(req, { cache: "reload" })
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(req, response.clone());
          }
          return response;
        })
        .catch(async () => (await caches.match(req, MATCH_OPTIONS)) || Response.error()),
    );
    return;
  }

  event.respondWith(
    caches.match(req, MATCH_OPTIONS).then(
      (cached) =>
        cached ||
        fetch(req).then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(req, response.clone());
          }
          return response;
        }),
    ),
  );
});
