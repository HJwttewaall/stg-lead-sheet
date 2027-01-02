// Keeps the whole app on the device so it opens at once, with or without signal. Bump VERSION on every deploy
// (and BUILD in app.js). Each version is one complete set of files, so old and new are never mixed.
const VERSION = "stg-forms-4.4-2027-01-02";
const ASSETS = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "jspdf.umd.min.js",
  "sheet-layout.json", "details-layout.json", "details-page-1.png", "details-page-2.png", "details-page-3.png", "details-page-4.png", "details-page-5.png", "details-page-6.png", "details-page-7.png", "page-1.png", "page-2.png", "page-4.png", 
  "page-5-flow.png", "notes-card.png", "systems-card.png", "deficiencies-card.png", "services-card.png", "inclusions-card.png", "rooms-page.png", "blank-page.png", "room-card.png", "room-card-white.png", "icon-180.png", "icon-192.png", "icon-512.png"];
const HOME = new URL("./", self.location).href, MINE = new Set(ASSETS.map(a => new URL(a, HOME).href));
self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(ASSETS.map(a => new Request(a, { cache: "reload" })));          // always fresh copies
  if ((await caches.keys()).some(k => k.startsWith("lls-v"))) await self.skipWaiting();   // coming from 4.1 or earlier
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION && (k.startsWith("stg-forms-") || k.startsWith("lls-v"))) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("message", e => {
  if (e.data === "switch") self.skipWaiting();
  if (e.data === "version" && e.ports[0]) e.ports[0].postMessage(VERSION);
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url); u.search = ""; u.hash = "";
  if (!MINE.has(u.href)) return;                                                // anything else goes to the network as usual
  e.respondWith(caches.open(VERSION).then(c => c.match(u.href)).then(r => r || fetch(e.request)));
});
