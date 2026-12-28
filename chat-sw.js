// chat-sw.js: shows the notifications a home base sends when a schedule finishes.
//
// The chat page registers it only for people who use a home base (Settings → Home base →
// "Notify this device when a schedule finishes"). The home base encrypts each message for
// this browser (Web Push); the browser decrypts it and hands it to the "push" handler below.
// A message is {title, body, tag, url}: the schedule's name and whether it worked, never
// the result. Tapping it opens the chat page on that result's chat (url is /chat.html#chat=<id>),
// with &msg=<message id> when the home base names the exact result.
//
// There is no fetch handler on purpose: the site loads exactly as it would without this file.

self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener("push", function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = {body: e.data ? e.data.text() : ""}; }
  // every push must show something: Safari stops sending to a page whose pushes stay silent
  e.waitUntil(self.registration.showNotification(String(d.title || "Lucky & Sourdough").slice(0, 120), {
    body: String(d.body || "").slice(0, 300),
    tag: d.tag ? String(d.tag).slice(0, 80) : undefined,
    icon: "apple-touch-icon.png",
    data: {url: typeof d.url === "string" ? d.url : "chat.html"}
  }));
});

self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || "chat.html", self.registration.scope);
  if (url.origin !== self.location.origin || !/\/chat\.html$/.test(url.pathname)) url = new URL("chat.html", self.registration.scope);
  e.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(function (list) {
    var page = list.find(function (c) { return /\/chat\.html$/.test(new URL(c.url).pathname); });
    if (page) {
      // an open chat page: bring it forward and tell it which chat to show
      page.postMessage({type: "open-chat", hash: url.hash});
      return page.focus();
    }
    return self.clients.openWindow(url.href);
  }));
});
