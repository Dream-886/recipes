// 云端菜谱库：所有菜谱存在 Cloudflare Worker + D1 里，谁打开都读同一份。
//
// 几处刻意的选择：
//   * 照片也走同一个 Worker。大图和缩略图共用一个 key，靠 ?k=thumb 区分，
//     这样菜谱里只存一个地址，Photo 组件拼一下就能拿到缩略图；
//   * 连不上（断网、Worker 还没部署）时返回 null，调用方退回本机 IndexedDB，
//     不至于白屏；
//   * 第一次连上云端如果云端是空的，会把本机已有的菜谱连同照片一起搬上去。

import { allRecipes, getImage } from './db.js';

const KEY = 'recipes.api';
const TOKEN_KEY = 'recipes.token';

// 部署完 Worker 后把这里换成真实地址；也可以在设置里手改，存在 localStorage。
//
// 为什么不用 *.workers.dev：那个域名在国内被 DNS 污染，解析到黑洞 IP，
// 所以 Worker 绑了自己域名 api.aiyz.cloud。
export const DEFAULT_API = 'https://api.aiyz.cloud';

export function apiBase() {
  try {
    return (localStorage.getItem(KEY) || DEFAULT_API || '').replace(/\/+$/, '');
  } catch {
    return DEFAULT_API;
  }
}

export function setApiBase(value) {
  try {
    localStorage.setItem(KEY, String(value || '').replace(/\/+$/, ''));
  } catch {}
}

export function cloudReady() {
  return Boolean(apiBase());
}

