// The build supplies PUBLIC_FILES and REVISION using the exact export bytes.
// Use the directory in the cache name so adjacent previews never evict each other.
const root = self.registration.scope;
const prefix = 'longshang-offline/' + encodeURIComponent(root) + '/';
const name = prefix + REVISION;
const files = new Set(PUBLIC_FILES.map(file => new URL(file, root).href));
const home = new URL('index.html', root).href;

self.addEventListener('install', event => {
  // addAll is atomic. An incomplete download cannot replace a working version.
  event.waitUntil(caches.open(name).then(cache => cache.addAll([...files].map(url =>
    new Request(url, { cache: 'reload', credentials: 'omit', redirect: 'error' })
  ))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const owned = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== name);
    await Promise.all(owned.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  // Only the known build files and the page's ?v= stylesheet links are eligible.
  // Customer media, service APIs, other origins and arbitrary queries are never cached.
  if (url.search && !/^\?v=[0-9]+$/.test(url.search)) return;
  url.hash = '';
  url.search = '';
  const key = url.href === root ? home : url.href;
  if (!files.has(key)) return;
  event.respondWith((async () => {
    const saved = await caches.match(key, { cacheName:name });
    return saved || fetch(request);
  })());
});
