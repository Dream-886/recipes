// 刷新数据 / 检查新版本。
//
// 为什么要单独做一个按钮：GitHub Pages 上 index.html、app.js、app.css 都会被
// 浏览器和「添加到主屏幕」的 WebView 缓存，下拉刷新只重拉菜谱数据，
// 拿不到新代码。这里把缓存整个清掉再重新载入页面，才能真正拉到最新版本。
//
// 顺序很重要：先清 Cache Storage，再绕过 HTTP 缓存重拉一次首页，
// 最后 location.reload()。少一步都可能还是旧的那份。

const CACHE_PREFIXES = ['workbox', 'recipes'];

async function clearCaches() {
  if (typeof caches === 'undefined' || !caches.keys) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)))
        .map((key) => caches.delete(key).catch(() => false)),
    );
  } catch {}
}

// 当前页面上脚本的版本号，长得像 app.js?v=xxxx。
export function currentVersion() {
  try {
    const script = document.querySelector('script[src*="app.js"]');
    if (!script) return '';
    const match = (script.getAttribute('src') || '').match(/[?&]v=([^&]+)/);
    return match ? match[1] : '';
  } catch {
    return '';
  }
}

// 去服务器问一句最新版本号是多少，和本地比一下。
export async function checkVersion() {
  const mine = currentVersion();
  try {
    const response = await fetch(`./index.html?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'cache-control': 'no-cache' },
    });
    if (!response.ok) return { latest: mine, fresh: false, unknown: true };
    const html = await response.text();
    const match = html.match(/app\.js\?v=([^"']+)/);
    const latest = match ? match[1] : mine;
    return { latest, fresh: Boolean(mine) && latest === mine };
  } catch {
    return { latest: mine, fresh: false, unknown: true };
  }
}

// 清缓存 → 绕过缓存取一次首页 → 重载。
export async function refreshApp() {
  await clearCaches();
  try {
    await fetch(`./index.html?t=${Date.now()}`, { cache: 'no-store' });
  } catch {}
  // 换地址进去，确保不是从历史记录里拿的旧页面。
  location.reload();
}
