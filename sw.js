// Offline-Speicher der App. Bei jeder Änderung an den Dateien die Versionsnummer erhöhen,
// dann holt sich die installierte App beim nächsten Start die neue Fassung.
const CACHE = 'finanzen-v19';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/inter-latin-ext-wght-normal.woff2',
  './fonts/inter-tight-latin-wght-normal.woff2',
  './fonts/inter-tight-latin-ext-wght-normal.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !k.startsWith('training-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cachePut(req, res) {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Die Trainings-App unter training/ hat ihren eigenen Offline-Speicher
  if (url.pathname.includes('/training/')) return;

  // Die Seite selbst: erst aus dem Netz (damit Updates ankommen), ohne Netz aus dem Speicher
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(
      fetch(req).then(res => cachePut('./index.html', res)).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Eigene Dateien (auch Schrift und Texterkennung): aus dem Speicher, sonst laden und merken
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => cachePut(req, res)))
    );
  }
});
