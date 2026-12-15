'use strict';
const root = self.registration.scope;
const prefix = 'nod-krai:' + root + ':';
const version = prefix + '2';
const files = ['index.html','app.js','style.css','manifest.webmanifest','icon192.png','icon512.png','touch.png','coast.png'];
const urls = files.map(file => new URL(file,root).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(urls.map(url => new Request(url,{cache:'reload'})))
  ).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== version) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  const asset = url.href === root ? urls[0] : url.href;
  if (!urls.includes(asset)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    return await cache.match(asset) || fetch(event.request);
  })());
});
