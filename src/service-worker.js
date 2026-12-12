const cacheName = SHELL_CACHE_NAME;
const shellFiles = SHELL_FILE_LIST;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    shellFiles.map(path => new Request(path, {cache: 'reload'}))
  )).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('maya-shell-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin ||
      (!shellFiles.includes(url.pathname) && event.request.mode !== 'navigate')) return;
  event.respondWith(fetch(event.request).catch(async () =>
    (await caches.open(cacheName)).match(event.request.mode === 'navigate' ? '/' : url.pathname)
      .then(cached => cached || Response.error())
  ));
});
