// Cornerstone Admissions service worker (ADR 0051): shows phone alerts for new WhatsApp messages and opens the chat.
// Nothing is cached: the portal always loads fresh.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Cornerstone Admissions", {
      body: data.body || "New message",
      icon: "/app-icon-192.png",
      badge: "/app-icon-192.png",
      tag: data.tag,
      renotify: true,
      data: { url: data.url || "/inbox" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = new URL((event.notification.data && event.notification.data.url) || "/inbox", self.location.origin);
  if (url.origin !== self.location.origin) url = new URL("/inbox", self.location.origin); // only ever our own pages
  url = url.href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if (new URL(w.url).origin === self.location.origin && "navigate" in w) {
          return w.focus().then(() => w.navigate(url));
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
