// Service Worker：オフライン用キャッシュ（stale-while-revalidate）+ プッシュ通知の受信
// 同一オリジンのGETだけをキャッシュする。FirebaseやGoogleのAPIはキャッシュしない。
// 表示はまずキャッシュから出し、裏で新しいものを取って次回に反映する。
// 新しいService Workerが有効になったら、ページ側が「再読み込み」トーストを出す。
const CACHE_VERSION = 'timetable-v3';
const SHELL = [
  './',
  './timetable.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    // 1つ失敗しても全体を止めない
    await Promise.allSettled(SHELL.map((u) => cache.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 同一オリジン以外（Firebase / Google Fonts / シラバス等）は素通し＝キャッシュしない
  if (url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    if (cached) {
      e.waitUntil(network.catch(() => {}));
      return cached;
    }
    const res = await network;
    if (res) return res;
    // オフラインで未キャッシュのページ遷移は、キャッシュ済みのトップを出す
    if (req.mode === 'navigate') {
      const shell = await cache.match('./') || await cache.match('./timetable.html');
      if (shell) return shell;
    }
    return new Response('オフラインです', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});

// --- Firebase Cloud Messaging（読み込めなくても他の機能は動くようにしておく） ---
try {
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
  firebase.initializeApp({
    apiKey: "AIzaSyALuD1Iw_LvgMcaYD1twnBCRQbvtLjO_fc",
    authDomain: "timetable-14434.firebaseapp.com",
    projectId: "timetable-14434",
    storageBucket: "timetable-14434.firebasestorage.app",
    messagingSenderId: "79300780666",
    appId: "1:79300780666:web:65d0b524f81d85457bd1c3"
  });
  const messaging = firebase.messaging();
  // アプリが閉じているときにプッシュが届いたら、通知を表示する
  messaging.onBackgroundMessage((payload) => {
    const d = (payload && payload.data) || {};
    return self.registration.showNotification(d.title || '時間割', {
      body: d.body || '',
      icon: 'icons/icon-192.png',
      tag: d.tag || 'notice',
      data: { url: d.url || './' }
    });
  });
} catch (err) {
  // オフラインなどで読み込めなかった場合は、通知なしで続行
}

// 通知をタップしたら、サイトを開く（すでに開いていればそのタブを前面に）
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
