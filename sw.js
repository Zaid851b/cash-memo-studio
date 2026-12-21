/* ==========================================================================
   CASH MEMO STUDIO v38.2 — PWA SERVICE WORKER (sw.js)
   100% Offline Static Shell + Export Libs + PNG Icons • Bypasses Google APIs
   ========================================================================== */
var CACHE_NAME = 'cms-studio-v38.2';
var STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './privacy.html',
  './terms.html',
  './css/design-system.css?v=38.2',
  './css/app-shell.css?v=38.2',
  './css/invoice-sheets.css?v=38.2',
  './lib/qrcode.min.js?v=38.2',
  './lib/html2canvas.min.js?v=38.2',
  './js/core/store.js?v=38.2',
  './js/core/license.js?v=38.2',
  './js/core/drive-sync.js?v=38.2',
  './js/core/drive-auto-reconnect.js?v=38.2',
  './js/core/config.js?v=38.2',
  './js/core/pin-lock.js?v=38.2',
  './js/billing/designer.js?v=38.2',
  './js/billing/thermal.js?v=38.2',
  './js/billing/editor.js?v=38.2',
  './js/business/khata.js?v=38.2',
  './js/business/catalog.js?v=38.2',
  './js/business/party-pricing.js?v=38.2',
  './js/app/settings.js?v=38.2',
  './js/app/app.js?v=38.2',
  './js/app/saas-shell.js?v=38.2',
  './js/business/bearing-inventory.js?v=38.2',
  './js/business/accounting.js?v=38.2',
  './js/app/security-backup.js?v=38.2'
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
