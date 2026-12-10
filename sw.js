/* Grain-Graze service worker — keeps the app screens on the phone so it opens fast.
   Farm records always come live from the database (never cached). */
const CACHE = 'grain-graze-v3';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'calc.js', 'db.js', 'app.js', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'manifest.webmanifest', 'brand/logo-original-style.svg',
  'illus/chick.svg', 'illus/chicken.svg', 'illus/sale.svg', 'illus/feather.svg', 'illus/feed-sack.svg', 'illus/receipt.svg', 'illus/goat.svg', 'illus/egg.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isShell = url.origin === location.origin;
  if (!isShell) return; // Supabase API & receipts: straight to network
  // Network first (so updates arrive), fall back to the saved copy when there is no signal
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
