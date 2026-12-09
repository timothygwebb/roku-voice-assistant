const CACHE_NAME = 'roku-assistant-v4';
// Relative to the worker script, so the same file works on the LAN
// Flask server (worker at /sw.js) and on GitHub Pages (worker at
// /roku-voice-assistant/sw.js).
const urlsToCache = [
  'ROKU',
  'static/styles.css',
  'static/app.js',
  'static/js/mic-access.js',
  'static/manifest.json',
  'static/icon-192.png',
  'static/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      for (const url of urlsToCache) {
        const response = await fetch(url);
        if (!response.ok) {
          throw new TypeError('Failed to precache ' + url + ': ' + response.status);
        }
        // Store under the requested URL and, when the server redirected
        // (Pages serves ROKU as ROKU/), under the final URL too, so
        // offline navigations to ROKU/ hit the cache. On Flask there is
        // no redirect, so no alias is added and no /ROKU/ route is ever
        // fetched.
        await cache.put(url, response.clone());
        if (response.url !== new URL(url, self.location.href).href) {
          await cache.put(response.url, response);
        }
      }
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  // API calls always go to the network; never serve them from cache.
  if (event.request.url.includes('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        if (response) {
          return response;
        }
        return fetch(event.request);
      })
  );
});
