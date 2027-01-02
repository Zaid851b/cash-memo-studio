/* ==========================================================================
   CASH MEMO STUDIO v38.2 — PWA SERVICE WORKER (sw.js)
   Offline Static Shell + Export Libs + PNG Icons • Bypasses Auth/PIN & Google APIs
   Cache rotation cleans only old `cms-studio-*` caches • Non-destructive updates
   ========================================================================== */
var CACHE_PREFIX = 'cms-studio-';
var CACHE_NAME = 'cms-studio-v38.2.100';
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
  './css/design-system.css?v=38.2.41',
  './css/app-shell.css?v=38.2.55',
  './css/invoice-sheets.css?v=38.2.95',
  './lib/qrcode.min.js?v=38.2',
  './lib/html2canvas.min.js?v=38.2',
  './js/core/store.js?v=38.2.100',
  './js/core/config.js?v=38.2.88',
  './js/core/play-billing.js?v=38.2.95',
  './js/core/license.js?v=38.2.95',
  './js/core/drive-sync.js?v=38.2.100',
  './js/core/drive-snapshot.js?v=38.2.97',
  './js/core/drive-auto-reconnect.js?v=38.2.92',
  './js/core/pin-lock.js?v=38.2.92',
  './js/billing/designer.js?v=38.2.82',
  './js/billing/thermal.js?v=38.2',
  './js/billing/editor.js?v=38.2.95',
  './js/business/khata.js?v=38.2.95',
  './js/business/catalog.js?v=38.2.94',
  './js/business/party-pricing.js?v=38.2',
  './js/app/settings.js?v=38.2.99',
  './js/app/app.js?v=38.2.82',
  './js/app/tab-swipe.js?v=38.2.31',
  './js/app/ui-polish.js?v=38.2.94',
  './js/app/aura-ux.js?v=38.2.94',
  './js/app/saas-shell.js?v=38.2.8',
  './js/business/bearing-inventory.js?v=38.2.95',
  './js/business/accounting.js?v=38.2.9',
  './js/app/security-backup.js?v=38.2.13'
];

// External auth, PIN lock, OAuth, and Drive/Sheets endpoints must never be cached
var BYPASS_HOSTS = [
  'cms-pin-lock.zdbastawala.workers.dev',
  'cms-licensing.zdbastawala.workers.dev',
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
    url.pathname.endsWith('/privacy') ||
    url.pathname.endsWith('/terms') ||
    url.pathname.endsWith('/manifest.json')
  );
}

// Unwrap redirected 200 responses (e.g. Cloudflare Pages 308 clean-URL redirects)
// so Cache Storage and navigation responses never carry redirected === true.
function normalizeResponse(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  return res.blob().then(function (body) {
    return new Response(body, {
      status: res.status,
      statusText: res.statusText,
      headers: new Headers(res.headers)
    });
  });
}

function cacheIfOk(req, res) {
  if (!res || !res.ok || res.type !== 'basic') return;
  normalizeResponse(res.clone()).then(function (clean) {
    return caches.open(CACHE_NAME).then(function (cache) {
      return cache.put(req, clean);
    });
  }).catch(function () {});
}

function offlineMessageResponse(text) {
  return new Response(text, {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

function offlineFallbackFor(req, url) {
  var p = url.pathname || '';
  if (p.endsWith('/manifest.json')) {
    return caches.match(req).then(function (c) {
      return c || caches.match('./manifest.json');
    }).then(function (hit) {
      return hit ? normalizeResponse(hit) : offlineMessageResponse('Manifest unavailable offline.');
    });
  }
  if (p.endsWith('/privacy.html') || p.endsWith('/privacy')) {
    return caches.match(req).then(function (c) {
      return c || caches.match('./privacy.html');
    }).then(function (hit) {
      return hit ? normalizeResponse(hit) : offlineMessageResponse('Privacy Policy unavailable offline.');
    });
  }
  if (p.endsWith('/terms.html') || p.endsWith('/terms')) {
    return caches.match(req).then(function (c) {
      return c || caches.match('./terms.html');
    }).then(function (hit) {
      return hit ? normalizeResponse(hit) : offlineMessageResponse('Terms & Conditions unavailable offline.');
    });
  }
  return caches.match(req).then(function (c) {
    return c || caches.match('./');
  }).then(function (c2) {
    return c2 || caches.match('./index.html');
  }).then(function (c3) {
    return c3 || caches.match('./index.html', { ignoreSearch: true });
  }).then(function (hit) {
    return hit ? normalizeResponse(hit) : offlineMessageResponse('App unavailable offline.');
  });
}

function notifyClients(payload) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: false }).then(function (clients) {
    clients.forEach(function (client) {
      try { client.postMessage(payload); } catch (e) {}
    });
  }).catch(function () {});
}

