/* Club Bosco · service worker. Solo recibe los avisos y abre la tarjeta al tocarlos: no guarda nada en
   caché, así el menú y la tarjeta siempre se ven al día. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Club Bosco', {
    body: d.body || '',
    icon: '/art/club-icon-192.png',
    badge: '/art/club-icon-192.png',
    tag: d.tag || 'club',
    renotify: true,
    data: { url: d.url || '/club' }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = new URL((e.notification.data && e.notification.data.url) || '/club', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf('/club') > -1 && 'focus' in list[i]) return list[i].focus();
    }
    return self.clients.openWindow(url);
  }));
});
