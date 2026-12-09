// Offline cache so the app opens at a listing with no signal. Bump VERSION on every deploy.
const VERSION = "stg-lead-sheet-v20";
const ASSETS = ["./","app.css","app.js","index.html","jspdf.umd.min.js","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","consult-layout.json","consult-page-1.png","consult-page-2.png","consult-page-3.png","consult-page-4.png","consult-page-5.png","consult-page-6.png","layout.json","page-1.png","page-2.png","page-3.png","page-4.png","page-5.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first, always checking GitHub for a newer file (no-cache), so updates arrive at once when online.
// Cache fallback so the app works offline.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
