// woflo.dev Service Worker — zero dependencies, pure Web Standards
// Bump this to bust all caches on deploy
var CACHE = 'woflo-v5';

var SHELL = [
  '/offline',
  '/favicon.svg',
  '/images/logo.webp',
  '/fonts/InterVariable.woff2',
];

/** @type {ServiceWorkerGlobalScope} */
var sw = /** @type {any} */ (self);

// Install: pre-cache shell assets + offline page
sw.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    var cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
  })());
  sw.skipWaiting();
});

// Activate: purge old caches
sw.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(
      keys
        .filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); })
    );
  })());
  sw.clients.claim();
});

// Fetch: network-first for pages, cache-first for assets
sw.addEventListener('fetch', function (e) {
  var req = e.request;

  // Only handle GET
  if (req.method !== 'GET') return;

  // Skip cross-origin requests
  if (!req.url.startsWith(sw.location.origin)) return;

  // Lore (/lore, /lore/app/) is an application with its own files and its own updates: left to
  // the network, so a visitor never gets a stale scene or keeps every deck picture forever.
  var path = new URL(req.url).pathname;
  if (path === '/lore' || path.indexOf('/lore/') === 0) return;

  // The Deadlock store and Magician are sites of their own under this domain. Their pictures and
  // data change without changing address, so they are left to the network as well.
  if (path.indexOf('/deadlock-skins/') === 0 || path.indexOf('/magician/') === 0) return;

  // Navigation (HTML pages) — network-first, fallback to cache, then offline page
  if (req.mode === 'navigate') {
    e.respondWith((async function () {
      try {
        var res = await fetch(req);
        try {
          var cache = await caches.open(CACHE);
          await cache.put(req, res.clone());
        } catch (cacheErr) {}
        return res;
      } catch (networkErr) {
        var cached = await caches.match(req);
        return cached || caches.match('/offline');
      }
    })());
    return;
  }

  // Built files carry a version in their name and fonts never change: cache-first.
  // Everything else is answered from the cache at once and refreshed behind it, so a changed
  // picture shows on the next visit instead of never.
  var fixed = path.indexOf('/_astro/') === 0 || path.indexOf('/fonts/') === 0;
  e.respondWith((async function () {
    var cached = await caches.match(req);
    if (cached && fixed) return cached;
    var fresh = fetch(req).then(async function (res) {
      // Only cache successful same-origin responses
      if (res.ok) {
        var copy = res.clone();
        try {
          var cache = await caches.open(CACHE);
          await cache.put(req, copy);
        } catch (cacheErr) {}
      }
      return res;
    });
    if (!cached) return fresh;
    e.waitUntil(fresh.catch(function () {}));
    return cached;
  })());
});
