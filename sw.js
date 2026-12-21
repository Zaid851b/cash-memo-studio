/* ==========================================================================
   CASH MEMO STUDIO v37.2 — PWA SERVICE WORKER (sw.js)
   Static App Shell Cache • Network-First HTML • Bypasses Google OAuth/Drive
   ========================================================================== */
var CACHE_NAME = 'cms-studio-v37.2';
var STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo.svg',
  './privacy.html',
  './terms.html',
  './design-system.css?v=37.2',
  './app-shell.css?v=37.2',
  './invoice-sheets.css?v=37.2',
  './store.js?v=37.2',
  './license.js?v=37.2',
  './drive-sync.js?v=37.2',
  './drive-auto-reconnect.js?v=37.2',
  './config.js?v=37.2',
  './pin-lock.js?v=37.2',
  './designer.js?v=37.2',
  './thermal.js?v=37.2',
  './editor.js?v=37.2',
  './khata.js?v=37.2',
  './catalog.js?v=37.2',
  './party-pricing-v37.js?v=37.2',
  './settings.js?v=37.2',
  './app.js?v=37.2',
  './saas-v37.js?v=37.2',
  './bearing-inventory-v37.js?v=37.2',
  './accounting-v37.js?v=37.2',
  './security-backup-v37.js?v=37.2'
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
