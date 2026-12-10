/*
 * DEEDS NOT WORDS: 1909 — offline support for classroom Chromebooks.
 *
 * - Pages (index.html): network first, so a new or restored version always loads when online;
 *   falls back to the cached copy when the school Wi-Fi drops.
 * - Built game files (assets/*-hash.js|css): cache first (their names change every release).
 * - Art, icons & other files: served from cache, refreshed in the background.
 */
const CACHE = 'dnw-1909-v2.3';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const ART = [
  './assets/art/title_splash.webp',
  './assets/art/portrait_pankhurst.webp',
  './assets/art/portrait_inglis.webp',
  './assets/art/portrait_dunlop.webp',
  './assets/art/portrait_macleod.webp',
  './assets/art/portrait_mr_williams.webp',
  './assets/art/poster_votes.png',
  './assets/models/scott_monument.glb',
  './assets/models/bandstand_gazebo.glb',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE).catch(() => undefined);
      await cache.addAll(ART).catch(() => undefined);
      // Also cache the hashed game bundle referenced by index.html, so the very first
      // visit is enough for the game to work offline afterwards.
      try {
        const res = await fetch('./index.html', { cache: 'no-cache' });
        const html = await res.text();
        const urls = Array.from(html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g), (m) => m[1]);
        if (urls.length) await cache.addAll(urls);
      } catch {
        // Offline during install: runtime caching will fill in later
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('dnw-1909-') && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          const cache = await caches.open(CACHE);
          cache.put('./index.html', fresh.clone()).catch(() => undefined);
          return fresh;
        } catch {
          const cached = (await caches.match(req)) || (await caches.match('./index.html'));
          return cached || Response.error();
        }
      })(),
    );
    return;
  }

  const isHashedBuild = /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(?:js|css)$/.test(url.pathname);
  if (isHashedBuild) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put(req, fresh.clone()).catch(() => undefined);
        }
        return fresh;
      })(),
    );
    return;
  }

  // Stale-while-revalidate for everything else (art, icons, manifest)
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone()).catch(() => undefined);
          return res;
        })
        .catch(() => undefined);
      return cached || (await network) || Response.error();
    })(),
  );
});
