/* =============================================
   DocScan PWA — Service Worker
   Offline-first caching strategy
   ============================================= */

const CACHE_NAME   = 'docscan-v1.0.0';
const CDN_CACHE    = 'docscan-cdn-v1.0.0';

// App shell files to cache on install
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// CDN resources to cache when fetched
const CDN_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://fonts.googleapis.com/css2?family=Space+Mono:ital,wght@0,400;0,700;1,400&family=Syne:wght@400;600;700;800&display=swap',
];

// ==========================================
// INSTALL — cache app shell
// ==========================================
self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Cache app shell files (ignore failures for individual files)
      const results = await Promise.allSettled(
        APP_SHELL.map(url => cache.add(url).catch(e => console.warn(`Failed to cache ${url}:`, e)))
      );

      // Try to cache CDN assets
      const cdnCache = await caches.open(CDN_CACHE);
      await Promise.allSettled(
        CDN_URLS.map(url =>
          fetch(url, { mode: 'cors' })
            .then(res => res.ok ? cdnCache.put(url, res) : null)
            .catch(e => console.warn(`Failed to cache CDN ${url}:`, e))
        )
      );

      await self.skipWaiting();
    })()
  );
});

// ==========================================
// ACTIVATE — clean old caches
// ==========================================
self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(key => key !== CACHE_NAME && key !== CDN_CACHE)
          .map(key => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

// ==========================================
// FETCH — serve from cache, fallback to network
// ==========================================
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome-extension and other non-http requests
  if (!url.protocol.startsWith('http')) return;

  // For Google Fonts CSS — network first, cache fallback
  if (url.hostname === 'fonts.googleapis.com') {
    event.respondWith(networkFirst(request, CDN_CACHE));
    return;
  }

  // For Google Fonts files — cache first
  if (url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(request, CDN_CACHE));
    return;
  }

  // For CDN JS files — cache first (they're versioned)
  if (url.hostname === 'cdnjs.cloudflare.com') {
    event.respondWith(cacheFirst(request, CDN_CACHE));
    return;
  }

  // For app shell — stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAME));
    return;
  }
});

// ==========================================
// CACHING STRATEGIES
// ==========================================

/**
 * Cache First: Check cache, if miss fetch and cache.
 * Good for versioned/immutable assets.
 */
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

/**
 * Network First: Try network, fall back to cache.
 * Good for frequently updated resources.
 */
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response('', { status: 503, statusText: 'Offline' });
  }
}

/**
 * Stale-While-Revalidate: Serve from cache immediately,
 * then update cache in background.
 * Good for app shell files.
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request).then(response => {
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);

  return cached || fetchPromise || new Response('', { status: 503 });
}

// ==========================================
// BACKGROUND SYNC (future enhancement)
// ==========================================
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports[0].postMessage({ version: CACHE_NAME });
  }
});
