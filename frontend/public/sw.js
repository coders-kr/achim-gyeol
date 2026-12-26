const CACHE = "achim-gyeol-v14";
const READER_ASSETS = [];
const RECEIVED_EDITION = "./briefing/delivery/";
const SHELL = ["./", "./briefing/", RECEIVED_EDITION, "./archive/", "./preferences/", "./trust/", "./manifest.webmanifest", "./mail-icon.svg", "./received-horizon.svg"];
self.addEventListener("install", (event) => event.waitUntil(caches.open(CACHE)
  .then(cache => cache.addAll([...SHELL, ...READER_ASSETS]))
  .then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("achim-gyeol-") && key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const isApi = url.origin === self.location.origin && url.pathname.startsWith("/api/");
  if (url.origin !== self.location.origin) return;
  const isPublicBriefingApi = /^\/api\/briefings(?:\/(?:today|\d{4}-\d{2}-\d{2}))?$/.test(url.pathname) && !url.search;

  // Preferences, device sessions and operator endpoints must never enter a
  // shared Cache Storage entry. Cache keys do not vary by authorization header.
  if (isApi && !isPublicBriefingApi) {
    event.respondWith(fetch(event.request));
    return;
  }

  // Only public, non-personalized data belongs in the shared cache. The
  // reader has its own last-edition fallback for personalized responses.
  const network = fetch(event.request);
  const cacheable = isApi ? !event.request.headers.has("X-Achim-Device") :
    !url.search && (event.request.mode === "navigate" || ["style", "script", "font", "image"].includes(event.request.destination));
  if (cacheable) {
    event.waitUntil(network.then(async response => {
      if (!response.ok || response.status === 206 || response.headers.get("Vary") === "*") return;
      const copy = response.clone();
      if (isApi && (await copy.clone().json()).personalized) return;
      await (await caches.open(CACHE)).put(event.request, copy);
    }).catch(() => undefined));
  }
  event.respondWith(network.catch(async () => {
    const cached = await caches.match(event.request);
    // An offline briefing is readable, but is not a fresh publication check.
    if (cached && isApi && isPublicBriefingApi) {
      const headers = new Headers(cached.headers);
      headers.set("X-Achim-Offline", "1");
      return new Response(cached.body, { status: cached.status, headers });
    }
    if (cached) return cached;
    if (event.request.mode === "navigate") {
      const page = SHELL.find(path => path.endsWith("/") && new URL(path, self.registration.scope).pathname === url.pathname);
      return (await caches.match(page || "./")) || Response.error();
    }
    return Response.error();
  }));
});
self.addEventListener("push", (event) => {
  const data = event.data?.json() ?? { title: "아침결", body: "발행한 뉴스와 근거를 확인하세요." };
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, icon: "./mail-icon.svg", badge: "./mail-icon.svg",
    tag: data.tag || "achim-gyeol-daily", renotify: true,
    data: { url: data.url || new URL(RECEIVED_EDITION, self.registration.scope).href },
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || RECEIVED_EDITION, self.registration.scope).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => new URL(client.url).origin === new URL(target).origin);
    if (existing) { await existing.navigate(target); return existing.focus(); }
    return clients.openWindow(target);
  }));
});