// 「记住登录」存的是 token，不是密码。有效期 90 天，退出登录就清掉。
export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(value) {
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

// 普通请求 8 秒；bootstrap 里的 apiMe 会用 1.5 秒的 Promise.race 再套一层
const TIMEOUT = 8000;

async function call(path, options = {}) {
  const base = apiBase();
  if (!base) throw new Error('还没连上云端');
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), options.timeout || TIMEOUT) : null;
  const token = getToken();
  try {
    const response = await fetch(`${base}${path}`, {
      ...options,
      signal: controller ? controller.signal : undefined,
      headers: {
        ...(options.headers || {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    const type = response.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) {
      const error = new Error((data && data.error) || `云端返回 ${response.status}`);
      error.status = response.status;
      error.code = (data && data.code) || '';
      throw error;
    }
    return data;
  } catch (error) {
    // 自己掐断的超时要说是「太慢了」，不能让它冒泡成一个没状态的错误，
    // 否则调用方只能当成断网，报「连不上」，把用户往检查网络上引。
    if (error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')))) {
      const timedOut = new Error('等太久了');
      timedOut.code = 'timeout';
      timedOut.status = 504;
      throw timedOut;
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ── 账号 ──────────────────────────────────────────────

export async function apiRegister(payload) {
  const data = await call('/api/auth/register', {
    method: 'POST',
    timeout: 25000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (data && data.token) setToken(data.token);
  return data;
}

// 用恢复码重设密码：成功直接带新的 token 和新的恢复码回来。
export async function apiRecover(payload) {
  const data = await call('/api/auth/recover', {
    method: 'POST',
    timeout: 25000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (data && data.token) setToken(data.token);
  return data;
}

export async function apiLogin(payload) {
  const data = await call('/api/auth/login', {
    method: 'POST',
    timeout: 25000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (data && data.token) setToken(data.token);
  return data;
}

export async function apiUpdateProfile(payload) {
  return call('/api/auth/profile', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

// 公告：拿到的是「我还没看的那条」，没有就返回 null。
export async function fetchNotice() {
  return call('/api/notice');
}

export async function markNoticeSeen(id) {
  return call('/api/notice/seen', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

// 通知收件箱：公告、账号消息混在一起，按时间倒序。
export async function listNotifications() {
  return call('/api/notifications');
}

export async function unreadNotifications() {
  return call('/api/notifications/count');
}

export async function readNotification(id) {
  return call('/api/notifications/read', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

export async function readAllNotifications() {
  return call('/api/notifications/read', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ all: true }),
  });
}

// 管理面板（只有管理员能用，worker 那边会再校验一次）
export async function adminUsers() {
  return call('/api/admin/users');
}

export async function adminRecipes() {
  return call('/api/admin/recipes');
}

export async function adminPatchUser(id, payload) {
  return call(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function adminGetNotice() {
  return call('/api/admin/notice');
}

export async function adminSendNotice(payload) {
  return call('/api/admin/notice', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function adminClearNotice() {
  return call('/api/admin/notice', { method: 'DELETE' });
}

export async function adminDeleteUser(id) {
  return call(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function adminSetSettings(payload) {
  return call('/api/admin/settings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function adminAddTitle(payload) {
  return call('/api/admin/titles', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function adminDeleteTitle(id) {
  return call(`/api/admin/titles/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function apiRegMode() {
  return call('/api/auth/mode');
}

// 全站界面风格（公开接口）：暖纸手记 / 磨砂收纳 / 暖橙玻璃。
export async function fetchSkin() {
  return call('/api/skin', { timeout: 6000 });
}

export async function apiTitles() {
  return call('/api/auth/titles');
}

export async function apiPoints() {
  return call('/api/auth/points');
}

export async function adminAudit() {
  return call('/api/admin/audit');
}

// 豆包额度：真实余额（要 AK/SK）+ 这个站自己的用量
export async function adminAiQuota() {
  return call('/api/admin/ai/quota');
}

// 管理员首页的数据看板：今日、本月、最近 7 天、待处理。
export async function adminDashboard() {
  return call('/api/admin/overview', { timeout: 15000 });
}

export async function adminFlagRecipe(id, deleted) {
  return call(`/api/admin/recipes/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deleted: deleted ? 1 : 0 }),
  });
}

export async function apiMe() {
  return call('/api/auth/me');
}

// ── 运行配置下发（site_config 键）────────────────────────────

// 广场轮播：独立后台页管理，保存到 settings.plaza_carousel。
export async function adminGetCarousel() {
  return call('/api/admin/carousel');
}

export async function adminPushCarousel(id) {
  return call('/api/admin/carousel/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

export async function adminPushNotice(payload) {
  return call('/api/admin/notice/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function adminSaveCarousel(payload) {
  return call('/api/admin/carousel', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function fetchSiteConfig() {
  return call('/api/site/config');
}

// 管理员保存站点运营配置（推荐位/活动）。
export async function adminSaveSiteConfig(payload) {
  return call('/api/admin/site/config', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function apiLogout() {
  try {
    await call('/api/auth/logout', { method: 'POST' });
  } catch {}
  setToken('');
}

const asJson = (body) => ({ 'content-type': 'application/json' });

/// 列出云端全部菜谱。连不上就返回 null，让调用方退回本地。
export async function fetchRecipes() {
  if (!cloudReady()) return null;
  try {
    const data = await call('/api/recipes');
    return Array.isArray(data && data.recipes) ? data.recipes : [];
  } catch (error) {
    console.warn('[cloud] 拉取失败', error);
    return null;
  }
}

export async function pushRecipe(recipe) {
  const data = await call(`/api/recipes/${encodeURIComponent(recipe.id)}`, {
    method: 'PUT',
    headers: asJson(),
    body: JSON.stringify(recipe),
  });
  return (data && data.recipe) || recipe;
}

export async function removeRecipe(id) {
  await call(`/api/recipes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function uploadOne(blob, key, kind) {
  const base = apiBase();
  const query = kind === 'thumb' ? `?key=${key}&k=thumb` : `?key=${key}`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 30000) : null;
  try {
    const token = getToken();
    const response = await fetch(`${base}/api/photos${query}`, {
      method: 'POST',
      headers: {
        'content-type': blob.type || 'image/jpeg',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: blob,
      signal: controller ? controller.signal : undefined,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error((data && data.error) || '照片上传失败');
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/// 上传一照片的两份（大图 + 缩略图），返回存进菜谱的那个地址。
export async function uploadPhoto(photo) {
  const key = randomKey();
  await uploadOne(photo.blob, key, 'full');
  if (photo.thumb) {
    try {
      await uploadOne(photo.thumb, key, 'thumb');
    } catch (error) {
      console.warn('[cloud] 缩略图没传上去', error);
    }
  }
  setApiBase(apiBase());
  return `${apiBase()}/api/photos/${key}`;
}

export const isRemoteImage = (id) => typeof id === 'string' && /^https?:\/\//.test(id);

/// 把本机 IndexedDB 里的菜谱连同照片整体搬到云端，返回搬完之后的列表。
export async function pushLocalToCloud(localRecipes, onProgress) {
  const list = localRecipes || (await allRecipes());
  const out = [];
  for (let index = 0; index < list.length; index += 1) {
    const recipe = list[index];
    const imageIds = [];
    for (const id of recipe.imageIds || []) {
      if (isRemoteImage(id)) {
        imageIds.push(id);
        continue;
      }
      try {
        const record = await getImage(id);
        if (!record || !record.blob) continue;
        const url = await uploadPhoto({
          blob: record.blob,
          thumb: record.thumb || record.blob,
        });
        imageIds.push(url);
      } catch (error) {
        console.warn('[cloud] 照片搬迁失败', error);
      }
    }
    const next = { ...recipe, imageIds };
    try {
      await pushRecipe(next);
      out.push(next);
    } catch (error) {
      console.warn('[cloud] 菜谱搬迁失败', error);
      out.push(recipe);
    }
    if (onProgress) onProgress(index + 1, list.length);
  }
  return out;
}

// ── 视觉大模型识别 ─────────────────────────────────────
//
// 照片交给后端 Worker，由它带密钥去调豆包（火山方舟）视觉模型，
// 返回结构化的菜名 / 食材 / 步骤。密钥只存在 Worker 的 secret 里，
// 前端永远看不到，也不会有 key 被打进 app.js。

// 今日还能识别几次。没登录或断网时返回 null，界面上就不显示这一行。
export async function aiStatusInfo() {
  if (!apiBase() || !getToken()) return null;
  try {
    const data = await call('/api/ai/status', { timeout: 6000 });
    return data && data.enabled ? data : null;
  } catch {
    return null;
  }
}

export async function aiAvailable() {
  if (!apiBase() || !getToken()) return false;
  try {
    const data = await call('/api/ai/status', { timeout: 6000 });
    return Boolean(data && data.enabled);
  } catch {
    return false;
  }
}

// 识别一张照片。失败时抛出带 code 的 Error，调用方据此退回本地 OCR。
export async function aiScanPhoto(dataUrl, mime = 'image/jpeg') {
  return call('/api/ai/scan', {
    method: 'POST',
    // 方舟这个模型实测单张要 30–55 秒，留足余量；Worker 那边 75 秒收手，
    // 这里必须比它晚，否则又变成前端把后端掐掉、错报成断网。
    timeout: 90000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ image: dataUrl, mime }),
  });
}

// 抖音图文帖导入：后端解析分享页图集并交给豆包读图整理。
// 14 张图会分成几组并行读，90 秒左右，前端留足 2 分钟。
export async function aiImportDouyin(text) {
  return call('/api/ai/import', {
    method: 'POST',
    timeout: 120000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

// 配料表反推料汁：Pro 读标签 + Lite 复核配方，两步串行，前端留足 130 秒。
export async function aiFormula(images, version = 'home') {
  return call('/api/ai/formula', {
    method: 'POST',
    timeout: 130000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ images, version }),
  });
}

// ── AI 配图（Seedream） ────────────────────────────────
// 保存无图菜谱后，前端静默请求一次：后端用 Seedream 生成一张封面并记到 ai_cover。
// AI 生成的封面原图是 1.5–1.8MB 的 PNG，列表和详情加载都很慢；
// 生成后在浏览器里用 canvas 压成 900px 的 JPEG，再交给 Worker 替换存储。
async function compactAiCover(recipeId, data) {
  const recipe = data && data.recipe;
  const cover = recipe && recipe.aiCover;
  if (!cover || typeof document === 'undefined') return data;
  try {
    const source = await fetch(cover, { cache: 'no-store' });
    if (!source.ok) return data;
    const blob = await source.blob();
    if (blob.size < 160 * 1024) return data;
    let bitmap = null;
    let objectUrl = '';
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(blob);
    } else {
      objectUrl = URL.createObjectURL(blob);
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = objectUrl;
      });
    }
    try {
      const max = 720;
      const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return data;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
      if (!out || out.size >= blob.size) return data;
      const saved = await call(`/api/recipes/${encodeURIComponent(recipeId)}/ai-cover/optimized`, {
        method: 'POST',
        timeout: 40000,
        headers: { 'content-type': 'image/jpeg' },
        body: out,
      });
      return saved && saved.recipe ? saved : data;
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  } catch (error) {
    return data;
  }
}

export async function requestAiCover(recipeId) {
  const data = await call(`/api/recipes/${encodeURIComponent(recipeId)}/ai-cover`, {
    method: 'POST',
    timeout: 110000,
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  return compactAiCover(recipeId, data);
}

// 管理员：查看无图菜谱列表 / 生成数量。
export async function adminAiCovers() {
  return call('/api/admin/ai/covers', { timeout: 15000 });
}

// 管理员：为某道无图菜谱生成配图；force 为重新生成。
export async function adminGenerateCover(recipeId, force = false) {
  const data = await call('/api/admin/ai/covers', {
    method: 'POST',
    timeout: 110000,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ recipeId, force }),
  });
  return compactAiCover(recipeId, data);
}
