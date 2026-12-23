// Hält die App-Dateien auf dem Gerät. Trainingsdaten liegen in IndexedDB, nicht hier.
const LAGER = "gym-__VERSION__";
const DATEIEN = ["./", "index.html", "app.js", "stil.css", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "fonts/barlow-500.woff2", "fonts/barlow-700.woff2", "fonts/saira.woff2"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(LAGER).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((k) => Promise.all(k.filter((n) => n.startsWith("gym-") && n !== LAGER).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.open(LAGER).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r ?? fetch(e.request)));
});
