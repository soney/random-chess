// Offline support. App files: network first (so updates show up right away),
// falling back to the cache when offline. Images, sounds and fonts: cache first,
// so change the version number below whenever one of those files changes.
const PREFIX = "piece-picker-";
const CACHE = PREFIX + "v2";
const CORE = [
  "./", "index.html", "style.css", "manifest.webmanifest", "fonts/fredoka-latin.woff2",
  ...["main", "env", "pieces", "state", "audio", "confetti", "stage", "wheel", "random", "screen", "install"].map((f) => `js/${f}.js`),
  ...["tick", "win", "unfurl", "whoosh", "pop", "up", "down", "nope", "click"].map((f) => `sounds/${f}.wav`),
  ...["king", "queen", "rook", "bishop", "knight", "pawn", "hello"].map((f) => `sounds/${f}.mp3`),
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png",
  ...["w", "b"].flatMap((s) => ["K", "Q", "R", "B", "N", "P"].map((t) => `pieces/${s}${t}.svg`)),
];

self.addEventListener("install", (e) => {
  // "reload" skips the browser's own cache, which may still hold old files
  const files = CORE.map((url) => new Request(url, { cache: "reload" }));
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(files)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // only our own old caches: other apps on this domain have caches here too
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function fetchAndStore(req, cache) {
  const res = await fetch(req);
  if (res.status === 200) cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  return (await cache.match(req)) || fetchAndStore(req, cache);
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    return await fetchAndStore(req, cache);
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === "navigate" && (await cache.match("index.html")));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(/\.(svg|png|wav|mp3|woff2)$/.test(url.pathname) ? cacheFirst(req) : networkFirst(req));
});
