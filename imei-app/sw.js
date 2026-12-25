/* Service worker: lưu giao diện để mở nhanh + xử lý bấm vào thông báo */
const CACHE = 'imei-app-v3';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'data.js', 'icon.svg', 'manifest.webmanifest', 'vendor/xlsx.full.min.js', 'vendor/html2canvas.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // dữ liệu Supabase luôn lấy mới
  // Ưu tiên bản mới từ mạng, mất mạng thì dùng bản đã lưu
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
