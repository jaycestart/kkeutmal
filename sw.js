// 새 버전을 먼저 받고, 인터넷이 없을 때만 저장본을 쓴다. 사전은 커서 저장본을 먼저 쓴다
const C = 'kkeutmal-v1', V = '?v=4';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'style.css' + V, 'app.js' + V, 'core.js' + V, 'link.js' + V, 'data/words.txt?v=1', 'vendor/peerjs.min.js', 'manifest.webmanifest', 'icon-192.png']))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kkeutmal-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  const net = () => fetch(r).then(x => { if (x.ok) { const k = x.clone(); caches.open(C).then(c => c.put(r, k)); } return x; });
  e.respondWith(r.url.includes('/data/') ? caches.match(r).then(h => h || net()) : net().catch(() => caches.match(r, { ignoreSearch: r.mode === 'navigate' })));
});
