/* T2C service worker: lets the app open from the home screen, and show the last page if you are offline.
   It only touches this site's own files, never the chat service. */
var CACHE = 't2c-v93';
var MEDIA = 't2c-media'; /* pictures and files from chat, kept so a reload does not download them again */
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== MEDIA && k.indexOf('transformers') !== 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  /* chat pictures and files: the link changes every time but the file never does, so remember it by its path */
  if (url.origin !== self.location.origin) {
    if (/\.supabase\.co$/.test(url.hostname) && /^\/storage\/v1\/object\/(sign|public|authenticated)\//.test(url.pathname) && !req.headers.get('range')) {
      var key = new Request(url.origin + url.pathname);
      e.respondWith(caches.open(MEDIA).then(function (c) {
        return c.match(key).then(function (hit) {
          if (hit) return hit;
          return fetch(req.url, { mode: 'cors', credentials: 'omit' }).then(function (res) {
            if (res && res.ok) {
              c.put(key, res.clone()).then(function () { return c.keys(); }).then(function (ks) {
                if (ks.length > 300) return c.delete(ks[0]);
              }).catch(function () {});
            }
            return res;
          }).catch(function () { return fetch(req); });
        });
      }).catch(function () { return fetch(req); }));
    }
    return;
  }
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) { return hit || caches.match('./').then(function (h) { return h || caches.match('./index.html'); }); });
    })
  );
});

/* push notifications (sent by the server, work even when T2C is closed) */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'T2C', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    var ios = /iPhone|iPad|iPod/.test(self.navigator.userAgent || '');
    // if T2C is open and in front, the page shows its own alert (iPhones must always show one)
    if (!ios && cs.some(function (c) { return c.visibilityState === 'visible'; })) return;
    return self.registration.showNotification(d.title || 'T2C', {
      body: d.body || '', tag: d.tag || 't2c', renotify: true, silent: false, vibrate: [200, 100, 200, 100, 300],
      icon: 'icon-192.png', badge: 'icon-192.png', data: { chat: d.chat || '' }
    });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) { if ('focus' in cs[i]) return cs[i].focus(); }
    return self.clients.openWindow('./');
  }));
});
