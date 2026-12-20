/* Service worker for Danny Expense. Generated at build time from src/sw-template.js. */
const VERSION = "1.0.0+202612201500";
const FILES = [
  "./",
  "./assets/index-CRNQ4D2E.js",
  "./assets/index-CiuEymPt.css",
  "./index.html",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./manifest.webmanifest"
];
const CACHE = 'danny-expense-' + VERSION;

// Install: download every file of this version. The new worker then waits until the
// app tells it to take over (the "New version — reload" banner), so a running app is
// never switched to new code halfway through.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
  );
});

// Activate: delete the files of older versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('danny-expense-') && key !== CACHE) await caches.delete(key);
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'GET_VERSION') event.source && event.source.postMessage({ version: VERSION });
});

// Fetch: app files come from the cache first, so the app opens offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE).then((c) => c.match('./index.html')).then((hit) => hit || fetch(req))
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req))
  );
});
