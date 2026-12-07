// 离线首屏：把外壳（index.html / app.js / app.css / 图标）预缓存一份。
// 版本号由 build.mjs 在构建时替换成资源指纹；换了版本就换缓存名，旧的整个删掉。
//
// 三条刻意的选择：
//   * 导航请求走「网络优先」：联网时永远拿最新首屏，断网才回落到缓存；
//   * 指纹资源按带 ?v= 的完整地址预缓存、精确匹配（不做 ignoreSearch）：
//     指纹不一致就去网络拿新的，绝不把旧代码喂给新页面——「刷新数据」
//     清不到这个缓存（前缀是 zhuoji-），所以匹配必须自己保证不吐旧的；
//   * 带 query 的运行期请求（如 ?t= 时间戳）不写缓存，免得同一份 HTML 存一堆副本。

const VERSION = '__BUILD_VERSION__';
const CACHE = `zhuoji-${VERSION}`;

const CORE = [
  './',
  './index.html',
  `./app.css?v=${VERSION}`,
  `./app.js?v=${VERSION}`,
  './manifest.webmanifest',
  './icon.png',
  './icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // 逐个加：某一个取不到不该让整批预缓存失败。
      // 老 WebKit 不认 Request 的 cache 选项时退回普通地址，装不上也比装了吐旧代码强。
      await Promise.all(
        CORE.map((url) => {
          let request;
          try {
            request = new Request(url, { cache: 'reload' });
          } catch {
            request = url;
          }
          return cache.add(request).catch(() => {});
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith('zhuoji-') && key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // 接口（api.aiyz.cloud）和跨域资源不拦，交给浏览器。
  if (url.origin !== self.location.origin) return;

  // 页面导航：联网优先，断网回落到缓存的 index.html。
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            cache.put('./index.html', fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch (error) {
          const cache = await caches.open(CACHE);
          const cached = (await cache.match('./index.html')) || (await cache.match('./'));
          return cached || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // 精确匹配（含 ?v= 指纹）：对得上才说明是这一版的资源。
      const hit = await cache.match(request);
      if (hit) return hit;
      try {
        const response = await fetch(request);
        // 只缓存不带 query 的；?v= 已由预缓存管，?t= 是一次性的，存了只会攒垃圾。
        if (response && response.ok && !url.search) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch (error) {
        return Response.error();
      }
    })(),
  );
});
