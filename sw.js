// Service worker: ให้ติดตั้งเป็นแอปได้ และเปิดหน้าเว็บได้แม้เน็ตไม่ดี
// หน้าเว็บเปิดจากตัวที่เก็บไว้ในเครื่องก่อน (เร็ว) แล้วอัปเดตตัวใหม่ไว้ใช้ครั้งถัดไป
// ไม่เก็บข้อมูลจากหลังบ้าน (Google Apps Script) และไม่เก็บภาพแผนที่
const CACHE = 'fleet-v14';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const cdn = /cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.hostname);
  if (!sameOrigin && !cdn) return; // หลังบ้าน, แผนที่ ฯลฯ ให้ไปตามปกติ
  if (req.mode === 'navigate' || (sameOrigin && url.pathname.endsWith('.html'))) {
    // เปิดแอปเร็ว: ใช้หน้าที่เก็บไว้ในเครื่องทันที แล้วโหลดตัวใหม่เก็บไว้ใช้ครั้งถัดไป
    // (ถ้ายังไม่เคยเก็บ หรือเก็บไว้นานเกิน 3 วัน ค่อยรอโหลดจากเน็ต)
    const net = fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
      const age = hit ? Date.now() - new Date(hit.headers.get('date') || 0).getTime() : Infinity;
      if (hit && age < 2592e5) return hit;
      return net.catch(() => hit || caches.match('./index.html'));
    }));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
