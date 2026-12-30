// Push-only worker. The MM Club stays installable and keeps web push, but the
// application shell is never cached here: every page and bundle comes from the
// current deployment.
const LEGACY_CACHE_PREFIX = "mm-club-";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      const legacyCaches = cacheNames.filter((name) => name.startsWith(LEGACY_CACHE_PREFIX));
      await Promise.allSettled(legacyCaches.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

function appOfScope() {
  const path = new URL(self.registration.scope).pathname;
  if (path.startsWith("/comercial")) return { name: "MM Comercial", icon: "/icon-192.png", home: "/comercial", scope: "/comercial" };
  if (path.startsWith("/atendimento")) return { name: "MM Atendimento", icon: "/icon-atendimento-192.png", home: "/atendimento", scope: "/atendimento" };
  return { name: "MM Club", icon: "/icon-192.png", home: "/dashboard", scope: "/" };
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  // The same worker file runs once per app scope ("/", "/comercial", "/atendimento"):
  // each registration has its own push subscription, so each app only gets its own pushes.
  const app = appOfScope();
  const title = payload.title || app.name;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || "Tens uma nova notificação.",
      icon: app.icon,
      badge: app.icon,
      tag: payload.id || "mm-club-notification",
      data: { href: payload.href || app.home },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const href = event.notification.data?.href || "/";
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
      // Open the tap in a window of this app (not, say, the members' app on the same phone).
      const scope = appOfScope().scope;
      const clients = all.filter((c) => {
        const path = new URL(c.url).pathname;
        return scope === "/" ? !path.startsWith("/comercial") && !path.startsWith("/atendimento") : path.startsWith(scope);
      });
      for (const client of clients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client) client.navigate(href);
          return;
        }
      }
      return self.clients.openWindow(href);
    }),
  );
});