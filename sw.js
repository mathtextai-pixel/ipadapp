// Caches the app itself (not photos) so BoardCam opens even if the Wi-Fi drops.
// Network first, so updates pushed to GitHub show up the next time it opens online.
const CACHE = 'boardcam-v33';
const ASSETS = [
  './', './index.html', './style.css', './app.js', './manifest.webmanifest', './fun.json', './mascot.js', './run.js', './figures.js', './mission.js', './mission.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './vendor/pdfjs/pdf.min.mjs', './vendor/pdfjs/pdf.worker.min.mjs',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      // old copies of the app go; 'boardcam-week' (the downloaded decks) stays
      .then(keys => Promise.all(keys.filter(k => k.startsWith('boardcam-v') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([
        fetch(req),
        new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 3000)),
      ]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (_) {
      const hit = await cache.match(req, { ignoreSearch: true });
      return hit || fetch(req);
    }
  })());
});
