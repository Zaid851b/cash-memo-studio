/* ==========================================================================
   CASH MEMO STUDIO v38.2 — PWA SERVICE WORKER (sw.js)
   Offline Static Shell + Export Libs + PNG Icons • Bypasses Auth/PIN & Google APIs
   Cache rotation cleans only old `cms-studio-*` caches • Non-destructive updates
   ========================================================================== */
var CACHE_PREFIX = 'cms-studio-';
var CACHE_NAME = 'cms-studio-v38.2.14';
var SYNC_TAG = 'cms-drive-sync-queue';
var PERIODIC_SYNC_TAG = 'cms-periodic-sync';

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
  './css/app-shell.css?v=38.2.5',
  './css/invoice-sheets.css?v=38.2.6',
  './lib/qrcode.min.js?v=38.2',
  './lib/html2canvas.min.js?v=38.2',
  './js/core/store.js?v=38.2.13',
  './js/core/license.js?v=38.2.7',
  './js/core/config.js?v=38.2.14',
  './js/core/drive-sync.js?v=38.2.14',
  './js/core/drive-snapshot.js?v=38.2.13',
  './js/core/drive-auto-reconnect.js?v=38.2.12',
  './js/core/pin-lock.js?v=38.2.12',
  './js/billing/designer.js?v=38.2.7',
  './js/billing/thermal.js?v=38.2',
  './js/billing/editor.js?v=38.2.7',
  './js/business/khata.js?v=38.2',
  './js/business/catalog.js?v=38.2',
  './js/business/party-pricing.js?v=38.2',
  './js/app/settings.js?v=38.2.12',
  './js/app/app.js?v=38.2.7',
  './js/app/saas-shell.js?v=38.2.7',
  './js/business/bearing-inventory.js?v=38.2.9',
  './js/business/accounting.js?v=38.2.9',
  './js/app/security-backup.js?v=38.2.13'
];

// External auth, PIN lock, OAuth, and Drive/Sheets endpoints must never be cached
var BYPASS_HOSTS = [
  'cms-pin-lock.zdbastawala.workers.dev',
  'accounts.google.com',
  'oauth2.googleapis.com',
  'www.googleapis.com',
  'sheets.googleapis.com',
  'drive.googleapis.com',
  'docs.google.com'
];

function shouldBypassCache(url) {
  if (url.origin !== self.location.origin) return true;
  if (BYPASS_HOSTS.indexOf(url.hostname) !== -1) return true;
  if (url.pathname.endsWith('/sw.js')) return true;
  return false;
}

function isNetworkFirstRequest(req, url) {
  return (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/manifest.json')
  );
}

function cacheIfOk(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return;
  var copy = res.clone();
  caches.open(CACHE_NAME).then(function (cache) {
    return cache.put(req, copy);
  }).catch(function () {});
}

function notifyClients(payload) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: false }).then(function (clients) {
    clients.forEach(function (client) {
      try { client.postMessage(payload); } catch (e) {}
    });
  }).catch(function () {});
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(STATIC_ASSETS);
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_NAME; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (shouldBypassCache(url)) return;

  if (isNetworkFirstRequest(req, url)) {
    event.respondWith(
      fetch(req).then(function (res) {
        cacheIfOk(req, res);
        return res;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) return cached;
          if (url.pathname.endsWith('/manifest.json')) {
            return caches.match('./manifest.json');
          }
          return caches.match('./index.html').then(function (shell) {
            return shell || caches.match('./index.html', { ignoreSearch: true });
          });
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetch(req).then(function (res) {
        cacheIfOk(req, res);
        return res;
      });
    })
  );
});

self.addEventListener('message', function (event) {
  var data = event.data;
  if (!data || !data.type) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CMS_GET_VERSION') {
    var info = { type: 'CMS_SW_VERSION', cacheName: CACHE_NAME };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(info);
    } else if (event.source && event.source.postMessage) {
      event.source.postMessage(info);
    }
    return;
  }

  if (data.type === 'CMS_QUEUE_SYNC') {
    try {
      if (self.registration && self.registration.sync && typeof self.registration.sync.register === 'function') {
        event.waitUntil(self.registration.sync.register(SYNC_TAG).catch(function () {}));
      }
    } catch (e) {}
  }
});

// Feature-detected Background Sync hook: delegates actual Drive sync back to foreground app
self.addEventListener('sync', function (event) {
  if (event.tag !== SYNC_TAG) return;
  event.waitUntil(notifyClients({
    type: 'CMS_SYNC_REQUESTED',
    source: 'background-sync',
    tag: event.tag
  }));
});

// Feature-detected Periodic Background Sync hook
self.addEventListener('periodicsync', function (event) {
  if (event.tag !== PERIODIC_SYNC_TAG) return;
  event.waitUntil(notifyClients({
    type: 'CMS_PERIODIC_SYNC',
    source: 'periodic-sync',
    tag: event.tag
  }));
});
