const CACHE_NAME = 'intra-pwa-2.15.0';
const OCR_CACHE_NAME = 'intra-pwa-ocr-v1';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest?v=2.15.0',
  './vendor/leaflet/leaflet.css?v=2.15.0',
  './vendor/leaflet/leaflet.js?v=2.15.0',
  './css/app.css?v=2.15.0',
  './js/constants.js',
  './js/icons.js',
  './js/formatters.js',
  './js/printerCatalog.js',
  './js/privacyAndTheme.js',
  './js/ocrParsers.js',
  './js/storage.js',
  './js/telemetry.js',
  './js/geo.js',
  './js/api.js',
  './js/manager-portal.js',
  './js/cameraAndScan.js',
  './js/modals.js',
  './js/listAndDetailViews.js',
  './js/app.js?v=2.15.0',
  './icons/apple-touch-icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/logo-mark.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => {
        if (!self.registration.active) {
          return self.skipWaiting();
        }
        return undefined;
      })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== OCR_CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

async function matchFallback(req) {
  const cached = await caches.match(req, { ignoreSearch: true });
  if (cached) return cached;
  if (req.mode === 'navigate') {
    return (await caches.match('./index.html', { ignoreSearch: true })) || null;
  }
  return null;
}

async function networkFirstWithTimeout(req, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(req, { cache: 'no-cache', signal: controller.signal });
    clearTimeout(timer);
    if (resp && resp.ok) {
      if (resp.type === 'basic') {
        const clone = resp.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
      }
      return resp;
    }
    const fallback = await matchFallback(req);
    return fallback || resp || Response.error();
  } catch {
    clearTimeout(timer);
    const fallback = await matchFallback(req);
    return fallback || Response.error();
  }
}

function staleWhileRevalidate(req, event) {
  return caches.match(req, { ignoreSearch: true }).then((cached) => {
    const networkPromise = fetch(req, { cache: 'no-cache' })
      .then((resp) => {
        if (resp && resp.ok && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(networkPromise);
      return cached;
    }
    return networkPromise.then((resp) => {
      if (resp && resp.ok) return resp;
      return matchFallback(req).then((fb) => fb || resp || Response.error());
    });
  });
}

function isOcrOrScannerCdnAsset(url) {
  const host = String(url.hostname || '').toLowerCase();
  const path = String(url.pathname || '').toLowerCase();
  if (host === 'cdn.jsdelivr.net') {
    return (
      path.includes('tesseract') ||
      path.includes('@zxing/browser') ||
      /\.wasm(\.js)?$/.test(path) ||
      /\.traineddata(\.gz)?$/.test(path)
    );
  }
  if (host.includes('projectnaptha.com') || host.includes('tessdata')) {
    return /\.traineddata(\.gz)?$/.test(path) || path.includes('tesseract');
  }
  return false;
}

async function cacheFirstOcr(req) {
  const cache = await caches.open(OCR_CACHE_NAME);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const resp = await fetch(req);
    if (resp && resp.ok) {
      cache.put(req, resp.clone()).catch(() => {});
    }
    return resp;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Cache Tesseract WASM / traineddata / ZXing CDN assets for offline OCR
  if (url.origin !== self.location.origin && isOcrOrScannerCdnAsset(url)) {
    event.respondWith(cacheFirstOcr(req));
    return;
  }

  // Never cache live API, same-origin backend gateways, portal, geocoders, or map tiles
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/intra-api/') ||
    url.pathname.startsWith('/portal/') ||
    url.pathname === '/portal' ||
    url.hostname.includes('lantaservice.com') ||
    (url.hostname.includes('lantaservice.ru') && url.origin !== self.location.origin) ||
    url.hostname.includes('yandex.net') ||
    url.hostname.includes('openstreetmap.org') ||
    url.hostname.includes('komoot.io') ||
    url.hostname.includes('overpass-api.de') ||
    url.hostname.includes('basemaps.cartocdn.com') ||
    url.hostname.includes('mail.ru')
  ) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  const isHtmlNav = req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    /\.html$/i.test(url.pathname);

  if (isHtmlNav) {
    event.respondWith(networkFirstWithTimeout(req, 2000));
    return;
  }

  const isAppShellStatic = url.pathname.includes('/vendor/') ||
    /\.(css|js|mjs|webmanifest)$/i.test(url.pathname);

  if (isAppShellStatic) {
    event.respondWith(staleWhileRevalidate(req, event));
    return;
  }

  // Static images/icons use cache-first with background refresh
  event.respondWith(staleWhileRevalidate(req, event));
});

self.addEventListener('notificationclick', (event) => {
  event.notification?.close();
  const taskId = Number(event.notification?.data?.taskId || 0);
  const targetUrl = taskId > 0 ? `./?openTask=${encodeURIComponent(String(taskId))}` : './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if (taskId > 0) {
            client.postMessage({ type: 'OPEN_TASK', taskId });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
