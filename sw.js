/* مؤقت المذاكرة — service worker: قشرة التطبيق تشتغل أوفلاين، والـ auth و Firestore بيفضلوا شبكة مباشرة */
const CACHE = 'study-timer-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon-180.png'];
const CDN = 'https://www.gstatic.com/firebasejs/';

self.addEventListener('install', function (e) {
  e.waitUntil((async function () {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map(function (u) {
      return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (e) {
  e.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;                     // sign-in / firestore writes go straight to the network
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && req.url.indexOf(CDN) !== 0) return; // firebase auth + firestore: never touched
  if (url.pathname.indexOf('version.json') !== -1) return; // ملف النسخ دايماً من الشبكة عشان التحديث يبان فورًا
  if (req.headers.get('range')) return;                  // let media/range requests through

  if (req.mode === 'navigate') {
    e.respondWith((async function () {
      try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) { const c = await caches.open(CACHE); c.put('./index.html', fresh.clone()); }
        return fresh;
      } catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }

  e.respondWith((async function () {
    const cached = await caches.match(req);
    const net = fetch(req).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return null; });
    if (cached) return cached;
    const res = await net;
    return res || new Response('', { status: 504, statusText: 'offline' });
  })());
});
