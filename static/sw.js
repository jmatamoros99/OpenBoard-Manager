const CACHE_NAME = 'openboard-v63';
const ASSETS_TO_CACHE = [
  '/',
  '/static/favicon.png',
  '/static/js/uiFeedback.js',
  '/static/js/paletteStudio.js',
  '/static/manifest.json',
  '/static/js/backupRestore.js',
  '/static/js/cardEdition.js',
  '/static/js/tagManagement.js',
  '/static/js/listManagement.js',
  '/static/js/settingsModal.js',
  '/static/js/cardRecovery.js',
  '/static/js/workstreamManager.js',
  '/static/js/milestoneManager.js',
  '/static/js/roadmap.js',
  '/static/js/roadmapExport.js',
  '/modules/roadmap/static/workstreamManager.js',
  '/modules/roadmap/static/milestoneManager.js',
  '/modules/roadmap/static/roadmap.js',
  '/modules/roadmap/static/roadmapExport.js',
  '/modules/roadmap/static/workstreamManager.js?v=1.1',
  '/modules/roadmap/static/milestoneManager.js?v=1.1',
  '/modules/roadmap/static/roadmap.css?v=1.1',
  '/static/js/eventListeners.js',
  '/static/js/mobileNavigation.js',
  '/static/js/offlineSync.js',
  'https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/Sortable.min.js',
  'https://cdn.jsdelivr.net/npm/leader-line-new@1.1.9/leader-line.min.js',
  'https://cdn.jsdelivr.net/npm/quill@2.0.2/dist/quill.snow.css',
  'https://cdn.jsdelivr.net/npm/quill@2.0.2/dist/quill.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.10/dayjs.min.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.10/plugin/quarterOfYear.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.10/plugin/weekOfYear.js',
  'https://cdn.jsdelivr.net/npm/dayjs@1.11.10/plugin/isBetween.js',
  'https://cdn.jsdelivr.net/npm/html2canvas-pro@1.5.8/dist/html2canvas-pro.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'
];

// Install Event - Pre-cache shell assets resiliently
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pre-caching static app shell');
      return Promise.all(
        ASSETS_TO_CACHE.map((url) => {
          return cache.add(url).catch((err) => {
            console.error(`[Service Worker] Failed to cache resource: ${url}`, err);
          });
        })
      );
    }).then(() => self.skipWaiting())
  );
});

// Activate Event - Clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Clearing old cache', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event - Caching strategy
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const requestUrl = new URL(event.request.url);

  // Skip intercepting API calls (including module APIs) so fetch/offlineSync handle them cleanly.
  if (requestUrl.pathname.startsWith('/api/') || requestUrl.pathname.includes('/api/')) {
    return;
  }

  // Network-First strategy for pages and local scripts to keep them updated
  if (event.request.mode === 'navigate' || requestUrl.pathname.startsWith('/board/') || requestUrl.pathname.startsWith('/roadmap/') || requestUrl.pathname.startsWith('/modules/') || requestUrl.pathname.startsWith('/static/js/')) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return response;
        })
        .catch(() => {
          // If offline, return the cached version
          return caches.match(event.request);
        })
    );
    return;
  }

  // Cache-First strategy for static assets (images, scripts, CSS, CDN scripts)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((response) => {
        // Cache the newly fetched asset
        if (response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      });
    })
  );
});
