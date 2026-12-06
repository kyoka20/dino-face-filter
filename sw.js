/**
 * Smart Service Worker for Dino Cam
 * - Heavy immutable MediaPipe WASM & face_landmarker.task (~14 MB): CACHE-FIRST
 *   (Instant <1s startup on repeat opens!)
 * - App files (HTML, JS, CSS, fire_sheet.webp): NETWORK-FIRST
 *   (Guaranteed auto-update every time we push to GitHub, no need to re-add Home Screen!)
 */

const MODEL_CACHE = "dino-cam-mediapipe-v1";
const APP_CACHE = "dino-cam-app-v4";

const IMMUTABLE_HOSTS = [
  "cdn.jsdelivr.net",
  "storage.googleapis.com",
];

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== MODEL_CACHE && k !== APP_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 1. Heavy immutable MediaPipe WASM & .task model -> Cache-First (huge speedup!)
  if (IMMUTABLE_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const fresh = await fetch(req);
        if (fresh && (fresh.ok || fresh.type === "opaque")) {
          cache.put(req, fresh.clone());
        }
        return fresh;
      })
    );
    return;
  }

  // 2. App shell & assets (same origin) -> Network-First (always auto-updates!)
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((fresh) => {
          if (fresh && fresh.ok) {
            const copy = fresh.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(req, copy));
          }
          return fresh;
        })
        .catch(() => caches.match(req))
    );
  }
});
