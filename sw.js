/* Grain-Graze service worker — keeps the app screens on the phone so it opens with no signal.
   Farm records are never cached here: the app keeps its own copy (js/data/repo.js) and the
   Supabase requests always go straight to the network. Bump CACHE when the file list changes. */
const CACHE = 'grain-graze-v7';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'manifest.webmanifest',
  'js/main.js', 'js/state.js',
  'js/core/calc.js', 'js/core/farm.js', 'js/core/format.js', 'js/core/kinds.js', 'js/core/report.js', 'js/core/rules.js', 'js/core/xlsx.js',
  'js/data/demo.js', 'js/data/demo-seed.js', 'js/data/idb.js', 'js/data/images.js', 'js/data/repo.js', 'js/data/supabase.js',
  'js/ui/actions.js', 'js/ui/batch.js', 'js/ui/chart.js', 'js/ui/export.js', 'js/ui/dom.js', 'js/ui/form.js', 'js/ui/parts.js', 'js/ui/sheets.js',
  'js/views/login.js', 'js/views/owner.js', 'js/views/staff.js', 'js/views/worker.js',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'brand/logo-original-style.svg',
  'illus/chick.svg', 'illus/chicken.svg', 'illus/sale.svg', 'illus/feather.svg', 'illus/feed-sack.svg', 'illus/receipt.svg', 'illus/goat.svg', 'illus/sheep.svg', 'illus/egg.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase & receipts: straight to network
  // Network first (so updates arrive), fall back to the saved copy when there is no signal
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
