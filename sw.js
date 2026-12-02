// Service Worker: macht die App offline-fähig (Cache-First).
//
// UPDATE VERÖFFENTLICHEN:
//   1. VERSION hier erhöhen (und APP_VERSION in js/config.js auf denselben Wert).
//   2. Neue Dateien in ASSETS eintragen.
//   3. Prüfen: node tools/check-sw.mjs
// Der Browser erkennt die geänderte sw.js, lädt alle Dateien in einen neuen Cache und
// die App zeigt "Neue Version verfügbar". Alte Caches werden danach gelöscht.

const VERSION = '1.1.0';
const CACHE = `gym-tracker-${VERSION}`;

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'css/app.css',
  'js/app.js',
  'js/backup.js',
  'js/charts.js',
  'js/config.js',
  'js/db.js',
  'js/demo.js',
  'js/migrate.js',
  'js/model.js',
  'js/pwa.js',
  'js/router.js',
  'js/stats.js',
  'js/ui.js',
  'js/util.js',
  'js/sheets/exercise.js',
  'js/sheets/picker.js',
  'js/sheets/summary.js',
  'js/views/exercises.js',
  'js/views/history.js',
  'js/views/home.js',
  'js/views/progress-exercise.js',
  'js/views/progress.js',
  'js/views/session.js',
  'js/views/settings.js',
  'js/views/template-edit.js',
  'js/views/templates.js',
  'lib/chart.umd.min.js',
  'lib/Sortable.min.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// Installieren: alle Dateien in den neuen Cache laden.
// cache: 'reload' umgeht den HTTP-Cache, damit wirklich die neue Version geladen wird.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })));
  })());
  // Kein skipWaiting hier: Die neue Version übernimmt erst, wenn du in der App
  // "Aktualisieren" tippst (oder die App komplett geschlossen war).
});

// Aktivieren: alte Caches dieser App löschen und offene Seiten übernehmen.
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('gym-tracker-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

// Entwicklungsserver (node tools/serve.mjs → localhost:8080): immer zuerst frische Dateien,
// der Cache dient nur als Rückfall ohne Netz. Überall sonst (GitHub Pages): Cache-First.
const DEV = self.location.hostname === 'localhost' && self.location.port === '8080';

async function networkFirst(request, cache) {
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response.ok && response.type === 'basic') cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request.mode === 'navigate' ? 'index.html' : request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

// Anfragen: zuerst aus dem Cache, sonst aus dem Netz (und dann für später merken).
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (DEV) return networkFirst(request, cache);

    // Seitenaufrufe (auch mit ?parametern) bekommen immer die App-Hülle.
    if (request.mode === 'navigate') {
      const shell = await cache.match('index.html');
      if (shell) return shell;
    }

    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    } catch (err) {
      if (request.mode === 'navigate') {
        const shell = await cache.match('index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'GET_VERSION') event.ports[0]?.postMessage({ version: VERSION });
});
