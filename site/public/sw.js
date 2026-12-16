self.addEventListener("push", (e) => {
  const d = e.data ? e.data.json() : { title: "Undercut", body: "", url: "./" };
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: d.tag, data: { url: d.url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data.url));
});
