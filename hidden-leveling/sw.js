// Hidden Leveling — service worker : l'appli marche hors ligne une fois ouverte.
const CACHE = 'hl-v2';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/logo.png',
  'sons/tap.mp3', 'sons/fenetre_ouverture.mp3', 'sons/notification.mp3', 'sons/quete_accomplie.mp3',
  'sons/xp.mp3', 'sons/niveau_superieur.mp3', 'sons/passage_de_rang.mp3', 'sons/scan.mp3',
  'sons/alerte.mp3', 'sons/glitch.mp3', 'sons/demarrage.mp3', 'sons/refus.mp3'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (pour avoir les mises à jour), cache si hors ligne.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
