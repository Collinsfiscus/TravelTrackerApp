// Offline support for Atlas.
//
// Two strategies on purpose:
//   * app shell (html/css/js)  -> network first, cache as fallback.
//     So when you push a change to GitHub Pages you get it on the next load
//     instead of being stuck on a cached copy, but the app still opens offline.
//   * big static data + vendor -> cache first. These never change.
const CACHE = 'atlas-v12';

const PRECACHE = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css',
  'js/app.js', 'js/store.js', 'js/geo.js', 'js/globe.js', 'js/views.js', 'js/routes.js', 'js/trails.js',
  'vendor/globe.gl.min.js',
  'data/regions.json', 'data/country-names.json', 'data/cities.txt',
  'assets/world.png', 'assets/world-relief.jpg',
  'assets/icon.svg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png'
];

const isImmutable = (p) => p.includes('/data/') || p.includes('/vendor/') || p.includes('/assets/');

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(PRECACHE.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;   // leave the online city lookup alone

  if (isImmutable(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  // App shell: go to the network, skipping the browser's own HTTP cache so a
  // freshly pushed version actually lands. Fall back to whatever we have.
  e.respondWith(
    fetch(req.url, { cache: 'reload', credentials: 'same-origin' }).then(res => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('index.html')))
  );
});
