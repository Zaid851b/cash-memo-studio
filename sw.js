/* ==========================================================================
   CASH MEMO STUDIO v36.5 — PWA SERVICE WORKER (sw.js)
   Static App Shell Cache • Network-First HTML • Bypasses Google OAuth/Drive
   ========================================================================== */
var CACHE_NAME = 'cms-studio-v36.6';
var STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo.svg',
  './privacy.html',
  './terms.html',
  './design-system.css?v=36.6',
  './app-shell.css?v=36.6',
  './invoice-sheets.css?v=36.6',
  './store.js?v=36.6',
  './license.js?v=36.6',
  './drive-sync.js?v=36.6',
  './drive-auto-reconnect.js?v=36.6',
  './config.js?v=36.6',
  './pin-lock.js?v=36.6',
  './designer.js?v=36.6',
  './thermal.js?v=36.6',
  './editor.js?v=36.6',
  './khata.js?v=36.6',
  './catalog.js?v=36.6',
  './settings.js?v=36.6',
  './app.js?v=36.6'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(STATIC_ASSETS);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE_NAME; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // Never intercept Google OAuth, Drive, Sheets, or external API calls
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      return cached || fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});
