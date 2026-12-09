// Offline support. The app itself is fetched from the network first (so an update shows up on the next open),
// and the saved copy is used only when there's no signal. Bump CACHE when this file changes.
const CACHE = 'evlog-v3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// one saved copy per file: "./?a=start" and "./" are the same page
const keyOf = req => { const u = new URL(req.url); u.search = ''; if (u.pathname.endsWith('/')) u.pathname += 'index.html'; return u.href; };

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // sync calls go straight to the network
  const key = keyOf(req);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = (await cache.match(key)) || (req.mode === 'navigate' ? await cache.match(new URL('index.html', location.href).href) : null);
    // a new request built from the URL: a navigation request can't be re-fetched with options
    const net = fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
      .then(res => { if (res && res.ok) cache.put(key, res.clone()); return res; });
    if (!saved) return net;
    // a weak signal in the garage shouldn't leave the app hanging: use the saved copy after 4 s or with no network
    try {
      return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))]);
    } catch (err) {
      return saved;
    }
  })());
});
