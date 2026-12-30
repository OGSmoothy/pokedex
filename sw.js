// Garde l'interface disponible hors ligne. Les prix viennent toujours du réseau.
const CACHE = 'pokedex-v26';
const FILES = ['./', 'index.html', 'style.css', 'inter.woff2', 'inter-ext.woff2', 'logic.js', 'history.js', 'home.js', 'tilt.js', 'tcg.js', 'dex.js', 'trade.js', 'crop.js', 'reveal.js', 'secours.js', 'limitless.js', 'images.js','sync.js', 'games.js', 'api.js', 'scanner.js', 'rectify.js', 'descriptor.js', 'vstore.js', 'visual.js', 'visualworker.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Réseau d'abord pour recevoir les mises à jour, cache en secours.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