function fetchWithTimeout(req, opts, timeoutMs) {
  if (typeof AbortController !== 'function') {
    return fetch(req, opts);
  }
  var ctrl = new AbortController();
  var fetchOpts = Object.assign({}, opts || {}, { signal: ctrl.signal });
  var timer = setTimeout(function () {
    try { ctrl.abort(); } catch (e) {}
  }, timeoutMs || 10000);
  return fetch(req, fetchOpts).then(function (res) {
    clearTimeout(timer);
    return res;
  }, function (err) {
    clearTimeout(timer);
    throw err;
  });
}

self.addEventListener('install', function (event) {
  // Two-phase atomic install: fetch & normalize all assets before opening CACHE_NAME.
  // A failed fetch never opens/touches Cache Storage; a write error cleans up only CACHE_NAME.
  event.waitUntil(
    Promise.all(STATIC_ASSETS.map(function (asset) {
      return fetchWithTimeout(asset, { redirect: 'follow', cache: 'reload' }, 12000).then(function (res) {
        if (!res || !res.ok || res.type !== 'basic') {
          throw new Error('Failed to precache ' + asset + ' (status ' + (res ? res.status : 'none') + ')');
        }
        return normalizeResponse(res).then(function (cleanRes) {
          return { asset: asset, res: cleanRes };
        });
      });
    })).then(function (entries) {
      return caches.open(CACHE_NAME).then(function (cache) {
        return Promise.all(entries.map(function (entry) {
          return cache.put(entry.asset, entry.res);
        }));
      }).then(function () {
        return self.skipWaiting();
      }).catch(function (writeErr) {
        return caches.delete(CACHE_NAME).catch(function () {}).then(function () {
          throw writeErr;
        });
      });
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

function networkFirstWithTimeout(req, url, timeoutMs) {
  return new Promise(function (resolve, reject) {
    var settled = false;
    var softTimeout = timeoutMs || 2500;
    var hardTimeout = Math.max(softTimeout + 3500, 6000);

    var softTimer = setTimeout(function () {
      if (settled) return;
      offlineFallbackFor(req, url).then(function (cachedRes) {
        if (!settled && cachedRes && cachedRes.status === 200) {
          settled = true;
          clearTimeout(hardTimer);
          resolve(cachedRes);
        }
      }).catch(function () {});
    }, softTimeout);

    var hardTimer = setTimeout(function () {
      if (settled) return;
      settled = true;
      clearTimeout(softTimer);
      offlineFallbackFor(req, url).then(resolve, reject);
    }, hardTimeout);

    fetch(req).then(function (res) {
      if (res && res.ok) {
        cacheIfOk(req, res);
        if (!settled) {
          settled = true;
          clearTimeout(softTimer);
          clearTimeout(hardTimer);
          if (req.mode === 'navigate' && res.redirected) {
            normalizeResponse(res).then(resolve, function () { resolve(res); });
          } else {
            resolve(res);
          }
        }
        return;
      }
      if (!settled) {
        settled = true;
        clearTimeout(softTimer);
        clearTimeout(hardTimer);
        offlineFallbackFor(req, url).then(function (cachedRes) {
          resolve((cachedRes && cachedRes.status === 200) ? cachedRes : res);
        }).catch(function () { resolve(res); });
      }
    }).catch(function (err) {
      if (!settled) {
        settled = true;
        clearTimeout(softTimer);
        clearTimeout(hardTimer);
        offlineFallbackFor(req, url).then(resolve, reject);
      }
    });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (shouldBypassCache(url)) return;

  if (isNetworkFirstRequest(req, url)) {
    event.respondWith(networkFirstWithTimeout(req, url, 2500));
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;
      return fetchWithTimeout(req, undefined, 10000).then(function (res) {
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
