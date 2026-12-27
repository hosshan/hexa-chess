/**
 * オフラインでも遊べるようにする Service Worker。GitHub Pages で開いたときだけ登録される。
 * ページは通信を優先し、つながらない・遅いときだけ保存した版を使う。公開した更新がすぐ届くようにするため。
 */
const CACHE = 'hexa-chess-v1';
const PAGE = './';
const FILES = [PAGE, './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png'];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const PATIENCE = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      // 同じドメインの別のページのキャッシュには触らない
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('hexa-chess-') && k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function page(event) {
  const cache = await caches.open(CACHE);
  const fresh = fetch(event.request).then(async (r) => {
    // ?lang=ja などの違いは画面側で処理するので、保存は 1 つでよい
    if (r.ok) await cache.put(PAGE, r.clone());
    return r;
  });
  // 待ちきれずに保存した版を返したあとも、次回のために取り終える
  event.waitUntil(fresh.catch(() => {}));
  const saved = await cache.match(PAGE);
  if (!saved) return fresh;
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE, saved));
  const usable = fresh.then(
    (r) => (r.ok ? r : saved),
    () => saved,
  );
  return Promise.race([usable, late]);
}
async function saved(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  // フォントの CSS は中身の見えない応答になり、失敗を見分けられない。CORS で取り直す
  const r = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
  if (r.ok) await cache.put(request, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.mode === 'navigate') {
    if (url.pathname === scope.pathname || url.pathname === `${scope.pathname}index.html`)
      e.respondWith(page(e));
  } else if (FONTS.includes(url.origin)) e.respondWith(saved(request));
  else if (FILES.some((f) => new URL(f, scope).href === url.href)) e.respondWith(saved(request));
});
