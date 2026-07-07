/* GymTrack service worker — instant shell + resilient network handling */
const CACHE_VERSION = "gymtrack-v3";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const API_CACHE = `${CACHE_VERSION}-api`;

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL_CACHE));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// fetch with a timeout so a stalled request never holds the page hostage.
function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(request).then(
      (res) => { clearTimeout(timer); resolve(res); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // only cache GETs
  const url = new URL(request.url);

  // Network-first (with timeout) for /api GETs, falling back to cache then a 503.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetchWithTimeout(request, 10000)
        .then((res) => {
          const copy = res.clone();
          caches.open(API_CACHE).then((c) => c.put(request, copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.match(request).then(
            (c) => c || new Response(JSON.stringify({ offline: true }), { status: 503, headers: { "Content-Type": "application/json" } })
          )
        )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigations (the HTML shell): serve cache instantly, revalidate in the
  // background (stale-while-revalidate). Instant launch that self-heals on deploy.
  if (request.mode === "navigate") {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(SHELL_CACHE).then((c) => c.put(request, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Hashed static assets (/_next/static/**, icons, etc.) are immutable — cache-first.
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res && res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
    })
  );
});

// Listen for outbound queue flush messages from app
self.addEventListener("message", (event) => {
  if (event.data?.type === "FLUSH_QUEUE") {
    event.ports?.[0]?.postMessage({ ok: true });
  }
});
