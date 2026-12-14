// Offline cache so the app opens at a listing with weak signal. Bump VERSION on every deploy.
const VERSION = "lls-v4.0-2026-12-14";
const ASSETS = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "jspdf.umd.min.js",
  "sheet-layout.json", "details-layout.json", "details-page-1.png", "details-page-2.png", "details-page-3.png", "details-page-4.png", "details-page-5.png", "details-page-6.png", "details-page-7.png", "page-1.png", "page-2.png", "page-3.png", "page-4.png", "page-5.png",
  "page-5-flow.png", "notes-card.png", "systems-card.png", "deficiencies-card.png", "services-card.png", "inclusions-card.png", "rooms-page.png", "blank-page.png", "room-card.png", "room-card-white.png", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first, always asking GitHub whether the file changed (no-cache), so updates arrive at once when online.
// Cache fallback so it works offline.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
