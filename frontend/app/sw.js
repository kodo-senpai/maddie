// Maddie service worker: network-first for app code, cache-first for clips and images.
const CACHE = 'maddie-app-v7';
const NAMES = [
  'neutral', 'happy', 'surprised', 'confused', 'angry',
  'crying', 'shy', 'love', 'sleepy', 'yawn',
  'sparkle', 'smug', 'shocked', 'annoyed', 'thinking',
  'excited', 'sad', 'playful', 'starstruck', 'content'
];
const CLIPS = [
  ...NAMES.map((n) => './clips/maddie/' + n + '.webp'),
  ...NAMES.map((n) => './clips/raven/' + n + '.webp')
];

const SHELL = [
  './',
  './index.html',
  './style.css',
  './lobby3d.css',
  './app.js',
  './config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './img/lobby/lobby-bg-day.webp',
  './img/lobby/lobby-bg-night.webp',
  './img/lobby/char-kai.webp',
  './img/lobby/char-luna.webp',
  ...CLIPS
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  const isCode = req.mode === 'navigate' ||
    ['document', 'script', 'style', 'worker', 'manifest'].includes(req.destination);

  if (isCode) {
    // stale-while-revalidate: open instantly from cache, update in the background
    event.respondWith(
      caches.match(req).then((hit) => {
        const fresh = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => hit || caches.match('./index.html'));
        if (hit) return hit;
        return fresh;
      })
    );
  } else {
    // cache-first for clips, images, icons
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
  }
});
