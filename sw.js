/* Sara PWA Service Worker
 * Network-first for navigation; cache-first for same-origin static assets.
 * Cross-origin AI/Worker requests and API routes are never cached.
 */
const CACHE_NAME = "sara-ai-shell-v3";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./assets/app-icon.svg"];
const API_PATHS = [/^\/api(?:\/|$)/, /\/workers\.dev(?:\/|$)/];
const isSameOrigin = (url) => url.origin === self.location.origin;
const isApiRequest = (url) => API_PATHS.some((pattern) => pattern.test(url.pathname));
const cacheable = (response) => response && response.ok && response.type === "basic" &&
  !/no-store/i.test(response.headers.get("Cache-Control") || "");

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async (path) => {
      try {
        const request = new Request(new URL(path, self.registration.scope), { cache: "reload" });
        const response = await fetch(request);
        if (cacheable(response)) await cache.put(request, response);
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith("sara-ai-shell-") && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!isSameOrigin(url) || isApiRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (cacheable(response)) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(new URL("./index.html", self.registration.scope), response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match(new URL("./index.html", self.registration.scope))) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (cacheable(response)) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
