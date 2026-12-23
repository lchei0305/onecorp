const CACHE = "onecorp-v114";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) =>
      Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

function isStaticMediaOrVendor(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname === "/three.min.js" ||
    /\.(?:png|jpe?g|webp|svg|woff2?)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (
    u.origin !== location.origin ||
    u.pathname.startsWith("/api/") ||
    u.pathname === "/gmail-oauth-callback.html" ||
    u.pathname === "/firebase-applet-config.json"
  ) {
    return;
  }
  if (isStaticMediaOrVendor(u.pathname)) {
    e.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(e.request).then((hit) => {
          if (hit) return hit;
          return fetch(e.request).then((r) => {
            if (r && r.ok) cache.put(e.request, r.clone());
            return r;
          });
        })
      )
    );
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r && r.ok) {
          const c = r.clone();
          caches.open(CACHE).then((cache) => cache.put(e.request, c));
        }
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});

/* ---- Phone Notification Center Web Push ---- */
self.addEventListener("push", (e) => {
  let payload = {
    title: "OneCorp 提醒",
    body: "你有新嘅行程或同事提醒。",
    url: "/",
  };
  try {
    if (e.data) {
      const parsed = e.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: String(parsed.title || payload.title),
          body: String(parsed.body || payload.body),
          url: String(parsed.url || "/"),
        };
      }
    }
  } catch {
    const txt = e.data ? e.data.text() : "";
    if (txt) payload.body = txt;
  }

  e.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/pwa-192x192.png",
      badge: "/pwa-192x192.png",
      data: { url: payload.url },
      tag: "onecorp-alert-" + Date.now(),
    })
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || "/";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
