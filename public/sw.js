// این دو خط هنگام build با scripts/sw-precache.mjs پر می‌شوند
const BUILD_ID = "dev";
const BUILD_FILES = [];
const CACHE = `dong-app-${BUILD_ID}`;
const FILES = [
  "./",
  "./manifest.webmanifest",
  "./config.js",
  "./icon-v4-192.png",
  "./icon-v4-512.png",
];
const NETWORK_FIRST = /(manifest\.webmanifest|icon[^/]*\.png|config\.js)(\?.*)?$/;
const MATCH_OPTIONS = { ignoreSearch: true };

// اگر شبکه کند یا قطعِ پنهان باشد، بعد از ۴ ثانیه سراغ کش می‌رویم
function networkFirst(network, fallback) {
  const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
  return Promise.race([network.catch(() => null), timeout]).then(
    async (res) => res || (await fallback()) || network,
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([...FILES, ...BUILD_FILES].map((file) => new Request(file, { cache: "reload" }))))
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
    const network = fetch(req).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put("./", response.clone());
      }
      return response;
    });
    event.respondWith(
      networkFirst(network, async () => (await caches.match(req, MATCH_OPTIONS)) || (await caches.match("./", MATCH_OPTIONS))),
    );
    return;
  }

  if (NETWORK_FIRST.test(req.url)) {
    const network = fetch(req, { cache: "reload" }).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(req, response.clone());
      }
      return response;
    });
    event.respondWith(networkFirst(network, () => caches.match(req, MATCH_OPTIONS)));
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
