// 菜谱库后端：Cloudflare Worker + D1。
//
// 存放策略：
//   * 账号、积分、会话都在 D1：users / sessions / points_log
//   * 菜谱文字在 recipes，照片按 200KB 切片存 photos（D1 单行 1MB 上限）
//   * 密码只存 PBKDF2-SHA256 哈希 + 每人独立的盐；「记住登录」发的是 token，
//     库里只存 token 的哈希，明文密码和明文 token 都不落库
//
// 访问规则：除 /api/health 和照片之外，全部要登录（家里人自己用，不是公开站）。
// 编辑和删除只有作者本人能做；没有作者的旧菜谱，谁改谁认领。

import SITE, { SITE_VERSION } from './site.js';

const CHUNK = 200 * 1000;
const MAX_BODY = 4 * 1000 * 1000;
const MAX_TITLE = 120;
const ITERATIONS = 60000;
const SESSION_DAYS = 90;
const LEVELS = [
  { floor: 0, name: '新手' },
  { floor: 50, name: '家常' },
  { floor: 200, name: '掌勺' },
  { floor: 600, name: '大厨' },
  { floor: 1500, name: '宗师' },
];
const POINTS = { register: 20, recipe: 10, rich: 5, daily: 1 };

// 允许跨域的前端来源：只认自家页面。不在名单里的 Origin 拿不到 CORS 头，
// 浏览器就不会把响应交给那个站点；curl 这类没有 Origin 的请求照常可用。
// 注意：这里不加 access-control-allow-credentials，凭证走的是 Authorization 头。
const ALLOWED_ORIGINS = new Set([
  'https://dream-886.github.io',
  // 页面现在也从这里出：国内 github.io 经常打不开，换成自己域名。
  'https://app.aiyz.cloud',
  // 本地调试时预览页跑在这两个地址上
  'http://localhost:8210',
  'http://127.0.0.1:8210',
  // Capacitor 原生 App 内的 WebView 来源（iOS: capacitor://localhost，Android/iOS: https://localhost）
  'capacitor://localhost',
  'https://localhost',
  'http://localhost',
]);

// 安全响应头：都是纯加法、不影响功能的那几项。
// HSTS 和 CSP 故意没放进来——HSTS 记错策略短期退不回来，CSP 得先按实际加载的资源写，
// 这两项要单独一轮确认后再开。
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });

// ── 限流与审计 ────────────────────────────────────────
// 限流用 D1 记格子：key = 桶:时间片，过期行顺手清掉，表不会越攒越大。
async function throttle(env, bucket, limit, windowMs) {
  // 0 表示关掉这个限制（管理员在设置里改）。
  if (!limit || limit <= 0) return { ok: true, hits: 0 };
  const now = Date.now();
  const slot = Math.floor(now / windowMs);
  const key = `${bucket}:${slot}`;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM rate_limits WHERE bucket = ?1 AND expires_at < ?2').bind(bucket, now),
    env.DB.prepare(
      `INSERT INTO rate_limits (key, bucket, hits, expires_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT(key) DO UPDATE SET hits = hits + 1`,
    ).bind(key, bucket, (slot + 1) * windowMs),
  ]);
  const row = await env.DB.prepare('SELECT hits FROM rate_limits WHERE key = ?1').bind(key).first();
  return { ok: ((row && row.hits) || 0) <= limit, hits: (row && row.hits) || 0 };
}

// ── 频率限制配置 ──────────────────────────────────────
// 存 settings 表的 limit_* 键；0 表示不限。窗口是固定的，不开放给管理员改，
// 免得配出「每小时 1 次登录」这种自己把自己锁住的值。
const LIMIT_DEFAULTS = { register: 10, login: 30, recover: 8, ai: 30, photo: 120 };
const LIMIT_CAPS = { register: 1000, login: 1000, recover: 1000, ai: 500, photo: 5000 };
const LIMIT_WINDOWS = { register: 3600000, login: 600000, recover: 3600000, ai: 86400000, photo: 3600000 };

// 每个请求都查一次表太浪费，缓存一分钟；管理员保存后会主动清掉本进程的缓存。
let limitCache = { at: 0, values: null };

async function limitsOf(env) {
  const now = Date.now();
  if (limitCache.values && now - limitCache.at < 60000) return limitCache.values;
  const out = { ...LIMIT_DEFAULTS };
  try {
    const rows = await env.DB.prepare("SELECT key, value FROM settings WHERE key LIKE 'limit_%'").all();
    for (const row of rows.results || []) {
      const key = String(row.key || '').replace('limit_', '');
      if (!(key in out)) continue;
      const num = Number(row.value);
      if (Number.isFinite(num) && num >= 0) out[key] = Math.min(Math.floor(num), LIMIT_CAPS[key]);
    }
  } catch (error) {
    console.warn('[limits]', error && error.message);
  }
  limitCache = { at: now, values: out };
  return out;
}

const clientIp = (request) =>
  request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';

const tooMany = (seconds = 60) =>
  new Response(JSON.stringify({ error: '操作太频繁了，歇一会儿再试', code: 'rate' }), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(seconds),
    },
  });

// 管理动作只写不改：没有修改/删除接口，出事能倒回去看是谁做的。
// 审计失败不影响动作本身，只记一条警告。
async function audit(env, request, user, action, target = '', detail = '') {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_log (id, actor_id, actor_name, action, target, detail, ip, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
    )
      .bind(
        crypto.randomUUID(),
        (user && user.id) || '',
        (user && user.username) || '',
        action,
        str(target, 80),
        str(detail, 200),
        clientIp(request),
        Date.now(),
      )
      .run();
  } catch (error) {
    console.warn('[audit]', error && error.message);
  }
}

const recoverCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));

const parse = (text, fallback) => {
  if (Array.isArray(text) || (text && typeof text === 'object')) return text;
  try {
    const value = JSON.parse(text || '');
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
};

const str = (value, max = 4000) => (typeof value === 'string' ? value.slice(0, max) : '');

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function sha256(text) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

async function hashPassword(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return hex(bits);
}

const levelOf = (points) => {
  let index = 0;
  for (let i = 0; i < LEVELS.length; i += 1) if (points >= LEVELS[i].floor) index = i;
  const next = LEVELS[index + 1];
  return {
    level: index + 1,
    levelName: LEVELS[index].name,
    levelFloor: LEVELS[index].floor,
    nextAt: next ? next.floor : null,
    nextName: next ? next.name : null,
  };
};

const INK = ['#0a6bd6', '#bf5522', '#1b7f4b', '#7a4fbf', '#b3352f', '#0f7f8f'];

const publicUser = (row, phone = '') => ({
  id: row.id,
  phone,
  username: row.username,
  nick: row.nick,
  points: row.points,
  createdAt: row.created_at,
  avatar: row.avatar || '',
  admin: row.role === 'admin',
  approved: row.approved !== 0,
  title: row.title || '',
  tone: INK[Math.abs([...String(row.username)].reduce((sum, c) => sum + c.charCodeAt(0), 0)) % INK.length],
  ...levelOf(row.points),
});

function todayKey() {
  // 按北京时间算「今天」，不然半夜加成日会错。
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

async function award(env, userId, delta, reason, refId = '') {
  if (!delta) return;
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO points_log (id, user_id, delta, reason, ref_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(
      crypto.randomUUID(),
      userId,
      delta,
      reason,
      refId,
      now,
    ),
    env.DB.prepare('UPDATE users SET points = points + ?2 WHERE id = ?1').bind(userId, delta),
  ]);
}

async function newSession(env, userId, request) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ua) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(await sha256(token), userId, now, now + SESSION_DAYS * 86400000, str(request.headers.get('user-agent'), 200))
    .run();
  return token;
}

async function currentUser(request, env) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const tokenHash = await sha256(match[1].trim());
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?1 AND s.expires_at > ?2 AND u.status = 1`,
  )
    .bind(tokenHash, Date.now())
    .first();
  return row || null;
}

const unauthorized = () => json({ error: '请先登录' }, 401);

// ── 站点设置 ──────────────────────────────────────────
// 现在只有注册模式：open（谁都行）/ code（要邀请码）/ review（要管理员批）。

// 全站三套界面：暖纸手记（现有）、磨砂收纳、暖橙玻璃。
const SKIN_IDS = ['paper', 'pocket', 'glass'];
const SKIN_NAMES = { paper: '暖纸手记', pocket: '磨砂收纳', glass: '暖橙玻璃' };
// 原生 App 独立的四套界面风格（不动网页端皮肤）。
const NATIVE_SKIN_IDS = ['paper', 'obsidian', 'scrapbook', 'xstyle'];
const NATIVE_SKIN_NAMES = { paper: '暖纸手记', obsidian: '墨夜鎏金', scrapbook: '水彩手账', xstyle: 'X 极简黑白' };

// 全站「分享给朋友」页面的 19 套设计，管理员统一切换。
const SHARE_STYLE_IDS = ['j','k','l','m','n','o','p','q','r','s'];
const SHARE_STYLE_NAMES = {
  j: '暖纸三卡', k: '雾紫玻璃', l: 'AI 终端', m: '灼记日报', n: '涂鸦贴纸', o: '三张明信片',
  p: '全屏美食', q: '色块三栏', r: '森系便签', s: '居中留白',
};

// AI 配图模型：Seedream 4.0（200 张免费额度）/ 5.0-flash / 5.5（后两个按量计费，无免费额度）。
const SEEDREAM_MODELS = {
  '4.0': {
    id: '4.0',
    label: 'Seedream 4.0',
    model: 'doubao-seedream-4-0-20260415',
    freeTotal: 200,
    price: '0.20 元/张（有 200 张免费额度）',
  },
  '5.0-flash': {
    id: '5.0-flash',
    label: 'Seedream 5.0-flash',
    model: 'doubao-seedream-5-0-flash-260915',
    freeTotal: 0,
    price: '0.12 元/张（无免费额度）',
  },
  '5.5': {
    id: '5.5',
    label: 'Seedream 5.5',
    model: 'doubao-seedream-5-5-261028',
    freeTotal: 0,
    price: '输出 0.13 元/张起 + 输入 0.05 元/张（无免费额度）',
  },
};
const DEFAULT_IMAGE_MODEL = '4.0';

async function readSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows.results || []) map[row.key] = row.value;
  return {
    regMode: ['open', 'code', 'review'].includes(map.reg_mode) ? map.reg_mode : 'open',
    regCode: map.reg_code || '',
    // 全站界面风格：由管理员在后台切换，所有用户共用同一套；默认保留现在的暖纸手记。
    skin: SKIN_IDS.includes(map.ui_skin) ? map.ui_skin : 'paper',
    nativeSkin: NATIVE_SKIN_IDS.includes(map.native_skin) ? map.native_skin : 'paper',
    // 全站分享页风格：19 套设计里选一套，默认暖纸三卡。
    shareStyle: SHARE_STYLE_IDS.includes(map.share_style) ? map.share_style : 'j',
    // AI 配图：模型默认 Seedream 4.0（4.5 目前方舟无法开通），配图开关默认开启。
    imageModel: SEEDREAM_MODELS[map.ai_image_model] ? map.ai_image_model : DEFAULT_IMAGE_MODEL,
    aiCoverEnabled: map.ai_cover_enabled !== '0',
  };
}

// 公告：管理员发一条，所有人下次打开时弹一次，点「知道了」就记下，不再弹。
// 发了新的（id 变了）才会再弹。停用表示撤回，等于没发。
// 通知：一条记录，靠 user_id 区分「全员」和「只给某个人」。
//   * kind = notice：公告，user_id 为空，打开应用弹一次；
//   * kind = account：账号状态（审核通过、被停用、密码被重置），只给本人；
//   * kind = system：系统消息，暂时也走全员。
// 已读记在 notification_read 里，换设备不会重复提醒。
const newNotifId = () => `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

// 公告有两种行为：只弹一次（kind=notice）和每次打开都弹（kind=notice_repeat）。
// 用 kind 区分，不加列——线上 D1 改表结构要迁移，kind 本来就是我们自己定的枚举，
// 加一个变体不用动表。
async function currentNotice(env) {
  const row = await env.DB.prepare(
    "SELECT id, kind, title, body, created_at FROM notifications WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1 ORDER BY created_at DESC LIMIT 1",
  ).first();
  if (!row) return null;
  return { ...row, once: row.kind !== 'notice_repeat' };
}

// 给某个人发一条通知（账号类回执，不进公告弹窗）。
async function notifyUser(env, userId, kind, title, body) {
  if (!userId) return;
  await env.DB.prepare(
    'INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1)',
  )
    .bind(newNotifId(), kind, title, body, userId, 'system', Date.now())
    .run();
}

async function unreadCount(env, user) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM notifications n
     WHERE (n.user_id = '' OR n.user_id = ?1) AND n.active = 1
       AND NOT EXISTS (SELECT 1 FROM notification_read r WHERE r.user_id = ?1 AND r.notification_id = n.id)`,
  )
    .bind(user.id)
    .first();
  return (row && row.n) || 0;
}

async function adminSendNotice(request, env, user) {
  const body = (await request.json().catch(() => null)) || {};
  const title = str(body.title, 60).trim();
  const text = str(body.body, 600).trim();
  // 默认按「只弹一次」走；只有明确选了「每次打开都弹」才写另一个 kind。
  const once = body.once !== false;
  const kind = once ? 'notice' : 'notice_repeat';
  if (!text) return json({ error: '公告内容不能空着' }, 400);
  await env.DB.batch([
    env.DB.prepare("UPDATE notifications SET active = 0 WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1"),
    env.DB.prepare(
      'INSERT INTO notifications (id, kind, title, body, user_id, created_by, created_at, active) VALUES (?1, ?2, ?3, ?4, \'\', ?5, ?6, 1)',
    ).bind(newNotifId(), kind, title, text, user.id, Date.now()),
  ]);
  await audit(env, request, user, 'notice.send', '', text.slice(0, 120));
  return json({ notice: await currentNotice(env) });
}

async function adminClearNotice(request, env, me) {
  await env.DB.prepare("UPDATE notifications SET active = 0 WHERE kind IN ('notice','notice_repeat') AND user_id = '' AND active = 1").run();
  await audit(env, request, me, 'notice.clear');
  return json({ notice: null });
}

const ARK_URL = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
const ARK_MODEL = 'doubao-seed-2-1-pro-260915';
const ARK_ENDPOINT = 'ep-20261204221254-44w7h';
// 复核模型：只吃结构化标签数据、不读图，用免费额度最便宜的一档。
const LITE_MODEL = 'doubao-seed-2-1-lite-260915';
const LITE_PRICE = { input: 0.8, output: 2.7 };

const SCAN_PROMPT = [
  '你是一个中餐菜谱识别助手。用户会给你一张照片，可能是手写菜谱、印刷菜谱、笔记本一页、菜单，也可能只是做好的菜的成品照。',
  '请尽力从中提取菜谱信息，只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
  'JSON 结构固定为：',
  '{"name":"菜名","desc":"一句话简介","serving":"份量，如 2人份","time":"耗时，如 30分钟","tags":["家常","快手"],"ingredients":[{"name":"食材名","amount":"用量，如 200g"}],"steps":["步骤1","步骤2"]}',
  '规则：',
  '1. 照片里能读到的文字优先照抄，不要编造图片中没有的用量；读不到用量就留空字符串。',
  '2. 如果是成品照、纸上没写步骤，按这道菜的常规做法补全，并在 desc 末尾不加任何说明。',
  '3. 菜名必须给出；食材至少 2 条；步骤至少 2 条，每步一句话，不要带「步骤1」这类前缀。',
  '4. 不要输出 JSON 之外的内容。',
].join('\n');

function stripDataUrl(dataUrl) {
  const text = String(dataUrl || '');
  const m = text.match(/^data:([^;]+);base64,(.+)$/);
  if (m) return m[2];
  return text.replace(/\s+/g, '');
}

async function aiScan(request, env, user) {
  if (!env.ARK_API_KEY) return json({ error: 'AI 识别到期啦', code: 'expired' }, 402);
  // 识别一次要花掉几千 token，按人按天设个上限，别让额度被误刷光。
  const limits = await limitsOf(env);
  const gate = await throttle(env, `ai:${user.id}`, limits.ai, LIMIT_WINDOWS.ai);
  if (!gate.ok) return json({ error: '今天的识别次数用完了，明天再来', code: 'quota' }, 429);

  const body = (await request.json().catch(() => null)) || {};
  const image = stripDataUrl(body.image);
  if (!image || image.length < 200) return json({ error: '图片内容为空' }, 400);
  if (image.length > 6 * 1024 * 1024) return json({ error: '照片太大，请换一张' }, 413);

  const mime = body.mime && /^image\//.test(body.mime) ? body.mime : 'image/jpeg';
  const payload = {
    model: ARK_MODEL,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: `data:${mime};base64,${image}` } },
          { type: 'text', text: SCAN_PROMPT },
        ],
      },
    ],
    temperature: 0.2,
    max_tokens: 1600,
    // 这是个深度思考模型，不关掉它要先把整张图想一遍才开口，
    // 经常几十秒，前端等不了那么久就会报「连不上」。识别菜谱不需要想，
    // 直接给答案又快又准。
    thinking: { type: 'disabled' },
  };

  let resp;
  try {
    // 75 秒还没回就别等了：前端 90 秒超时，这里提前收手能给出更准的提示，
    // 而不是让前端报一句笼统的「连不上」。实测单张 30–55 秒，45 秒太紧。
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 75000) : null;
    try {
      resp = await fetch(ARK_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.ARK_API_KEY}` },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
    if (aborted) return json({ error: 'AI 想太久了，换一张试试', code: 'timeout' }, 504);
    return json({ error: '连不上识别服务', code: 'network' }, 502);
  }

  if (!resp.ok) {
    const detail = (await resp.text().catch(() => '')).slice(0, 300);
    // 只有「没钱了 / 没开通 / 密钥失效」才算是到期，前端据此显示「AI 识别到期啦」；
    // 别的错误（图片太大、服务抖动）照实说明，别让用户以为要充值。
    const expired =
      resp.status === 402 ||
      resp.status === 403 ||
      /AccountOverdue|InsufficientBalance|ModelNotOpen|InvalidApiKey|AuthenticationError|QuotaExceeded|LimitExceeded/i.test(detail);
    if (expired) return json({ error: 'AI 识别到期啦', code: 'expired', detail }, 402);
    return json({ error: '识别服务返回错误', code: 'upstream', status: resp.status, detail }, 502);
  }

  const data = await resp.json().catch(() => null);
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) return json({ error: '识别服务没有返回内容', code: 'empty' }, 502);

  const text = typeof content === 'string' ? content : (Array.isArray(content) ? content.map((c) => c.text || '').join('') : '');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return json({ error: '识别结果格式不对', code: 'parse' }, 502);

  let recipe;
  try {
    recipe = JSON.parse(match[0]);
  } catch (error) {
    return json({ error: '识别结果格式不对', code: 'parse' }, 502);
  }

  await recordAiUsage(env, user, data && data.usage);
  const used = (data && data.usage) || {};
  await audit(env, request, user, 'ai.scan', '', `输入 ${used.prompt_tokens || 0} / 输出 ${used.completion_tokens || 0} token`);

  return json({
    ok: true,
    model: ARK_MODEL,
    usage: (data && data.usage) || null,
    recipe: {
      name: String(recipe.name || '').trim().slice(0, 60),
      desc: String(recipe.desc || '').trim().slice(0, 200),
      serving: String(recipe.serving || '').trim().slice(0, 40),
      time: String(recipe.time || '').trim().slice(0, 40),
      tags: Array.isArray(recipe.tags) ? recipe.tags.slice(0, 6).map((t) => String(t).trim()).filter(Boolean) : [],
      ingredients: Array.isArray(recipe.ingredients)
        ? recipe.ingredients.slice(0, 40).map((item) => ({
            name: String((item && item.name) || '').trim().slice(0, 40),
            amount: String((item && item.amount) || '').trim().slice(0, 40),
          })).filter((item) => item.name)
        : [],
      steps: Array.isArray(recipe.steps)
        ? recipe.steps.slice(0, 30).map((s) => String(s || '').trim()).filter(Boolean)
        : [],
    },
  });
}


// ── 抖音图文导入 ───────────────────────────────────────
// 抖音的分享页（iesdouyin.com/share/note/<id>/）会把图文帖的图集、
// 文案、作者直接吐在页面的 _ROUTER_DATA 里。Worker 拿到后把图片批量交给
// 豆包视觉模型逐组读图，再合成为一道菜谱。这里只支持图文帖，视频帖先拦截。
const IMPORT_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IMPORT_MAX_IMAGES = 15;
const IMPORT_BATCH_SIZE = 5;

const isDouyinHost = (host) => {
  const h = String(host || '').toLowerCase();
  return h === 'douyin.com' || h.endsWith('.douyin.com') || h === 'iesdouyin.com' || h.endsWith('.iesdouyin.com');
};
const isDouyinImageHost = (host) => {
  const h = String(host || '').toLowerCase();
  return ['douyinpic.com', 'douyincdn.com', 'byteimg.com', 'zjcdn.com', 'pstatp.com', 'bytedance.com'].some(
    (domain) => h === domain || h.endsWith(`.${domain}`),
  );
};

function cleanShareUrl(raw) {
  const text = String(raw || '');
  const withScheme = text.match(/https?:\/\/[^\s"'<>]+/i);
  const bare = text.match(/(?:www\.|v\.|m\.)?(?:ies)?douyin\.com\/[^\s"'<>]+/i);
  let found = withScheme ? withScheme[0] : bare ? bare[0] : '';
  if (!found) return null;
  found = found.replace(/[)，。；、,;!！?？]+$/g, '');
  if (!/^https?:\/\//i.test(found)) found = `https://${found}`;
  try {
    return new URL(found);
  } catch {
    return null;
  }
}

function douyinTargetOf(url) {
  const path = url.pathname || '';
  let m = path.match(/\/(?:share\/)?(note|video|shipin|slides)\/(\d{8,})/i);
  if (!m) m = path.match(/\/(note|video|shipin|slides)\/(\d{8,})/i);
  if (m) {
    const kind = m[1].toLowerCase();
    return { type: kind === 'note' || kind === 'slides' ? 'note' : 'video', id: m[2] };
  }
  const id = url.searchParams.get('modal_id') || url.searchParams.get('aweme_id') || url.searchParams.get('vid');
  // 只有作品 id 时不确定是图文还是视频，先按图文去试，拿不到图集再报「视频帖」。
  if (id && /^\d{8,}$/.test(id)) return { type: 'auto', id };
  return null;
}

async function fetchLimited(url, options, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// 跟着短链跳转，但只允许落在抖音自己的域名上，避免被拿来当任意 URL 代理。
async function resolveDouyinTarget(rawText) {
  const start = cleanShareUrl(rawText);
  if (!start || !isDouyinHost(start.hostname)) {
    const error = new Error('没找到抖音链接，把整段分享文案粘进来试试');
    error.code = 'link';
    throw error;
  }
  const direct = douyinTargetOf(start);
  if (direct) return { ...direct, shareUrl: start.toString() };

  let current = start;
  const headers = {
    'user-agent': IMPORT_UA,
    'accept-language': 'zh-CN,zh;q=0.9',
    accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  };
  for (let hop = 0; hop < 5; hop += 1) {
    let response;
    try {
      response = await fetchLimited(current.toString(), { headers, redirect: 'manual' }, 15000);
    } catch (error) {
      const failure = new Error('解析抖音链接失败，稍后再试');
      failure.code = 'network';
      throw failure;
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) break;
      const next = new URL(location, current);
      if (!isDouyinHost(next.hostname)) break;
      const target = douyinTargetOf(next);
      if (target) return { ...target, shareUrl: next.toString() };
      current = next;
      continue;
    }
    if (response.ok) {
      const html = await response.text().catch(() => '');
      const match =
        html.match(/(?:https?:\/\/)?(?:www\.|m\.)?(?:ies)?douyin\.com\/(?:share\/)?(note|video|shipin)\/(\d{8,})/i) ||
        html.match(/\/(note|video|shipin)\/(\d{8,})/i);
      if (match) {
        const kind = match[1].toLowerCase();
        return {
          type: kind === 'note' ? 'note' : 'video',
          id: match[2],
          shareUrl: current.toString(),
        };
      }
    }
    break;
  }
  const error = new Error('没解析出抖音作品，换一条分享链接试试');
  error.code = 'link';
  throw error;
}

function extractRouterData(html) {
  const marker = 'window._ROUTER_DATA';
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const eq = html.indexOf('=', at);
  const end = html.indexOf('</script>', eq);
  if (eq < 0 || end < 0) return null;
  let raw = html.slice(eq + 1, end).trim();
  if (raw.endsWith(';')) raw = raw.slice(0, -1);
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function findDouyinItem(data) {
  if (!data || typeof data !== 'object') return null;
  const pages = data.loaderData && typeof data.loaderData === 'object' ? Object.values(data.loaderData) : [];
  for (const page of pages) {
    const list = page && page.videoInfoRes && page.videoInfoRes.item_list;
    if (Array.isArray(list) && list.length && list[0]) return list[0];
  }
  const seen = new Set();
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 7 || seen.has(node)) return null;
    seen.add(node);
    if (!Array.isArray(node) && Array.isArray(node.images) && node.aweme_id) return node;
    const values = Array.isArray(node) ? node.slice(0, 20) : Object.values(node);
    for (const value of values) {
      const found = walk(value, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(data, 0);
}

async function loadDouyinNoteItem(id) {
  const urls = [
    `https://www.iesdouyin.com/share/note/${id}/`,
    `https://m.douyin.com/share/note/${id}`,
  ];
  const headers = {
    'user-agent': IMPORT_UA,
    'accept-language': 'zh-CN,zh;q=0.9',
    accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    referer: 'https://www.douyin.com/',
  };
  for (const url of urls) {
    try {
      const response = await fetchLimited(url, { headers, redirect: 'follow' }, 20000);
      if (!response.ok) continue;
      const html = await response.text();
      const data = extractRouterData(html);
      const item = data ? findDouyinItem(data) : null;
      if (item) return item;
    } catch {
      // 换下一个入口再试
    }
  }
  const error = new Error('这个抖音图文暂时打不开，可能被平台限制了，截图发我也能识别');
  error.code = 'blocked';
  throw error;
}

function pickDouyinImageUrls(entry) {
  const urls = Array.isArray(entry && entry.url_list) ? entry.url_list.filter(Boolean) : [];
  if (!urls.length) return [];
  // 优先 jpeg，兼容性稳；其余镜像地址留着，前一个下载失败就换下一个。
  const jpeg = urls.filter((url) => /\.jpe?g(\?|$)/i.test(url));
  const rest = urls.filter((url) => !jpeg.includes(url));
  return [...jpeg, ...rest];
}

function douyinImageSources(item) {
  // item.images 是完整图集；img_bitrate 里有时会少图，不能拿它替。
  let entries = Array.isArray(item.images) ? item.images : [];
  if (!entries.length) {
    const bitrates = Array.isArray(item.img_bitrate) ? item.img_bitrate : [];
    const preferred =
      bitrates.find((entry) => entry && entry.name === 'gear_960p') ||
      bitrates.find((entry) => entry && entry.name === 'gear_480p');
    if (preferred && Array.isArray(preferred.images)) entries = preferred.images;
  }
  return entries.map(pickDouyinImageUrls).filter((list) => list.length);
}

function douyinImageUrls(item) {
  return douyinImageSources(item).map((list) => list[0]);
}

function douyinCaption(item) {
  return String(item && item.desc ? item.desc : '')
    .replace(/https?:\/\/\S+/g, '')
    .trim()
    .slice(0, 1200);
}

function douyinTags(item, caption) {
  const tags = [];
  if (Array.isArray(item && item.text_extra)) {
    for (const extra of item.text_extra) {
      if (extra && extra.type === 1 && extra.hashtag_name) tags.push(String(extra.hashtag_name));
    }
  }
  for (const match of String(caption || '').matchAll(/#([^\s#@]+)/g)) tags.push(match[1]);
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))]
    .filter((tag) => !/抖音|上热门|dou\+|DOU/i.test(tag))
    .slice(0, 6);
}

function guessNameFromCaption(caption, tags) {
  const cleaned = String(caption || '')
    .replace(/#[^\s#]+/g, '')
    .replace(/@[^\s]+/g, '')
    .trim();
  const firstLine = cleaned.split(/\n/)[0].trim();
  if (firstLine && firstLine.length >= 2 && firstLine.length <= 30) return firstLine;
  if (tags && tags.length) return tags[0];
  return '';
}

function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

async function downloadDouyinImageOnce(url) {
  const parsed = new URL(url);
  if (!isDouyinImageHost(parsed.hostname)) throw new Error('图片地址不在白名单里');
  const response = await fetchLimited(
    parsed.toString(),
    {
      headers: {
        'user-agent': IMPORT_UA,
        referer: 'https://www.iesdouyin.com/',
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
      redirect: 'follow',
    },
    10000,
  );
  if (!response.ok) throw new Error('图片下载失败');
  const buffer = await response.arrayBuffer();
  if (!buffer || buffer.byteLength < 1000) throw new Error('图片内容为空');
  if (buffer.byteLength > 5 * 1024 * 1024) throw new Error('图片太大');
  const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim();
  return {
    mime: /^image\//i.test(contentType) ? contentType : 'image/jpeg',
    data: bufferToBase64(buffer),
  };
}

async function downloadDouyinImage(source) {
  const urls = Array.isArray(source) ? source : [source];
  if (!urls.length) throw new Error('图片没有地址');
  // 抖音图床有好几个镜像域名，个别域名从 Cloudflare 访问会超时。
  // 先用主地址 + 一个不同域名的备用地址并发抢，谁先回来用谁；
  // 两个都失败再依次试剩下的，免得一张图卡三十秒。
  const hostOf = (url) => {
    try { return new URL(url).hostname; } catch { return ''; }
  };
  const first = urls[0];
  const second = urls.find((url) => hostOf(url) !== hostOf(first)) || '';
  const raced = [first, second].filter(Boolean);
  if (raced.length > 1) {
    try {
      return await Promise.any(raced.map((url) => downloadDouyinImageOnce(url)));
    } catch {
      // 两个镜像都没成，下面继续兜底
    }
  }
  let lastError;
  for (const url of urls) {
    if (raced.length > 1 && raced.includes(url)) continue;
    try {
      return await downloadDouyinImageOnce(url);
    } catch (error) {
      lastError = error;
    }
  }
  if (raced.length === 1) {
    try {
      return await downloadDouyinImageOnce(first);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('图片下载失败');
}

function importScanPrompt(start, end, total, groupIndex, groupCount, caption) {
  return [
    '你是一个中餐菜谱整理助手。下面是从一个抖音图文帖里取出的连续图片（第 ' + start + '–' + end + ' 张，共 ' + total + ' 张；这是第 ' + (groupIndex + 1) + '/' + groupCount + ' 组），并附有原帖文案。',
    '请把这几张图片里出现的菜谱信息提取出来。图片可能只包含食材图、步骤图或成品图的一部分，只提取本组图片里真实出现的内容；本组没有的字段就返回空数组或空字符串。',
    '原帖文案：' + (caption ? '"""' + caption + '"""' : '（无）'),
    '只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
    'JSON 结构固定为：',
    '{"name":"菜名（本组看不出就留空字符串）","desc":"一句话简介","serving":"份量，如 2人份","time":"耗时，如 30分钟","tags":["家常"],"ingredients":[{"name":"食材名","amount":"用量，如 200g"}],"steps":["步骤1","步骤2"]}',
    '规则：',
    '1. 图片里能读到的文字照抄，不要编造图片和文案里没有的用量；读不到用量就留空字符串。',
    '2. 不要把图片上的水印、账号名、点赞数、团购信息、话题标签当成菜谱内容。',
    '3. 如果文案里有菜名或要点，可以用于补全 name/desc/serving/time，但不要虚构用量。',
    '4. 步骤按图片顺序整理，每步一句话，不要带「步骤1」「图一」这类前缀；重复的步骤合并。',
    '5. 只输出 JSON。',
  ].join('\n');
}

async function callArkImport(env, key, prompt, images, timeoutMs) {
  const content = images.map((image) => ({
    type: 'image_url',
    image_url: { url: `data:${image.mime};base64,${image.data}` },
  }));
  content.push({ type: 'text', text: prompt });
  const payload = {
    model: ARK_MODEL,
    messages: [{ role: 'user', content }],
    temperature: 0.2,
    max_tokens: 1600,
    thinking: { type: 'disabled' },
  };
  let response;
  try {
    response = await fetchLimited(
      ARK_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
      },
      timeoutMs,
    );
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
    const failure = new Error(aborted ? 'AI 想太久了，再试一次' : '连不上 AI 识别服务，稍后再试');
    failure.code = aborted ? 'timeout' : 'network';
    failure.status = aborted ? 504 : 502;
    throw failure;
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    const expired =
      response.status === 402 ||
      response.status === 403 ||
      /AccountOverdue|InsufficientBalance|ModelNotOpen|InvalidApiKey|AuthenticationError|QuotaExceeded|LimitExceeded/i.test(detail);
    const failure = new Error(expired ? 'AI 识别到期啦，续上之后就能继续用' : 'AI 识别服务忙不过来，过一会儿再试');
    failure.code = expired ? 'expired' : 'upstream';
    failure.status = expired ? 402 : 502;
    throw failure;
  }
  const data = await response.json().catch(() => null);
  const messageContent =
    data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!messageContent) {
    const failure = new Error('识别服务没有返回内容');
    failure.code = 'empty';
    failure.status = 502;
    throw failure;
  }
  const text =
    typeof messageContent === 'string'
      ? messageContent
      : Array.isArray(messageContent)
        ? messageContent.map((part) => part.text || '').join('')
        : '';
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) {
    const failure = new Error('AI 整理结果格式不对，再试一次');
    failure.code = 'parse';
    failure.status = 502;
    throw failure;
  }
  let recipe;
  try {
    recipe = JSON.parse(match[0]);
  } catch (error) {
    const failure = new Error('AI 整理结果格式不对，再试一次');
    failure.code = 'parse';
    failure.status = 502;
    throw failure;
  }
  return { recipe, usage: (data && data.usage) || null };
}

function normalizeImportedRecipe(recipe) {
  if (!recipe || typeof recipe !== 'object') return { name: '', desc: '', serving: '', time: '', tags: [], ingredients: [], steps: [] };
  return {
    name: String(recipe.name || '').trim().slice(0, 60),
    desc: String(recipe.desc || '').trim().slice(0, 200),
    serving: String(recipe.serving || '').trim().slice(0, 40),
    time: String(recipe.time || '').trim().slice(0, 40),
    tags: Array.isArray(recipe.tags) ? recipe.tags.slice(0, 6).map((tag) => String(tag).trim()).filter(Boolean) : [],
    ingredients: Array.isArray(recipe.ingredients)
      ? recipe.ingredients
          .slice(0, 40)
          .map((item) => ({
            name: String((item && item.name) || '').trim().slice(0, 40),
            amount: String((item && item.amount) || '').trim().slice(0, 40),
          }))
          .filter((item) => item.name)
      : [],
    steps: Array.isArray(recipe.steps)
      ? recipe.steps.slice(0, 30).map((step) => String(step || '').trim()).filter(Boolean)
      : [],
  };
}

function mergeImportedRecipes(parts, caption, tags) {
  const merged = { name: '', desc: '', serving: '', time: '', tags: [], ingredients: [], steps: [] };
  for (const part of parts) {
    if (!merged.name && part.name) merged.name = part.name;
    if (!merged.desc && part.desc) merged.desc = part.desc;
    if (!merged.serving && part.serving) merged.serving = part.serving;
    if (!merged.time && part.time) merged.time = part.time;
    for (const tag of part.tags || []) {
      if (tag && !merged.tags.includes(tag)) merged.tags.push(tag);
    }
    for (const ingredient of part.ingredients || []) {
      const name = String(ingredient.name || '').trim();
      if (!name) continue;
      const key = name.replace(/\s+/g, '');
      const existing = merged.ingredients.find((item) => item.name.replace(/\s+/g, '') === key);
      if (existing) {
        if (!existing.amount && ingredient.amount) existing.amount = ingredient.amount;
      } else {
        merged.ingredients.push({ name: name.slice(0, 40), amount: String(ingredient.amount || '').trim().slice(0, 40) });
      }
    }
    for (const step of part.steps || []) {
      const cleaned = String(step || '')
        .replace(/^(步骤|Step)\s*\d+[：:.、\s-]*/i, '')
        .replace(/^[0-9一二三四五六七八九十]+[、.．)\s]+/, '')
        .trim();
      if (!cleaned) continue;
      if (cleaned.length > 240) continue;
      if (!merged.steps.includes(cleaned)) merged.steps.push(cleaned);
    }
  }
  if (!merged.name) merged.name = guessNameFromCaption(caption, tags);
  for (const tag of tags || []) {
    if (tag && !merged.tags.includes(tag)) merged.tags.push(tag);
  }
  merged.tags = merged.tags.slice(0, 6);
  merged.ingredients = merged.ingredients.slice(0, 40);
  merged.steps = merged.steps.slice(0, 30);
  return merged;
}

async function aiImportDouyin(request, env, user) {
  const key = env.ARK_API_KEY;
  if (!key) return json({ error: 'AI 识别到期啦', code: 'expired' }, 402);
  const limits = await limitsOf(env);
  const gate = await throttle(env, `ai:${user.id}`, limits.ai, LIMIT_WINDOWS.ai);
  if (!gate.ok) return json({ error: '今天的识别次数用完了，明天再来', code: 'quota' }, 429);

  const body = (await request.json().catch(() => null)) || {};
  const rawText = str(body.text, 2000).trim();
  if (!rawText) return json({ error: '把抖音分享链接或整段文案贴进来' }, 400);

  let target;
  try {
    target = await resolveDouyinTarget(rawText);
  } catch (error) {
    return json({ error: (error && error.message) || '解析抖音链接失败', code: (error && error.code) || 'link' }, 400);
  }
  if (target.type !== 'note') {
    return json(
      { error: '这是视频帖，目前先支持抖音图文帖；视频可以先截图或拍照识别', code: 'video' },
      400,
    );
  }

  let item;
  try {
    item = await loadDouyinNoteItem(target.id);
  } catch (error) {
    return json({ error: (error && error.message) || '这个抖音图文暂时打不开', code: (error && error.code) || 'blocked' }, 400);
  }

  const allSources = douyinImageSources(item);
  const allImageUrls = allSources.map((list) => list[0] || '');
  if (!allImageUrls.length) {
    return json({ error: '这篇内容看起来是视频，先支持抖音图文帖；可以截图或拍照识别', code: 'video' }, 400);
  }
  const imageUrls = allImageUrls.slice(0, IMPORT_MAX_IMAGES);
  const imageSources = allSources.slice(0, IMPORT_MAX_IMAGES);
  const warnings = [];
  if (allImageUrls.length > IMPORT_MAX_IMAGES) {
    warnings.push(`这篇图文共 ${allImageUrls.length} 张，先整理了前 ${IMPORT_MAX_IMAGES} 张`);
  }

  const downloads = await Promise.allSettled(imageSources.map((source) => downloadDouyinImage(source)));
  const images = [];
  downloads.forEach((result) => {
    if (result.status === 'fulfilled' && result.value) images.push(result.value);
  });
  if (!images.length) {
    return json({ error: '图文里的图片没下载下来，稍后再试，或者截图发我识别', code: 'images' }, 502);
  }
  if (images.length < imageUrls.length) {
    warnings.push(`有 ${imageUrls.length - images.length} 张图没下载下来，检查一下食材和步骤是否完整`);
  }

  const caption = douyinCaption(item);
  const tags = douyinTags(item, caption);
  const author = String((item.author && item.author.nickname) || '').trim().slice(0, 40);
  const groups = [];
  for (let index = 0; index < images.length; index += IMPORT_BATCH_SIZE) {
    groups.push({ start: index, images: images.slice(index, index + IMPORT_BATCH_SIZE) });
  }

  const settled = await Promise.allSettled(
    groups.map((group, groupIndex) => {
      const start = group.start + 1;
      const end = group.start + group.images.length;
      const prompt = importScanPrompt(start, end, images.length, groupIndex, groups.length, caption);
      return callArkImport(env, key, prompt, group.images, 90000).then((result) => ({
        ...result,
        index: groupIndex,
      }));
    }),
  );

  const parts = [];
  const totalUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  const failures = [];
  settled.forEach((result) => {
    if (result.status === 'fulfilled' && result.value) {
      parts.push(normalizeImportedRecipe(result.value.recipe));
      const usage = result.value.usage || {};
      totalUsage.prompt_tokens += Number(usage.prompt_tokens || 0);
      totalUsage.completion_tokens += Number(usage.completion_tokens || 0);
      totalUsage.total_tokens +=
        Number(usage.total_tokens || Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0));
    } else if (result.status === 'rejected') {
      failures.push(result.reason || new Error('识别失败'));
    }
  });

  if (!parts.length) {
    const failure = failures[0] || new Error('识别失败');
    const code = failure.code || 'upstream';
    const status = failure.status || (code === 'timeout' ? 504 : code === 'expired' ? 402 : 502);
    return json({ error: failure.message || '识别失败', code }, status);
  }
  if (failures.length) {
    warnings.push(`有 ${failures.length} 组图片没读出来，检查一下步骤是否完整`);
  }

  const merged = mergeImportedRecipes(parts, caption, tags);
  if (!merged.name && !merged.ingredients.length && !merged.steps.length) {
    return json({ error: '这篇图文里没认出菜谱内容，换一篇试试', code: 'empty' }, 422);
  }

  await recordAiUsage(env, user, totalUsage);
  await audit(
    env,
    request,
    user,
    'ai.import',
    '',
    `抖音图文 ${images.length} 张 / ${groups.length} 组 / 输入 ${totalUsage.prompt_tokens} 输出 ${totalUsage.completion_tokens} token`,
  );

  return json({
    ok: true,
    model: ARK_MODEL,
    usage: totalUsage,
    recipe: merged,
    warnings,
    source: {
      platform: 'douyin',
      author,
      noteId: target.id,
      url: `https://www.douyin.com/note/${target.id}`,
      imageCount: allImageUrls.length,
      caption,
    },
  });
}


// ── 配料表反推料汁 ─────────────────────────────────────
// 第一步：豆包 Pro 读两张照片（配料表 + 营养成分表），只做结构化提取；
// 第二步：豆包 Lite 拿提取结果做配方反推和复核，不读图，省额度。
// 最后把结果整理成普通菜谱结构，交给前端编辑器核对保存。
const LABEL_EXTRACT_PROMPT = [
  '你是食品标签识别助手。最多 3 张照片，是调味料/料汁瓶身标签，分别可能拍到配料表、营养成分表、产品名称和净含量/生产信息；请综合所有照片提取完整信息。',
  '请准确提取标签上的公开信息，只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
  'JSON 结构固定为：',
  '{"product":{"name":"产品名称","netContent":"净含量","manufacturer":"生产商，可不填"},"ingredients":["按标签从上到下/从多到少顺序列出每个配料，复合配料保留括号内容"],"additives":["从配料表里单独挑出的食品添加剂，如谷氨酸钠、5\'-呈味核苷酸二钠、黄原胶、苯甲酸钠、山梨酸钾、焦糖色、食用香精等"],"allergens":["过敏原提示"],"nutrition":{"basis":"每100g / 每100ml / 每份（带克数）","energyKj":null,"proteinG":null,"fatG":null,"carbsG":null,"sodiumMg":null,"sugarG":null},"claims":["零添加等宣传语"],"rawText":"配料表和营养成分表的原始文字，尽量逐字照抄"}',
  '规则：',
  '1. 照实抄标签，不要推测标签上没有的配料或数值；看不清的字段留空字符串或 null。',
  '2. ingredients 必须保持标签上的排列顺序；additives 可以是 ingredients 里挑出来的子集，不要重复创造标签上没有的添加剂。',
  '3. 营养成分表务必看清基准，按标签原样记下并在 basis 里写明是每100g、每100ml还是每份多少克/毫升；数值不要自己换算。',
  '4. 只输出 JSON。',
].join('\n');

const FORMULA_VERSIONS = {
  home: {
    id: 'home',
    label: '家庭厨房版',
    brief: '家庭和厨房二合一的现制配方：小份能做、后厨也能按比例放大；除食品添加剂外，所有配料和做法都要尽量推理完整，不添加食品添加剂',
  },
  factory: {
    id: 'factory',
    label: '工厂版',
    brief: '1:1 复刻的工厂配方：按标签上这瓶料汁原本的净含量/份量反推，所有配料和所有食品添加剂都要推理出来，给出该份量的用量与百分比、生产工艺和合规提示',
    altField: '工厂工艺与合规提示（加入顺序、溶解、后段添加、按 GB 2760 及当地法规允许范围使用等）',
  },
};

function formulaReviewPrompt(label, version = 'home') {
  const mode = FORMULA_VERSIONS[version] || FORMULA_VERSIONS.home;
  const rules = mode.id === 'factory'
    ? [
        '1. 目标是对这瓶产品做 1:1 复刻，按这瓶料汁原本的份量反推：以标签数据里的 product.netContent（净含量）作为成品份量（例如 200ml、150g），所有配料用量都按这个份量来，不要擅自改成 10kg 等大批次；如果净含量缺失，才按常见单瓶份量 200–500g（或 ml）估算，并在 caveats 里写明这是估算。把标签上的所有配料（复合配料展开到具体成分）和所有食品添加剂都推理出来，按标签原顺序排列；所有配料给克/毫升用量和百分比（%），百分比合计约 100%。',
        '2. 尽量让配方符合标签营养：钠 mg × 2.54 ÷ 1000 = 盐的克数；同时参考糖/碳水、脂肪和能量，不要做出钠或糖明显离谱的复刻配方。',
        '3. 保留标签上能合理推断的食品添加剂，并补全实现该风味和货架期通常需要的添加剂功能类别（如增味剂、增稠剂、乳化剂、防腐剂、酸度调节剂、着色剂、食用香精等）。在 additivePlan 的 homeAlternative 字段里写工厂工艺与合规提示（加入顺序、先溶解后加入、后段添加、杀菌/灌装配合、按 GB 2760 及当地法规允许范围使用，具体限量以国标和工艺试验为准）。绝对不要给出违法或超限量用法。',
        '4. 步骤要写清工厂生产工艺（按这瓶净含量的配方执行）：原料预处理、称量、混合/胶体磨/均质、加热或杀菌（温度与时间）、灌装、冷却、检验；写出关键控制点（如 pH、糖度/盐度、固形物、杀菌条件）和保质期估算。',
        '5. caveats 必须明确提醒：这是按公开标签 1:1 复刻推理的参考配方，不是原厂配方；食品添加剂使用与标签标识须符合 GB 2760、GB 7718 及当地食品生产许可法规；正式生产前要做小试、稳定性和微生物验证。',
        '6. 标签没写但量产通常需要的加工配料/添加剂可以合理推断，并标注为推断项；不要虚构与产品明显无关的配料。标签缺配料表或营养信息太少时 confidence 标 low 并在 caveats 里说明，无法确认的工艺参数标成估算/需要小试确认。',
      ]
    : [
        '1. 目标是把这瓶产品的风味和配料做出现制复刻：除食品添加剂外，所有配料都要尽量推理完整，并在 serving 里写明可按比例放大到后厨批量。',
        '2. 配料表顺序按加入量从多到少，前几位可作大致依据；但低于2%的配料不一定按顺序，不要机械照搬比例，要结合调味常识补全所有非添加剂配料（主料、辅料、香辛料、酸/甜/鲜/咸来源等）。',
        '3. 尽量让配方符合标签营养：钠 mg × 2.54 ÷ 1000 = 盐的克数；同时参考糖/碳水、脂肪和能量，不要做出钠或糖明显离谱的配方。',
        '4. 这是一个版本同时适合家庭厨房和餐厅后厨现制：默认按家庭小份给配方（成品约 300–500g），用量优先给克数，可用勺/杯辅助；后厨可按比例放大。',
        '5. 不要列任何食品添加剂，不要出现防腐剂、增稠剂、乳化剂等添加剂名称或用量，additivePlan 必须返回空数组 []。增稠、提鲜、保鲜用厨房常规食材和做法解决（如淀粉、高汤、常见调味料、冷藏或冷冻尽快食用）。',
        '6. 步骤按现制做法写清楚（可含后厨批量操作要点：投料顺序、火候与时间、冷却分装、冷藏 3–5 天或按份冷冻）；标签缺配料表或营养信息太少时 confidence 标 low 并在 caveats 里说明，不要虚构与产品明显无关的配料，但可用常见厨房食材补全并说明是近似复刻、不是原厂配方。',
      ];
  const schema = mode.id === 'factory'
    ? `{"name":"料汁/菜谱名称（如：蒜蓉辣酱（AI反推复刻））","desc":"一句话简介","serving":"成品约（按标签净含量，如 200ml / 150g）","time":"约 XX 分钟（含杀菌灌装）","tags":["复刻料汁","凉拌"],"ingredients":[{"name":"配料名","amount":"如 30g / 15%"}],"steps":["步骤1","步骤2"],"additivePlan":[{"name":"食品添加剂名","role":"功能类别与作用","homeAlternative":"${mode.altField}"}],"nutritionCheck":{"labelBasis":"每100g","labelSodiumMg":3200,"saltEquivalentG":8.1,"note":"按配方估算的钠/糖与标签的对照说明"},"confidence":"high|medium|low","caveats":["需要用户注意的点"]}`
    : `{"name":"料汁/菜谱名称（如：蒜蓉辣酱（AI反推复刻））","desc":"一句话简介","serving":"成品约 300–500g（可等比放大）","time":"制作耗时","tags":["复刻料汁","凉拌"],"ingredients":[{"name":"配料名","amount":"如 25g 或 2勺"}],"steps":["步骤1","步骤2"],"additivePlan":[],"nutritionCheck":{"labelBasis":"每100g","labelSodiumMg":3200,"saltEquivalentG":8.1,"note":"按配方估算的钠/糖与标签的对照说明"},"confidence":"high|medium|low","caveats":["需要用户注意的点"]}`;
  return [
    '你是中餐与调味品配方研发顾问。用户拍了一款市售调味料/料汁的瓶身标签，下面是从标签识别出的配料表和营养成分表（有些数据可能缺失）。',
    `本次要出的版本：${mode.label} —— ${mode.brief}。请按这个版本的要求反推配方，并认真核对营养约束。`,
    '菜名 name 末尾括号里的字统一写「（AI反推复刻）」，不要在菜名里写“家庭厨房版”或“工厂版”。',
    '原始标签数据：',
    JSON.stringify(label),
    '只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块。',
    'JSON 结构固定为：',
    schema,
    '规则：',
    ...rules,
    '7. 只输出 JSON。',
  ].join('\n');
}

function parseModelJson(content) {
  const text = typeof content === 'string' ? content : (Array.isArray(content) ? content.map((part) => part.text || '').join('') : '');
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

async function callArkChat(env, key, model, prompt, images, options = {}) {
  const content = [];
  for (const image of images || []) content.push({ type: 'image_url', image_url: { url: image } });
  content.push({ type: 'text', text: prompt });
  const payload = {
    model,
    messages: [{ role: 'user', content }],
    temperature: options.temperature == null ? 0.1 : options.temperature,
    max_tokens: options.maxTokens || 2200,
    thinking: { type: 'disabled' },
  };
  let response;
  try {
    response = await fetchLimited(
      ARK_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify(payload),
      },
      options.timeoutMs || 70000,
    );
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
    const failure = new Error(aborted ? 'AI 想太久了，再试一次' : '连不上 AI 识别服务，稍后再试');
    failure.code = aborted ? 'timeout' : 'network';
    failure.status = aborted ? 504 : 502;
    throw failure;
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    const expired =
      response.status === 402 ||
      response.status === 403 ||
      /AccountOverdue|InsufficientBalance|ModelNotOpen|InvalidApiKey|AuthenticationError|QuotaExceeded|LimitExceeded/i.test(detail);
    const failure = new Error(expired ? 'AI 识别到期啦，续上之后就能继续用' : 'AI 识别服务忙不过来，过一会儿再试');
    failure.code = expired ? 'expired' : 'upstream';
    failure.status = expired ? 402 : 502;
    throw failure;
  }
  const data = await response.json().catch(() => null);
  const messageContent = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!messageContent) {
    const failure = new Error('识别服务没有返回内容');
    failure.code = 'empty';
    failure.status = 502;
    throw failure;
  }
  const parsed = parseModelJson(messageContent);
  if (!parsed) {
    const failure = new Error('AI 整理结果格式不对，再试一次');
    failure.code = 'parse';
    failure.status = 502;
    throw failure;
  }
  return { data: parsed, usage: (data && data.usage) || null };
}

const textOrEmpty = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const numberOrNull = (value) => {
  const num = typeof value === 'number' ? value : Number(String(value == null ? '' : value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(num) ? num : null;
};

function normalizeLabel(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const product = source.product && typeof source.product === 'object' ? source.product : {};
  const nutrition = source.nutrition && typeof source.nutrition === 'object' ? source.nutrition : {};
  const list = (value, max = 60) =>
    Array.isArray(value) ? value.map((item) => textOrEmpty(String(item == null ? '' : item), 120)).filter(Boolean).slice(0, max) : [];
  return {
    product: {
      name: textOrEmpty(product.name, 60),
      netContent: textOrEmpty(product.netContent, 40),
      manufacturer: textOrEmpty(product.manufacturer, 80),
    },
    ingredients: list(source.ingredients, 60),
    additives: list(source.additives, 40),
    allergens: list(source.allergens, 20),
    nutrition: {
      basis: textOrEmpty(nutrition.basis, 40),
      energyKj: numberOrNull(nutrition.energyKj),
      proteinG: numberOrNull(nutrition.proteinG),
      fatG: numberOrNull(nutrition.fatG),
      carbsG: numberOrNull(nutrition.carbsG),
      sodiumMg: numberOrNull(nutrition.sodiumMg),
      sugarG: numberOrNull(nutrition.sugarG),
    },
    claims: list(source.claims, 10),
    rawText: textOrEmpty(source.rawText, 3000),
  };
}

function normalizeFormula(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const ingredients = Array.isArray(source.ingredients)
    ? source.ingredients
        .slice(0, 40)
        .map((item) => ({
          name: textOrEmpty(item && item.name, 40),
          amount: textOrEmpty(item && item.amount, 40),
        }))
        .filter((item) => item.name)
    : [];
  const steps = Array.isArray(source.steps)
    ? source.steps.map((step) => textOrEmpty(String(step == null ? '' : step), 300)).filter(Boolean).slice(0, 30)
    : [];
  const additivePlan = Array.isArray(source.additivePlan)
    ? source.additivePlan
        .slice(0, 20)
        .map((item) => ({
          name: textOrEmpty(item && item.name, 60),
          role: textOrEmpty(item && item.role, 80),
          homeAlternative: textOrEmpty(item && item.homeAlternative, 140),
        }))
        .filter((item) => item.name)
    : [];
  const check = source.nutritionCheck && typeof source.nutritionCheck === 'object' ? source.nutritionCheck : null;
  const caveats = Array.isArray(source.caveats)
    ? source.caveats.map((item) => textOrEmpty(String(item == null ? '' : item), 160)).filter(Boolean).slice(0, 10)
    : [];
  const tags = Array.isArray(source.tags)
    ? source.tags.map((tag) => textOrEmpty(String(tag == null ? '' : tag), 20)).filter(Boolean).slice(0, 6)
    : [];
  return {
    name: textOrEmpty(source.name, 60),
    desc: textOrEmpty(source.desc, 200),
    serving: textOrEmpty(source.serving, 40),
    time: textOrEmpty(source.time, 40),
    tags,
    ingredients,
    steps,
    additivePlan,
    nutritionCheck: check
      ? {
          labelBasis: textOrEmpty(check.labelBasis, 40),
          labelSodiumMg: numberOrNull(check.labelSodiumMg),
          saltEquivalentG: numberOrNull(check.saltEquivalentG),
          note: textOrEmpty(check.note, 400),
        }
      : null,
    confidence: ['high', 'medium', 'low'].includes(source.confidence) ? source.confidence : 'medium',
    caveats,
  };
}

async function aiFormula(request, env, user) {
  const key = env.ARK_API_KEY;
  if (!key) return json({ error: 'AI 识别到期啦', code: 'expired' }, 402);
  const limits = await limitsOf(env);
  const gate = await throttle(env, `ai:${user.id}`, limits.ai, LIMIT_WINDOWS.ai);
  if (!gate.ok) return json({ error: '今天的识别次数用完了，明天再来', code: 'quota' }, 429);

  const body = (await request.json().catch(() => null)) || {};
  // 配方版本：home 家庭厨房版（家庭+厨房二合一、不含添加剂）/ factory 工厂版（1:1 复刻含添加剂）。
  const version = FORMULA_VERSIONS[body.version] ? body.version : 'home';
  const versionInfo = FORMULA_VERSIONS[version];
  const rawImages = Array.isArray(body.images) ? body.images : [];
  if (!rawImages.length) return json({ error: '先拍一张配料表照片' }, 400);
  if (rawImages.length > 3) return json({ error: '最多 3 张照片：配料表、营养成分表、净含量' }, 400);
  const images = [];
  for (const item of rawImages) {
    const data = stripDataUrl(typeof item === 'string' ? item : item && item.image);
    if (!data || data.length < 200) return json({ error: '照片内容为空' }, 400);
    if (data.length > 6 * 1024 * 1024) return json({ error: '照片太大，请换一张' }, 413);
    const mime = item && item.mime && /^image\//.test(item.mime) ? item.mime : 'image/jpeg';
    images.push(`data:${mime};base64,${data}`);
  }

  let labelRaw;
  let proUsage = null;
  try {
    const pro = await callArkChat(env, key, ARK_MODEL, LABEL_EXTRACT_PROMPT, images, {
      timeoutMs: 70000,
      maxTokens: 2200,
      temperature: 0.1,
    });
    labelRaw = pro.data;
    proUsage = pro.usage;
  } catch (error) {
    const code = (error && error.code) || 'upstream';
    const status = (error && error.status) || (code === 'timeout' ? 504 : code === 'expired' ? 402 : 502);
    return json({ error: (error && error.message) || '标签识别失败', code }, status);
  }
  await recordAiUsage(env, user, proUsage, ARK_MODEL);
  const label = normalizeLabel(labelRaw);
  if (!label.ingredients.length && !label.rawText && !label.nutrition.basis && !label.product.name) {
    return json({ error: '这张照片里没认出配料表或营养成分表，换一张清楚点的试试', code: 'empty' }, 422);
  }

  let formulaRaw;
  let liteUsage = null;
  try {
    const lite = await callArkChat(env, key, LITE_MODEL, formulaReviewPrompt(label, version), [], {
      timeoutMs: 60000,
      maxTokens: 2800,
      temperature: 0.2,
    });
    formulaRaw = lite.data;
    liteUsage = lite.usage;
  } catch (error) {
    const code = (error && error.code) || 'upstream';
    const status = (error && error.status) || (code === 'timeout' ? 504 : code === 'expired' ? 402 : 502);
    return json({ error: (error && error.message) || '复核模型没给出结果，稍后再试', code }, status);
  }
  await recordAiUsage(env, user, liteUsage, LITE_MODEL);

  const formula = normalizeFormula(formulaRaw);
  // 菜名统一以「（AI反推复刻）」结尾：模型可能还是按旧写法带了「家庭厨房复刻版 / 工厂复刻版 / 复刻版」，
  // 这里统一剥掉旧的复刻后缀再补上标准后缀，括号里只留 AI反推复刻。
  const stripSuffix = (name) => String(name || '').replace(/（[^（）]*(?:复刻|AI反推)[^（）]*）\s*$/, '').trim();
  const baseName = stripSuffix(formula.name) || stripSuffix(label.product.name) || (label.product.name ? String(label.product.name).trim() : '料汁');
  formula.name = `${baseName || '料汁'}（AI反推复刻）`;
  if (label.nutrition.sodiumMg != null) {
    const salt = Math.round((label.nutrition.sodiumMg * 2.54 / 1000) * 10) / 10;
    if (!formula.nutritionCheck) {
      formula.nutritionCheck = { labelBasis: label.nutrition.basis, labelSodiumMg: label.nutrition.sodiumMg, saltEquivalentG: salt, note: '' };
    } else {
      // 标签上的钠是权威值，复核模型转述容易抄错，统一用识别出的原始数值。
      formula.nutritionCheck.labelSodiumMg = label.nutrition.sodiumMg;
      formula.nutritionCheck.saltEquivalentG = salt;
      if (!formula.nutritionCheck.labelBasis) formula.nutritionCheck.labelBasis = label.nutrition.basis;
    }
  }
  if (!formula.name && !formula.ingredients.length && !formula.steps.length) {
    return json({ error: '没整理出可用配方，换一张清楚点的标签照片试试', code: 'empty' }, 422);
  }

  const sumUsage = (a, b) => ({
    prompt_tokens: Number((a && a.prompt_tokens) || 0) + Number((b && b.prompt_tokens) || 0),
    completion_tokens: Number((a && a.completion_tokens) || 0) + Number((b && b.completion_tokens) || 0),
    total_tokens: Number((a && a.total_tokens) || 0) + Number((b && b.total_tokens) || 0),
  });
  const totalUsage = sumUsage(proUsage, liteUsage);
  await audit(
    env,
    request,
    user,
    'ai.formula',
    '',
    `${versionInfo.label} · Pro ${Number((proUsage && proUsage.total_tokens) || 0)} + Lite ${Number((liteUsage && liteUsage.total_tokens) || 0)} token`,
  );

  return json({
    ok: true,
    version,
    versionLabel: versionInfo.label,
    model: { pro: ARK_MODEL, lite: LITE_MODEL },
    usage: { pro: proUsage, lite: liteUsage, total: totalUsage },
    label,
    recipe: {
      name: formula.name,
      desc: formula.desc,
      serving: formula.serving,
      time: formula.time,
      tags: formula.tags,
      ingredients: formula.ingredients,
      steps: formula.steps,
    },
    formula: {
      additivePlan: formula.additivePlan,
      nutritionCheck: formula.nutritionCheck,
      confidence: formula.confidence,
      caveats: formula.caveats,
    },
    warnings: formula.caveats,
  });
}


// ── AI 配图（Seedream） ─────────────────────────────────
// 无图菜谱用 Seedream 生成一张与菜谱配套的封面图；生成后存进现有照片存储（D1 分片），
// 记录在 recipes.ai_cover 里，和用户自己上传的真实照片（image_ids）分开。
// 用户上传了照片时永远优先用真实照片；AI 图只在 image_ids 为空时作为封面兜底。
const ARK_IMAGE_URL = 'https://ark.cn-beijing.volces.com/api/v3/images/generations';

function coverPrompt(recipe) {
  const title = String(recipe.title || '家常菜').trim();
  const ingredients = parse(recipe.ingredients, [])
    .map((item) => (item && item.name ? String(item.name).trim() : ''))
    .filter(Boolean)
    .slice(0, 6);
  const tags = parse(recipe.tags, [])
    .map((tag) => String(tag || '').trim())
    .filter(Boolean)
    .slice(0, 4);
  const isSauce = /汁|酱|料|油|醋|露|膏|调味/.test(title);
  const isSoup = /汤|羹|粥|锅|炖/.test(title);
  const isSweet = /糕|饼|酥|糖|甜品|布丁|蛋挞|点心/.test(title);
  const vessel = isSauce
    ? '装在一只小瓷碗或玻璃小碗里，旁边放一把木勺'
    : isSoup
      ? '盛在一只粗陶汤碗里'
      : isSweet
        ? '摆在一只素色陶瓷小碟里'
        : '盛在一只质朴的陶瓷盘里';
  return [
    `一张真实的中式家常美食摄影照片，主体是「${title}」。`,
    ingredients.length ? `主要食材有：${ingredients.join('、')}。` : '',
    tags.length ? `风格关键词：${tags.join('、')}。` : '',
    `${vessel}，自然窗光，暖色调，45 度俯拍，食物色泽自然诱人，背景是简洁的木质餐桌，画面干净有食欲，主体清晰。`,
    '画面中不要出现任何文字、字母、水印、标签、logo、人物或手，正方形 1:1 构图。',
  ]
    .filter(Boolean)
    .join('');
}

async function storeGeneratedPhoto(env, key, buffer, type) {
  const total = Math.ceil(buffer.byteLength / CHUNK);
  const statements = [
    env.DB.prepare(
      'INSERT INTO photo_meta (key, variant, type, size, chunks, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    ).bind(key, 'full', type, buffer.byteLength, total, Date.now()),
  ];
  for (let index = 0; index < total; index += 1) {
    const slice = buffer.slice(index * CHUNK, Math.min(buffer.byteLength, (index + 1) * CHUNK));
    statements.push(
      env.DB.prepare('INSERT INTO photo_chunks (key, variant, idx, data) VALUES (?1, ?2, ?3, ?4)').bind(
        key,
        'full',
        index,
        slice,
      ),
    );
  }
  await env.DB.batch(statements);
}

async function generateRecipeCover(request, env, user, recipeId, options = {}) {
  const apiKey = env.ARK_API_KEY;
  if (!apiKey) return json({ error: 'AI 识别到期啦，续上之后就能继续生成配图', code: 'expired' }, 402);
  const site = await readSettings(env);
  if (!site.aiCoverEnabled) return json({ error: 'AI 配图已停用' }, 403);
  const row = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1 AND deleted = 0').bind(recipeId).first();
  if (!row) return json({ error: '没有这道菜' }, 404);
  if (!options.admin && row.author_id && row.author_id !== user.id) return json({ error: '只有作者能生成配图' }, 403);
  const realImages = parse(row.image_ids, []);
  if (realImages.length) return json({ error: '这道菜已经有照片了，不需要 AI 配图' }, 409);
  const model = SEEDREAM_MODELS[site.imageModel] || SEEDREAM_MODELS[DEFAULT_IMAGE_MODEL];
  if (row.ai_cover && !options.allowRegenerate) {
    return json({ ok: true, skipped: true, recipe: toRecipe(row), model: model.id, label: model.label });
  }

  const payload = {
    model: model.model,
    prompt: coverPrompt(row),
    size: '1K',
    response_format: 'url',
    watermark: false,
  };

  let resp;
  try {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 90000) : null;
    try {
      resp = await fetch(ARK_IMAGE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (error) {
    const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
    return json(
      { error: aborted ? '生成配图超时了，稍后再试' : '连不上配图服务，稍后再试', code: aborted ? 'timeout' : 'network' },
      aborted ? 504 : 502,
    );
  }

  if (!resp.ok) {
    const detail = (await resp.text().catch(() => '')).slice(0, 300);
    let error = '生成配图失败，稍后再试';
    if (/retir|ModelNotOpen|not activated|未开通|下线/i.test(detail)) {
      error = '这个配图模型暂时不可用（方舟提示未开通或已下线），请到 AI 与额度切换模型';
    } else if (/AccountOverdue|InsufficientBalance|QuotaExceeded|LimitExceeded|余额|额度/i.test(detail)) {
      error = 'AI 配图额度用完或账户余额不足，暂时不能生成';
    } else if (/InvalidApiKey|Authentication|Unauthorized/i.test(detail)) {
      error = 'AI 识别到期啦，续上之后就能继续生成配图';
    }
    return json({ error, code: 'upstream', status: resp.status, detail }, resp.status === 401 ? 402 : 502);
  }

  const data = await resp.json().catch(() => null);
  const first = data && Array.isArray(data.data) ? data.data[0] : null;
  if (!first) return json({ error: '配图服务没有返回图片', code: 'empty' }, 502);

  let buffer = null;
  let type = 'image/jpeg';
  try {
    if (first.b64_json) {
      const binary = atob(first.b64_json);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      buffer = bytes.buffer;
    } else if (first.url) {
      const imageResp = await fetch(first.url);
      if (!imageResp.ok) throw new Error(`图片下载失败 ${imageResp.status}`);
      type = imageResp.headers.get('content-type') || 'image/jpeg';
      buffer = await imageResp.arrayBuffer();
    }
  } catch (error) {
    return json({ error: '配图下载失败，稍后再试', code: 'upstream' }, 502);
  }
  if (!buffer || !buffer.byteLength) return json({ error: '配图服务没有返回图片', code: 'empty' }, 502);
  if (buffer.byteLength > 12 * 1024 * 1024) return json({ error: '生成的图片太大了', code: 'upstream' }, 502);

  const key = `ai${newKey()}`;
  try {
    await storeGeneratedPhoto(env, key, buffer, type);
  } catch (error) {
    console.error('[ai-cover] 存图失败', error);
    return json({ error: '生成好了但存图失败，稍后再试' }, 500);
  }
  const origin = new URL(request.url).origin;
  const coverUrl = `${origin}/api/photos/${key}`;
  await env.DB.prepare('UPDATE recipes SET ai_cover = ?2 WHERE id = ?1').bind(recipeId, coverUrl).run();
  try {
    await env.DB.prepare('INSERT INTO ai_image_usage (id, model, recipe_id, created_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(`img_${crypto.randomUUID()}`, model.id, recipeId, Date.now())
      .run();
  } catch (error) {
    console.error('[ai-cover] 记录用量失败', error);
  }
  await audit(env, request, user, 'ai.cover', row.title || recipeId, model.label);
  const updated = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1').bind(recipeId).first();
  return json({ ok: true, recipe: toRecipe(updated), model: model.id, label: model.label });
}

// 前端把 AI 封面压成小图后传回来，替换原图并换一个新 key：
// 新 key 既避开旧响应可能存在的长期缓存，也让列表和详情共用同一张优化后的图。
async function optimizeRecipeCover(request, env, user, recipeId) {
  const row = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1 AND deleted = 0').bind(recipeId).first();
  if (!row) return json({ error: '没有这道菜' }, 404);
  if (!isAdmin(user) && row.author_id && row.author_id !== user.id) return json({ error: '只有作者能处理配图' }, 403);
  const oldMatch = String(row.ai_cover || '').match(/\/api\/photos\/([a-zA-Z0-9]+)/);
  if (!oldMatch) return json({ error: '没有可优化的配图' }, 400);
  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength || buffer.byteLength > 2 * 1024 * 1024) return json({ error: '图片太大' }, 413);
  const type = request.headers.get('content-type') || 'image/jpeg';
  const key = `ai${newKey()}`;
  await storeGeneratedPhoto(env, key, buffer, type);
  const origin = new URL(request.url).origin;
  const coverUrl = `${origin}/api/photos/${key}`;
  const oldKey = oldMatch[1];
  await env.DB.batch([
    env.DB.prepare('UPDATE recipes SET ai_cover = ?2 WHERE id = ?1').bind(recipeId, coverUrl),
    env.DB.prepare('DELETE FROM photo_chunks WHERE key = ?1').bind(oldKey),
    env.DB.prepare('DELETE FROM photo_meta WHERE key = ?1').bind(oldKey),
  ]);
  const updated = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1').bind(recipeId).first();
  return json({ ok: true, recipe: toRecipe(updated) });
}

async function aiImageQuota(env) {
  let counts = {};
  try {
    const rows = await env.DB.prepare('SELECT model, COUNT(*) AS n FROM ai_image_usage GROUP BY model').all();
    for (const row of rows.results || []) counts[row.model] = Number(row.n || 0);
  } catch (error) {
    counts = {};
  }
  const site = await readSettings(env);
  return {
    imageModel: site.imageModel,
    models: Object.values(SEEDREAM_MODELS).map((item) => {
      const used = counts[item.id] || 0;
      const freeTotal = Number(item.freeTotal || 0);
      return {
        id: item.id,
        label: item.label,
        model: item.model,
        used,
        freeTotal,
        freeRemaining: freeTotal ? Math.max(0, freeTotal - used) : 0,
        price: item.price,
      };
    }),
  };
}

async function adminAiCovers(env) {
  const site = await readSettings(env);
  const rows = await env.DB.prepare(
    "SELECT id, title, ai_cover, updated_at FROM recipes WHERE deleted = 0 AND json_array_length(image_ids) = 0 ORDER BY updated_at DESC LIMIT 300",
  ).all();
  const items = (rows.results || []).map((row) => ({
    id: row.id,
    title: row.title || '未命名菜谱',
    hasCover: Boolean(row.ai_cover),
  }));
  return json({
    model: site.imageModel,
    aiCoverEnabled: site.aiCoverEnabled,
    models: Object.values(SEEDREAM_MODELS).map((item) => ({ id: item.id, label: item.label })),
    quota: await aiImageQuota(env),
    items,
    total: items.length,
    missing: items.filter((item) => !item.hasCover).length,
    covered: items.filter((item) => item.hasCover).length,
  });
}

async function adminGenerateCover(request, env, user) {
  const body = (await request.json().catch(() => null)) || {};
  const recipeId = str(body.recipeId || body.id, 80).trim();
  if (!recipeId) return json({ error: '没有指定菜谱' }, 400);
  return generateRecipeCover(request, env, user, recipeId, {
    admin: true,
    allowRegenerate: Boolean(body.force),
  });
}

// ── 豆包（火山方舟）额度 ───────────────────────────────
// 方舟的 API Key 只能调模型、查不了余额；真实余额要走火山引擎账单接口，
// 需要账号级的一对 AK/SK（给 BillingReadOnlyAccess 就够）。签名是火山自家的
// HMAC-SHA256，Worker 里用 WebCrypto 现算，不引 SDK、不落库。
//
// 另一半是我们自己的用量：方舟每次识别都会回 usage（输入/输出 token），
// 记进 ai_usage 表，就能算出「这个月识别了几次、用了多少 token」。
const VOLC_HOST = 'billing.volcengineapi.com';
const VOLC_SERVICE = 'billing';
const VOLC_REGION = 'cn-north-1';
const VOLC_VERSION = '2022-01-01';
const BEIJING_OFFSET = 8 * 3600000;

const utf8 = new TextEncoder();

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', utf8.encode(text)));
}

async function hmacRaw(key, text) {
  const raw = typeof key === 'string' ? utf8.encode(key) : key;
  const imported = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', imported, utf8.encode(text)));
}

// 只给账单接口用：参数就 Action 和 Version 两个，排好序拼成查询串。
async function volcSigned(action, ak, sk, payload = '', extra = {}, svc = VOLC_SERVICE, region = VOLC_REGION) {
  const iso = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const date = iso.slice(0, 8);
  const params = { Action: action, Version: VOLC_VERSION, ...extra };
  const query = Object.keys(params).sort().map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`).join('&');
  const bodyHash = await sha256Hex(payload);
  const signedHeaders = 'content-type;host;x-content-sha256;x-date';
  const canonicalHeaders =
    'content-type:application/x-www-form-urlencoded\n' +
    `host:${VOLC_HOST}\n` +
    `x-content-sha256:${bodyHash}\n` +
    `x-date:${iso}\n`;
  // 头和签名之间那一行是空的，火山和 AWS 的规范一样，别省。
  const canonicalRequest = `POST\n/\n${query}\n${canonicalHeaders}\n${signedHeaders}\n${bodyHash}`;
  const scope = `${date}/${region}/${svc}/request`;
  const stringToSign = `HMAC-SHA256\n${iso}\n${scope}\n${await sha256Hex(canonicalRequest)}`;
  let key = await hmacRaw(sk, date);
  key = await hmacRaw(key, region);
  key = await hmacRaw(key, svc);
  key = await hmacRaw(key, 'request');
  const signature = toHex(await hmacRaw(key, stringToSign));
  return {
    url: `https://${VOLC_HOST}/?${query}`,
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'x-content-sha256': bodyHash,
      'x-date': iso,
      authorization: `HMAC-SHA256 Credential=${ak}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

async function queryBalance(env) {
  const signed = await volcSigned('QueryBalanceAcct', env.VOLC_AK, env.VOLC_SK);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
  let resp;
  try {
    resp = await fetch(signed.url, { method: 'POST', headers: signed.headers, signal: controller ? controller.signal : undefined });
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || !data.Result) {
    const detail = (data && data.ResponseMetadata && data.ResponseMetadata.Error) || data || {};
    throw new Error(detail.Message || detail.message || `账单接口返回 ${resp.status}`);
  }
  const r = data.Result;
  const pick = (value) => {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };
  return {
    available: pick(r.AvailableBalance),
    cash: pick(r.CashBalance),
    arrears: pick(r.ArrearsBalance),
    freeze: pick(r.FreezeAmount),
    account: String(r.AccountID || ''),
    at: Date.now(),
  };
}

async function recordAiUsage(env, user, usage, model = ARK_MODEL) {
  if (!usage) return;
  const prompt = Number(usage.prompt_tokens || 0);
  const completion = Number(usage.completion_tokens || 0);
  const total = Number(usage.total_tokens || prompt + completion);
  if (!prompt && !completion && !total) return;
  try {
    await env.DB.prepare(
      'INSERT INTO ai_usage (id, user_id, model, prompt_tokens, completion_tokens, total_tokens, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    )
      .bind(crypto.randomUUID(), user.id, model, prompt, completion, total, Date.now())
      .run();
  } catch (error) {
    // 记账失败不能连带识别失败，吞掉就是了。
  }
}

async function usageSince(env, since, model = '') {
  const sql = model
    ? `SELECT COUNT(*) AS calls,
              COALESCE(SUM(prompt_tokens), 0) AS prompt,
              COALESCE(SUM(completion_tokens), 0) AS completion,
              COALESCE(SUM(total_tokens), 0) AS total
       FROM ai_usage WHERE created_at >= ?1 AND model = ?2`
    : `SELECT COUNT(*) AS calls,
              COALESCE(SUM(prompt_tokens), 0) AS prompt,
              COALESCE(SUM(completion_tokens), 0) AS completion,
              COALESCE(SUM(total_tokens), 0) AS total
       FROM ai_usage WHERE created_at >= ?1`;
  const stmt = model ? env.DB.prepare(sql).bind(since, model) : env.DB.prepare(sql).bind(since);
  const row = await stmt.first();
  const n = (value) => Number(value || 0);
  return { calls: n(row && row.calls), prompt: n(row && row.prompt), completion: n(row && row.completion), total: n(row && row.total) };
}

// 方舟每个模型给 50 万 token 免费额度，控制台「开通管理」能看剩多少。
// 接口层拿不到这个数，所以由管理员在设置里写一条基线；之后每次识别从里面扣。
async function readAiBaseline(env, key = 'ai_baseline') {
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?1').bind(key).first();
    const parsed = row ? JSON.parse(row.value) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    return {};
  }
}

// 某个模型的免费额度：基线里记的历史已用 + ai_usage 里按模型逐条累计的用量。
async function aiFreeQuota(env, model, baselineKey) {
  const [baseline, all] = await Promise.all([readAiBaseline(env, baselineKey), usageSince(env, 0, model)]);
  const total = Number(baseline.freeTotal || 0);
  const used = Number(baseline.freeUsed || 0) + all.total;
  return {
    baseline,
    all,
    free: total ? { total, used, remaining: Math.max(0, total - used), at: Number(baseline.at || 0) } : null,
  };
}

async function aiQuota(env) {
  const now = Date.now();
  const local = new Date(now + BEIJING_OFFSET);
  // 「本月」「今天」都按北京时间算，不然月初那八小时会算错。
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BEIJING_OFFSET;
  const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BEIJING_OFFSET;

  const [today, month, liteToday, liteMonth, recentRows, limits, proQuota, liteQuota] = await Promise.all([
    usageSince(env, dayStart, ARK_MODEL),
    usageSince(env, monthStart, ARK_MODEL),
    usageSince(env, dayStart, LITE_MODEL),
    usageSince(env, monthStart, LITE_MODEL),
    env.DB.prepare(
      'SELECT prompt_tokens, completion_tokens, total_tokens, created_at FROM ai_usage WHERE model = ?1 ORDER BY created_at DESC LIMIT 10',
    ).bind(ARK_MODEL).all(),
    limitsOf(env),
    aiFreeQuota(env, ARK_MODEL, 'ai_baseline'),
    aiFreeQuota(env, LITE_MODEL, 'ai_baseline_lite'),
  ]);
  const recent = (recentRows.results || []).map((row) => ({
    at: Number(row.created_at || 0),
    prompt: Number(row.prompt_tokens || 0),
    completion: Number(row.completion_tokens || 0),
    total: Number(row.total_tokens || 0),
  }));

  const configured = Boolean(env.VOLC_AK && env.VOLC_SK);
  let balance = null;
  let error = '';
  if (configured) {
    try {
      balance = await queryBalance(env);
    } catch (failure) {
      error = (failure && failure.message) || '查不到余额';
    }
  }

  return json({
    enabled: Boolean(env.ARK_API_KEY),
    model: ARK_MODEL,
    endpoint: ARK_ENDPOINT,
    configured,
    akHint: configured ? `${String(env.VOLC_AK).slice(0, 4)}****${String(env.VOLC_AK).slice(-4)}` : '',
    balance,
    usage: { today, month },
    baseline: proQuota.baseline,
    free: proQuota.free,
    lite: {
      model: LITE_MODEL,
      enabled: true,
      free: liteQuota.free,
      baseline: liteQuota.baseline,
      usage: { today: liteToday, month: liteMonth },
      pricing: LITE_PRICE,
    },
    models: {
      pro: { model: ARK_MODEL, free: proQuota.free, usage: { today, month } },
      lite: { model: LITE_MODEL, free: liteQuota.free, usage: { today: liteToday, month: liteMonth }, pricing: LITE_PRICE },
    },
    recent,
    dailyLimit: limits.ai,
    error,
  });
}

// 给前端看的「今天还能认几次」。次数是我们自己在 ai_usage 里记的，
// 按人按北京时间当天数，和限流用的是同一套口径。
async function aiStatus(env, user) {
  const enabled = Boolean(env.ARK_API_KEY);
  if (!enabled) return json({ enabled: false, model: null });
  const limits = await limitsOf(env);
  const dailyLimit = Number(limits.ai || 0);
  let usedToday = 0;
  if (user) {
    try {
      const local = new Date(Date.now() + BEIJING_OFFSET);
      const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BEIJING_OFFSET;
      // 一次操作算一次：只数负责主调用的 Pro 记录，别把复核模型的记录也算进去。
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ?1 AND created_at >= ?2 AND model = ?3')
        .bind(user.id, dayStart, ARK_MODEL)
        .first();
      usedToday = Number((row && row.n) || 0);
    } catch (error) {
      // 数不出来就当没用过，别把状态接口弄成 500。
    }
  }
  let liteFree = null;
  try {
    const lite = await aiFreeQuota(env, LITE_MODEL, 'ai_baseline_lite');
    liteFree = lite.free;
  } catch (error) {
    liteFree = null;
  }
  return json({
    enabled: true,
    model: ARK_MODEL,
    dailyLimit,
    usedToday,
    remaining: dailyLimit > 0 ? Math.max(0, dailyLimit - usedToday) : null,
    lite: { model: LITE_MODEL, free: liteFree },
  });
}

async function writeSetting(env, key, value) {
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2')
    .bind(key, value)
    .run();
}

async function listTitles(env) {
  const rows = await env.DB.prepare('SELECT id, name, admin_only FROM titles ORDER BY admin_only ASC, created_at ASC').all();
  return rows.results || [];
}

// 审核中的账号：能登录、能看「等待审核」，但碰不了菜谱。
const pendingGate = (user) =>
  user.approved === 0 || user.approved === false ? json({ error: '还在等管理员审核', pending: true }, 403) : null;

// ── 账号 ──────────────────────────────────────────────

async function register(request, env) {
  // 防脚本批量刷号，次数由管理员在设置里定（0 = 不限）。
  const limits = await limitsOf(env);
  const gate = await throttle(env, `register:${clientIp(request)}`, limits.register, LIMIT_WINDOWS.register);
  if (!gate.ok) return tooMany(Math.round(LIMIT_WINDOWS.register / 1000));
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const username = str(body.username, 24).trim();
  const password = typeof body.password === 'string' ? body.password : '';
  const nick = str(body.nick, 16).trim() || username;

  if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,24}$/.test(username)) return json({ error: '用户名要 2–24 个字，只能中文、字母、数字、下划线' }, 400);
  if (password.length < 6) return json({ error: '密码至少 6 位' }, 400);

  const site = await readSettings(env);
  if (site.regMode === 'code') {
    const code = str(body.code, 32).trim().toUpperCase();
    if (!site.regCode || code !== site.regCode.toUpperCase()) return json({ error: '邀请码不对' }, 403);
  }
  const approved = site.regMode === 'review' ? 0 : 1;

  const lower = username.toLowerCase();
  const exists = await env.DB.prepare('SELECT id FROM users WHERE username_lower = ?1').bind(lower).first();
  if (exists) return json({ error: '这个名字有人用了，换一个' }, 409);

  const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const passHash = await hashPassword(password, salt, ITERATIONS);
  const id = crypto.randomUUID();
  const now = Date.now();
  const recover = recoverCode();

  await env.DB.prepare(
    `INSERT INTO users (id, username, username_lower, nick, pass_hash, salt, iterations, points, created_at, last_login_at, last_daily, fail_count, last_fail_at, recover, status, approved)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?8, ?9, 0, 0, ?10, 1, ?11)`,
  )
    .bind(id, username, lower, nick, passHash, salt, ITERATIONS, now, todayKey(), recover, approved)
    .run();

  await award(env, id, POINTS.register, 'register', id);
  await audit(env, request, { id, username }, 'auth.register', username);
  const token = await newSession(env, id, request);
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
  return json({ token, user: publicUser(row), recover });
}

async function login(request, env) {
  // 同 IP 的频率由管理员定；账号本身另有「错 10 次锁 15 分钟」。
  const limits = await limitsOf(env);
  const gate = await throttle(env, `login:${clientIp(request)}`, limits.login, LIMIT_WINDOWS.login);
  if (!gate.ok) return tooMany(Math.round(LIMIT_WINDOWS.login / 1000));
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const username = str(body.username, 24).trim().toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password) return json({ error: '用户名和密码都要填' }, 400);

  const row = await env.DB.prepare('SELECT * FROM users WHERE username_lower = ?1').bind(username).first();
  if (!row) return json({ error: '用户名或密码不对' }, 401);
  if (row.status === 0) return json({ error: '这个账号被停用了，找管理员问问' }, 403);

  // 同一个账号 15 分钟内错 10 次就先锁一会儿，防着拿字典硬试。
  if (row.fail_count >= 10 && Date.now() - row.last_fail_at < 15 * 60000) {
    return json({ error: '密码错太多次了，等 15 分钟再试' }, 429);
  }

  const hash = await hashPassword(password, row.salt, row.iterations || ITERATIONS);
  if (hash !== row.pass_hash) {
    await env.DB.prepare('UPDATE users SET fail_count = fail_count + 1, last_fail_at = ?2 WHERE id = ?1')
      .bind(row.id, Date.now())
      .run();
    return json({ error: '用户名或密码不对' }, 401);
  }

  const now = Date.now();
  const day = todayKey();
  let points = row.points;
  if (row.last_daily !== day) {
    await award(env, row.id, POINTS.daily, 'daily', day);
    points += POINTS.daily;
  }
  await env.DB.prepare('UPDATE users SET last_login_at = ?2, fail_count = 0, last_daily = ?3 WHERE id = ?1')
    .bind(row.id, now, day)
    .run();

  const token = await newSession(env, row.id, request);
  await audit(env, request, row, 'auth.login', '');
  return json({ token, user: publicUser({ ...row, points }) });
}

// 用注册时给的 6 位恢复码重设密码。账号丢了密码、又不想麻烦管理员时用。
// 恢复码已经是 crypto 随机生成的 6 位数，这里再加同 IP 每小时 8 次的限流。
async function recover(request, env) {
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const username = str(body.username, 24).trim().toLowerCase();
  const code = str(body.code, 8).trim();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !code) return json({ error: '用户名和恢复码都要填' }, 400);
  if (password.length < 6) return json({ error: '新密码至少 6 位' }, 400);

  const limits = await limitsOf(env);
  const gate = await throttle(env, `recover:${clientIp(request)}:${username}`, limits.recover, LIMIT_WINDOWS.recover);
  if (!gate.ok) return tooMany(Math.round(LIMIT_WINDOWS.recover / 1000));

  const row = await env.DB.prepare('SELECT * FROM users WHERE username_lower = ?1').bind(username).first();
  // 不区分「没这个账号」和「码不对」，别让人拿它试账号。
  if (!row || !row.recover || String(row.recover) !== code) {
    if (row) {
      await env.DB.prepare('UPDATE users SET fail_count = fail_count + 1, last_fail_at = ?2 WHERE id = ?1')
        .bind(row.id, Date.now())
        .run();
    }
    return json({ error: '用户名或恢复码不对' }, 401);
  }
  if (row.status === 0) return json({ error: '这个账号被停用了，找管理员问问' }, 403);

  const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const passHash = await hashPassword(password, salt, ITERATIONS);
  const nextCode = recoverCode();
  // 恢复码用一次就换新的，旧码立刻作废。
  await env.DB.prepare(
    'UPDATE users SET pass_hash = ?2, salt = ?3, iterations = ?4, recover = ?5, fail_count = 0, last_fail_at = 0 WHERE id = ?1',
  )
    .bind(row.id, passHash, salt, ITERATIONS, nextCode)
    .run();
  // 重设密码就把所有旧登录踢掉，避免密码泄露后旧 token 还能用。
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(row.id).run();
  await notifyUser(env, row.id, 'account', '密码已通过恢复码重设', '如果不是你本人操作，请立刻联系管理员。');

  const token = await newSession(env, row.id, request);
  await audit(env, request, row, 'auth.recover', '');
  const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(row.id).first();
  return json({ token, user: publicUser(fresh), recover: nextCode });
}

async function updateProfile(request, env, user) {
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);

  const nick = str(body.nick, 16).trim() || user.nick;
  const avatar = str(body.avatar, 300).trim();
  if (avatar && !/^https?:\/\//.test(avatar) && !avatar.startsWith('/api/photos/')) {
    return json({ error: '头像地址不对' }, 400);
  }
  let title = user.title || '';
  if (typeof body.title === 'string') {
    const wanted = str(body.title, 24).trim();
    if (wanted) {
      const found = await env.DB.prepare('SELECT admin_only FROM titles WHERE name = ?1').bind(wanted).first();
      if (!found) return json({ error: '没有这个称号' }, 400);
      if (found.admin_only && user.role !== 'admin') return json({ error: '这个称号只有管理员能戴' }, 403);
      title = wanted;
    } else {
      title = '';
    }
  }

  await env.DB.prepare('UPDATE users SET nick = ?2, avatar = ?3, title = ?4 WHERE id = ?1')
    .bind(user.id, nick, avatar, title)
    .run();
  // 作者名跟着改，不然菜谱里还是旧名字
  await env.DB.prepare('UPDATE recipes SET author_name = ?2 WHERE author_id = ?1').bind(user.id, nick).run();

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(user.id).first();
  return json({ user: publicUser(row) });
}

async function stats(env, user) {
  const [mine, all, points] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0 AND author_id = ?1').bind(user.id).first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0').first(),
    env.DB.prepare('SELECT delta, reason, ref_id, created_at FROM points_log WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 12')
      .bind(user.id)
      .all(),
  ]);
  return {
    mine: (mine && mine.n) || 0,
    total: (all && all.n) || 0,
    recent: points.results || [],
  };
}

// ── 管理员 ────────────────────────────────────────────
// 只有 role = 'admin' 的账号能进。管理面板就是「看所有用户、看所有菜谱、
// 该禁的禁、该删的删」，不做花哨的权限矩阵。

const isAdmin = (user) => Boolean(user && user.role === 'admin');
const forbidden = () => json({ error: '只有管理员能做这个' }, 403);

// 数据看板：只看现成的表，不新建。
// 「今天」「本月」都按北京时间切，和额度卡片一个口径。
async function adminOverview(env) {
  const now = Date.now();
  const local = new Date(now + BEIJING_OFFSET);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BEIJING_OFFSET;
  const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BEIJING_OFFSET;
  const weekStart = dayStart - 6 * 86400000;

  const one = (sql, ...args) => env.DB.prepare(sql).bind(...args).first();

  const [users, recipes, photoRow, newUsers, newRecipes, active, pending, hidden, todayUsage, monthUsage, weekRows] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM users'),
    one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0'),
    one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM photo_meta'),
    one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?1', dayStart),
    one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0 AND created_at >= ?1', dayStart),
    one('SELECT COUNT(*) AS n FROM users WHERE last_login_at >= ?1', weekStart),
    one('SELECT COUNT(*) AS n FROM users WHERE approved = 0'),
    one('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 1'),
    usageSince(env, dayStart, ARK_MODEL),
    usageSince(env, monthStart, ARK_MODEL),
    env.DB.prepare('SELECT created_at FROM ai_usage WHERE created_at >= ?1 AND model = ?2').bind(weekStart, ARK_MODEL).all(),
  ]);
  const [liteQuota, liteToday, liteMonth, proQuota] = await Promise.all([
    aiFreeQuota(env, LITE_MODEL, 'ai_baseline_lite'),
    usageSince(env, dayStart, LITE_MODEL),
    usageSince(env, monthStart, LITE_MODEL),
    aiFreeQuota(env, ARK_MODEL, 'ai_baseline'),
  ]);

  // 最近 7 天按天分桶；前端按顺序画柱子。
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const start = dayStart - i * 86400000;
    const end = start + 86400000;
    let calls = 0;
    for (const row of (weekRows && weekRows.results) || []) {
      const at = Number(row.created_at || 0);
      if (at >= start && at < end) calls += 1;
    }
    days.push({ start, calls });
  }

  const n = (row) => Number((row && row.n) || 0);
  return {
    users: n(users),
    recipes: n(recipes),
    photos: n(photoRow),
    today: { newUsers: n(newUsers), newRecipes: n(newRecipes), scans: todayUsage.calls },
    week: { active: n(active), days },
    month: { calls: monthUsage.calls, tokens: monthUsage.total },
    pending: { users: n(pending), hidden: n(hidden) },
    storage: { photos: n(photoRow), bytes: Number((photoRow && photoRow.bytes) || 0) },
    aiPro: {
      model: ARK_MODEL,
      free: proQuota.free,
      usage: { today: todayUsage, month: monthUsage },
    },
    aiLite: {
      model: LITE_MODEL,
      free: liteQuota.free,
      usage: { today: liteToday, month: liteMonth },
      pricing: LITE_PRICE,
    },
    aiImage: await aiImageQuota(env),
  };
}

async function adminListUsers(env) {
  const rows = await env.DB.prepare(
    `SELECT u.id, u.username, u.nick, u.points, u.role, u.status, u.approved, u.title, u.avatar,
            u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM recipes r WHERE r.author_id = u.id AND r.deleted = 0) AS recipe_count
     FROM users u ORDER BY u.created_at DESC LIMIT 200`,
  ).all();
  return json({ users: rows.results || [], stats: await adminOverview(env) });
}

async function adminListRecipes(env) {
  const rows = await env.DB.prepare(
    `SELECT id, title, author_name, author_id, updated_at, deleted, json_array_length(image_ids) AS imgs, ai_cover
     FROM recipes ORDER BY updated_at DESC LIMIT 300`,
  ).all();
  return json({ recipes: rows.results || [], stats: await adminOverview(env) });
}

async function adminPatchUser(request, env, me, id) {
  const body = (await request.json().catch(() => null)) || {};
  const target = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
  if (!target) return json({ error: '没有这个账号' }, 404);

  const self = target.id === me.id;
  // 每个管理动作都给本人留一条回执，用户打开「通知」能看到发生了什么。
  const notes = [];
  // 审计用的人话摘要，一次请求合并成一条。
  const changes = [];

  // 停用 / 启用：停用顺手把会话掐掉。
  if ((body.status === 0 || body.status === 1) && !self) {
    await env.DB.prepare('UPDATE users SET status = ?2 WHERE id = ?1').bind(id, body.status).run();
    if (body.status === 0) await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id).run();
    notes.push(
      body.status === 0
        ? ['账号已被停用', '管理员停用了这个账号。有疑问可以联系管理员恢复。']
        : ['账号已恢复', '账号现在可以正常使用了。'],
    );
    changes.push(body.status === 0 ? '停用账号' : '恢复账号');
  }

  // 升管 / 撤管：不能撤自己，免得整站没人能管。
  if ((body.role === 'admin' || body.role === 'user') && !self) {
    await env.DB.prepare('UPDATE users SET role = ?2 WHERE id = ?1').bind(id, body.role).run();
    notes.push(
      body.role === 'admin'
        ? ['现在你是管理员', '「我的」里多出了管理员设置，可以管理用户和菜谱。']
        : ['权限已调整', '管理员权限已被收回，现在是普通用户。'],
    );
    changes.push(body.role === 'admin' ? '设为管理员' : '降为普通用户');
  }

  // 审核通过
  if (body.approved === 1 || body.approved === 0) {
    await env.DB.prepare('UPDATE users SET approved = ?2 WHERE id = ?1').bind(id, body.approved).run();
    if (body.approved === 1) notes.push(['账号已通过审核', '现在可以添加和查看菜谱了。']);
    changes.push(body.approved === 1 ? '通过审核' : '取消审核');
  }

  // 管理员改资料：昵称、用户名、密码、头像、积分、称号
  if (typeof body.nick === 'string' && body.nick.trim()) {
    const nick = str(body.nick, 16).trim();
    await env.DB.prepare('UPDATE users SET nick = ?2 WHERE id = ?1').bind(id, nick).run();
    await env.DB.prepare('UPDATE recipes SET author_name = ?2 WHERE author_id = ?1').bind(id, nick).run();
    changes.push(`昵称改为「${nick}」`);
  }

  if (typeof body.username === 'string' && body.username.trim()) {
    const username = str(body.username, 24).trim();
    if (!/^[a-zA-Z0-9_\u4e00-\u9fa5]{2,24}$/.test(username)) return json({ error: '用户名格式不对' }, 400);
    const lower = username.toLowerCase();
    const clash = await env.DB.prepare('SELECT id FROM users WHERE username_lower = ?1 AND id != ?2').bind(lower, id).first();
    if (clash) return json({ error: '这个用户名有人用了' }, 409);
    await env.DB.prepare('UPDATE users SET username = ?2, username_lower = ?3 WHERE id = ?1')
      .bind(id, username, lower)
      .run();
    changes.push(`用户名改为「${username}」`);
  }

  if (typeof body.password === 'string' && body.password) {
    if (body.password.length < 6) return json({ error: '密码至少 6 位' }, 400);
    const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await hashPassword(body.password, salt, ITERATIONS);
    await env.DB.prepare('UPDATE users SET pass_hash = ?2, salt = ?3, iterations = ?4 WHERE id = ?1')
      .bind(id, passHash, salt, ITERATIONS)
      .run();
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id).run();
    notes.push(['密码已被重置', '管理员重置了你的密码，原来的登录已经失效，请用新密码重新登录并尽快改掉。']);
    changes.push('重置密码');
  }

  if (typeof body.avatar === 'string') {
    const avatar = str(body.avatar, 300).trim();
    if (avatar && !/^https?:\/\//.test(avatar) && !avatar.startsWith('/api/photos/')) {
      return json({ error: '头像地址不对' }, 400);
    }
    await env.DB.prepare('UPDATE users SET avatar = ?2 WHERE id = ?1').bind(id, avatar).run();
    changes.push('更换头像');
  }

  if (typeof body.points === 'number' && Number.isFinite(body.points)) {
    const points = Math.max(0, Math.min(1000000, Math.floor(body.points)));
    await env.DB.prepare('UPDATE users SET points = ?2 WHERE id = ?1').bind(id, points).run();
    changes.push(`积分改为 ${points}`);
  }

  if (typeof body.title === 'string') {
    const title = str(body.title, 24).trim();
    if (title) {
      const found = await env.DB.prepare('SELECT admin_only FROM titles WHERE name = ?1').bind(title).first();
      if (!found) return json({ error: '没有这个称号' }, 400);
    }
    await env.DB.prepare('UPDATE users SET title = ?2 WHERE id = ?1').bind(id, title).run();
    changes.push(title ? `称号改为「${title}」` : '清空称号');
  }

  if (changes.length) {
    await audit(env, request, me, 'user.update', target.username, changes.join('、'));
  }

  for (const [title, body] of notes) {
    await notifyUser(env, id, 'account', title, body);
  }

  return json({ ok: true });
}

async function adminDeleteUser(request, env, me, id) {
  if (id === me.id) return json({ error: '不能删自己' }, 400);
  const target = await env.DB.prepare('SELECT id, username FROM users WHERE id = ?1').bind(id).first();
  if (!target) return json({ error: '没有这个账号' }, 404);
  // 账号删掉，他加的菜谱一起软删（能捞回来），会话和积分记录清掉。
  await env.DB.batch([
    env.DB.prepare('UPDATE recipes SET deleted = 1, updated_at = ?2 WHERE author_id = ?1').bind(id, Date.now()),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM points_log WHERE user_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(id),
  ]);
  await audit(env, request, me, 'user.delete', target.username, '连同其菜谱一起软删');
  return json({ ok: true });
}

async function adminFlagRecipe(request, env, me, id) {
  const body = (await request.json().catch(() => null)) || {};
  const deleted = body.deleted ? 1 : 0;
  await env.DB.prepare('UPDATE recipes SET deleted = ?2, updated_at = ?3 WHERE id = ?1').bind(id, deleted, Date.now()).run();
  const row = await env.DB.prepare('SELECT title FROM recipes WHERE id = ?1').bind(id).first();
  await audit(env, request, me, deleted ? 'recipe.hide' : 'recipe.restore', (row && row.title) || id);
  return json({ ok: true });
}

async function adminGetSettings(env) {
  const site = await readSettings(env);
  return json({ ...site, titles: await listTitles(env), limits: await limitsOf(env) });
}

async function adminSetSettings(request, env, me) {
  const body = (await request.json().catch(() => null)) || {};
  const changes = [];
  let changed = false;

  if (typeof body.regMode === 'string') {
    if (!['open', 'code', 'review'].includes(body.regMode)) return json({ error: '没有这个注册模式' }, 400);
    await writeSetting(env, 'reg_mode', body.regMode);
    changes.push(`注册模式 ${body.regMode}`);
    changed = true;
  }
  if (typeof body.regCode === 'string') {
    await writeSetting(env, 'reg_code', str(body.regCode, 32).trim().toUpperCase());
    changes.push('更新邀请码');
    changed = true;
  }
  if (typeof body.skin === 'string') {
    if (!SKIN_IDS.includes(body.skin)) return json({ error: '没有这套界面风格' }, 400);
    await writeSetting(env, 'ui_skin', body.skin);
    changes.push(`界面风格 ${SKIN_NAMES[body.skin] || body.skin}`);
    changed = true;
  }
  if (typeof body.nativeSkin === 'string') {
    if (!NATIVE_SKIN_IDS.includes(body.nativeSkin)) return json({ error: '没有这套原生界面风格' }, 400);
    await writeSetting(env, 'native_skin', body.nativeSkin);
    changes.push(`原生界面风格 ${NATIVE_SKIN_NAMES[body.nativeSkin] || body.nativeSkin}`);
    changed = true;
  }
  if (typeof body.shareStyle === 'string') {
    if (!SHARE_STYLE_IDS.includes(body.shareStyle)) return json({ error: '没有这款分享页风格' }, 400);
    await writeSetting(env, 'share_style', body.shareStyle);
    changes.push(`分享页风格 ${SHARE_STYLE_NAMES[body.shareStyle] || body.shareStyle}`);
    changed = true;
  }
  if (typeof body.imageModel === 'string') {
    if (!SEEDREAM_MODELS[body.imageModel]) return json({ error: '没有这个配图模型' }, 400);
    await writeSetting(env, 'ai_image_model', body.imageModel);
    changes.push(`AI 配图模型 ${SEEDREAM_MODELS[body.imageModel].label}`);
    changed = true;
  }
  if (typeof body.aiCoverEnabled === 'boolean') {
    await writeSetting(env, 'ai_cover_enabled', body.aiCoverEnabled ? '1' : '0');
    changes.push(body.aiCoverEnabled ? '开启 AI 配图' : '停用 AI 配图');
    changed = true;
  }
  if (body.limits && typeof body.limits === 'object') {
    for (const key of Object.keys(LIMIT_DEFAULTS)) {
      const raw = body.limits[key];
      if (raw === undefined || raw === null || raw === '') continue;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) continue;
      const value = Math.min(Math.floor(num), LIMIT_CAPS[key]);
      await writeSetting(env, `limit_${key}`, String(value));
      changes.push(`${key} 上限 ${value || '不限'}`);
      changed = true;
    }
    // 本进程的缓存立刻失效；别的实例最多晚一分钟。
    limitCache = { at: 0, values: null };
  }

  const site = await readSettings(env);
  // 只有真的改了东西才记审计：管理页打开时会空 POST 一次拿数据，不该刷日志。
  if (changed) await audit(env, request, me, 'settings.update', '', changes.join('，'));
  return json({ ...site, titles: await listTitles(env), limits: await limitsOf(env) });
}

async function adminAddTitle(request, env, me) {
  const body = (await request.json().catch(() => null)) || {};
  const name = str(body.name, 24).trim();
  if (!name) return json({ error: '称号要有名字' }, 400);
  const exists = await env.DB.prepare('SELECT id FROM titles WHERE name = ?1').bind(name).first();
  if (exists) return json({ error: '这个称号已经有了' }, 409);
  await env.DB.prepare('INSERT INTO titles (id, name, admin_only, created_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(crypto.randomUUID(), name, body.adminOnly ? 1 : 0, Date.now())
    .run();
  await audit(env, request, me, 'title.add', name, body.adminOnly ? '仅管理员可戴' : '所有人可戴');
  return json({ titles: await listTitles(env) });
}

async function adminDeleteTitle(request, env, me, id) {
  const row = await env.DB.prepare('SELECT name FROM titles WHERE id = ?1').bind(id).first();
  if (!row) return json({ error: '没有这个称号' }, 404);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET title = ?1 WHERE title = ?2').bind('', row.name),
    env.DB.prepare('DELETE FROM titles WHERE id = ?1').bind(id),
  ]);
  await audit(env, request, me, 'title.delete', row.name);
  return json({ titles: await listTitles(env) });
}

// 审计日志：只读，最多最近 200 条。
async function adminAuditList(env) {
  const rows = await env.DB.prepare(
    'SELECT id, actor_name, action, target, detail, ip, created_at FROM audit_log ORDER BY created_at DESC LIMIT 200',
  ).all();
  return json({ logs: rows.results || [] });
}

// ── 菜谱 ──────────────────────────────────────────────

const toRecipe = (row) => ({
  id: row.id,
  title: row.title,
  ingredients: parse(row.ingredients, []),
  steps: parse(row.steps, []),
  tags: parse(row.tags, []),
  notes: row.notes || '',
  servings: row.servings || '',
  time: row.time || '',
  imageIds: parse(row.image_ids, []),
  aiCover: row.ai_cover || '',
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  authorId: row.author_id || '',
  authorName: row.author_name || '',
  fromId: row.from_id || '',
  fromName: row.from_name || '',
});

async function listRecipes(request, env, user) {
  const url = new URL(request.url);
  const since = Number(url.searchParams.get('since') || 0) || 0;
  const rows = since
    ? await env.DB.prepare('SELECT * FROM recipes WHERE deleted = 0 AND updated_at > ?1 ORDER BY updated_at DESC LIMIT 500')
        .bind(since)
        .all()
    : await env.DB.prepare('SELECT * FROM recipes WHERE deleted = 0 ORDER BY updated_at DESC LIMIT 500').all();
  let list = rows.results || [];
  if (user) {
    // 拉黑某个作者后，他的菜谱在列表和广场里都不显示。
    const blocks = await env.DB.prepare('SELECT blocked_user_id FROM user_blocks WHERE user_id = ?1').bind(user.id).all();
    const hidden = new Set((blocks.results || []).map((r) => r.blocked_user_id));
    if (hidden.size) list = list.filter((r) => !hidden.has(r.author_id));
  }
  return json({ recipes: list.map(toRecipe) });
}

async function saveRecipe(request, env, user, pathId) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: '内容不是合法的菜谱' }, 400);

  const id = str(pathId || body.id, 80) || crypto.randomUUID();
  const existing = await env.DB.prepare('SELECT author_id FROM recipes WHERE id = ?1').bind(id).first();
  if (existing && existing.author_id && existing.author_id !== user.id) {
    return json({ error: '这是别人加的菜谱，只有作者能改' }, 403);
  }

  const title = str(body.title, MAX_TITLE) || '未命名菜谱';
  const now = Date.now();
  const createdAt = Number(body.createdAt) || now;
  let imageIds = Array.isArray(body.imageIds) ? body.imageIds.slice(0, 12) : [];
  const steps = Array.isArray(body.steps) ? body.steps : [];
  // 从菜谱广场「添加到我的菜谱库」是复制，不是原创，所以不给积分。
  const isCopy = Boolean(body.copyOf);
  const fromId = isCopy ? str(body.copyOf, 80) : str(body.fromId, 80);
  const fromName = isCopy ? str(body.fromName, 40) : str(body.fromName, 40);
  // 复制时把原菜谱的照片和 AI 配图一起带过来，不用再手动补图。
  let copiedCover = '';
  if (isCopy && fromId) {
    const source = await env.DB.prepare('SELECT image_ids, ai_cover FROM recipes WHERE id = ?1').bind(fromId).first();
    if (source) {
      if (!imageIds.length) {
        const sourceImages = parse(source.image_ids, []);
        if (Array.isArray(sourceImages)) imageIds = sourceImages.slice(0, 12);
      }
      const rawCover = source.ai_cover || '';
      const coverKey = String(rawCover).match(/\/api\/photos\/([a-zA-Z0-9]+)/);
      if (coverKey) copiedCover = `${new URL(request.url).origin}/api/photos/${coverKey[1]}`;
      else if (/^https?:\/\//.test(rawCover)) copiedCover = rawCover;
    }
  }
  if (!copiedCover && isCopy) {
    const bodyCover = str(body.aiCover, 500);
    const coverKey = bodyCover.match(/\/api\/photos\/([a-zA-Z0-9]+)/);
    if (coverKey) copiedCover = `${new URL(request.url).origin}/api/photos/${coverKey[1]}`;
    else if (/^https?:\/\//.test(bodyCover)) copiedCover = bodyCover;
  }

  await env.DB.prepare(
    `INSERT INTO recipes (id, title, ingredients, steps, tags, notes, servings, time, image_ids, created_at, updated_at, contributor, deleted, author_id, author_name, from_id, from_name)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, ?13, ?14, ?15, ?16)
     ON CONFLICT(id) DO UPDATE SET
       title = ?2, ingredients = ?3, steps = ?4, tags = ?5, notes = ?6, servings = ?7,
       time = ?8, image_ids = ?9, updated_at = ?11, deleted = 0, author_id = ?13, author_name = ?14,
       from_id = ?15, from_name = ?16`,
  )
    .bind(
      id,
      title,
      JSON.stringify(Array.isArray(body.ingredients) ? body.ingredients : []),
      JSON.stringify(steps),
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      str(body.notes, 8000),
      str(body.servings, 40),
      str(body.time, 40),
      JSON.stringify(imageIds),
      createdAt,
      now,
      user.nick,
      user.id,
      user.nick,
      fromId,
      fromName,
    )
    .run();

  if (isCopy && copiedCover) {
    await env.DB.prepare('UPDATE recipes SET ai_cover = ?2 WHERE id = ?1').bind(id, copiedCover).run();
  }

  if (!existing && !isCopy) {
    let gain = POINTS.recipe;
    if (imageIds.length && steps.length >= 3) gain += POINTS.rich;
    await award(env, user.id, gain, 'recipe', id);
  }

  await audit(env, request, user, existing ? 'recipe.edit' : (isCopy ? 'recipe.copy' : 'recipe.add'), title);
  const row = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1').bind(id).first();
  return json({ recipe: toRecipe(row) });
}

async function deleteRecipe(request, env, user, id) {
  const row = await env.DB.prepare('SELECT author_id FROM recipes WHERE id = ?1').bind(id).first();
  if (!row) return json({ error: '没有这道菜' }, 404);
  if (row.author_id && row.author_id !== user.id) return json({ error: '只有作者能删' }, 403);
  const title = await env.DB.prepare('SELECT title FROM recipes WHERE id = ?1').bind(id).first();
  await env.DB.prepare('UPDATE recipes SET deleted = 1, updated_at = ?2 WHERE id = ?1').bind(id, Date.now()).run();
  await audit(env, request, user, 'recipe.delete', (title && title.title) || id);
  return json({ ok: true });
}

// ── 照片 ──────────────────────────────────────────────

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function uploadPhoto(request, env, user) {
  // 每小时能传多少张由管理员定，挡住脚本刷存储。
  const limits = await limitsOf(env);
  const gate = await throttle(env, `photo:${user.id}`, limits.photo, LIMIT_WINDOWS.photo);
  if (!gate.ok) return json({ error: '传得太频繁了，歇一会儿再试' }, 429);
  const url = new URL(request.url);
  const variant = url.searchParams.get('k') === 'thumb' ? 'thumb' : 'full';
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY) return json({ error: '图片太大了（上限 4MB）' }, 413);

  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength) return json({ error: '空图片' }, 400);
  if (buffer.byteLength > MAX_BODY) return json({ error: '图片太大了（上限 4MB）' }, 413);

  const key = (url.searchParams.get('key') || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40) || newKey();
  const type = request.headers.get('content-type') || 'image/jpeg';
  const total = Math.ceil(buffer.byteLength / CHUNK);
  const statements = [
    env.DB.prepare('INSERT INTO photo_meta (key, variant, type, size, chunks, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(
      key,
      variant,
      type,
      buffer.byteLength,
      total,
      Date.now(),
    ),
  ];
  for (let index = 0; index < total; index += 1) {
    const slice = buffer.slice(index * CHUNK, Math.min(buffer.byteLength, (index + 1) * CHUNK));
    statements.push(
      env.DB.prepare('INSERT INTO photo_chunks (key, variant, idx, data) VALUES (?1, ?2, ?3, ?4)').bind(key, variant, index, slice),
    );
  }
  await env.DB.batch(statements);

  return json({ key, url: `${url.origin}/api/photos/${key}` });
}

async function servePhoto(key, url, env) {
  const wanted = url.searchParams.get('k') === 'thumb' ? 'thumb' : 'full';
  let variant = wanted;
  let meta = await env.DB.prepare('SELECT type, size FROM photo_meta WHERE key = ?1 AND variant = ?2')
    .bind(key, variant)
    .first();
  // AI 生成的封面只存了一份 full 图；缩略图请求找不到 thumb 时回落到 full，免得列表拉不到图。
  if (!meta && variant === 'thumb') {
    variant = 'full';
    meta = await env.DB.prepare('SELECT type, size FROM photo_meta WHERE key = ?1 AND variant = ?2')
      .bind(key, variant)
      .first();
  }
  if (!meta) return new Response('not found', { status: 404 });

  const rows = await env.DB.prepare('SELECT data FROM photo_chunks WHERE key = ?1 AND variant = ?2 ORDER BY idx ASC')
    .bind(key, variant)
    .all();
  const pieces = (rows.results || []).map((row) => new Uint8Array(row.data));
  const size = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }

  return new Response(out, {
    headers: {
      'content-type': meta.type || 'image/jpeg',
      'content-length': String(size),
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${key}-${variant}-${size}"`,
    },
  });
}

// ── 路由 ──────────────────────────────────────────────


// ── 手机号验证码登录 / 绑定、账号注销 ───────────────────
let extraTablesReady = false;
async function ensureExtraTables(env) {
  if (extraTablesReady) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS phone_codes (phone TEXT NOT NULL, purpose TEXT NOT NULL, code TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, PRIMARY KEY (phone, purpose))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS user_phones (phone TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS content_reports (id TEXT PRIMARY KEY, recipe_id TEXT NOT NULL, reporter_id TEXT NOT NULL, target_user_id TEXT, reason TEXT NOT NULL, detail TEXT NOT NULL DEFAULT \'\', status INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, handled_at INTEGER, handled_by TEXT)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS user_blocks (user_id TEXT NOT NULL, blocked_user_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, blocked_user_id))'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS feedbacks (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, content TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, handled_at INTEGER, handled_by TEXT)'),
  ]);
  extraTablesReady = true;
}

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.length === 13 && digits.startsWith('86')) digits = digits.slice(2);
  return /^1[3-9][0-9]{9}$/.test(digits) ? digits : '';
}

const te = utf8;
async function hmacHex(keyBytes, msg) {
  return toHex(await hmacRaw(keyBytes, msg));
}

// 腾讯云短信（TC3-HMAC-SHA256），需要 Worker 环境变量：
// TENCENT_SMS_SECRET_ID / TENCENT_SMS_SECRET_KEY / TENCENT_SMS_SDK_APP_ID / TENCENT_SMS_SIGN_NAME / TENCENT_SMS_TEMPLATE_ID
async function sendTencentSms(env, phone, code) {
  const sid = env.TENCENT_SMS_SECRET_ID;
  const skey = env.TENCENT_SMS_SECRET_KEY;
  const appId = env.TENCENT_SMS_SDK_APP_ID;
  const signName = env.TENCENT_SMS_SIGN_NAME;
  const templateId = env.TENCENT_SMS_TEMPLATE_ID;
  if (!sid || !skey || !appId || !signName || !templateId) {
    const err = new Error('SMS_NOT_CONFIGURED');
    err.code = 'not_configured';
    throw err;
  }
  const host = 'sms.tencentcloudapi.com';
  const service = 'sms';
  const action = 'SendSms';
  const version = '2021-01-11';
  const region = 'ap-guangzhou';
  const ts = Math.floor(Date.now() / 1000);
  const date = new Date(ts * 1000).toISOString().slice(0, 10);
  const payload = JSON.stringify({
    PhoneNumberSet: ['+86' + phone],
    SmsSdkAppId: String(appId),
    SignName,
    TemplateId: String(templateId),
    TemplateParamSet: [String(code), '10'],
  });
  const contentType = 'application/json; charset=utf-8';
  const canonicalHeaders = `content-type:${contentType}\nhost:${host}\n`;
  const signedHeaders = 'content-type;host';
  const canonicalRequest = `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${await sha256Hex(payload)}`;
  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = `TC3-HMAC-SHA256\n${ts}\n${credentialScope}\n${await sha256Hex(canonicalRequest)}`;
  const secretDate = await hmacRaw(te.encode('TC3' + skey), date);
  const secretService = await hmacRaw(secretDate, service);
  const secretSigning = await hmacRaw(secretService, credentialScope);
  const signature = await hmacHex(secretSigning, stringToSign);
  const auth = `TC3-HMAC-SHA256 Credential=${sid}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const res = await fetch(`https://${host}`, {
    method: 'POST',
    headers: {
      Authorization: auth,
      'Content-Type': contentType,
      Host: host,
      'X-TC-Action': action,
      'X-TC-Timestamp': String(ts),
      'X-TC-Version': version,
      'X-TC-Region': region,
    },
    body: payload,
  });
  const data = await res.json().catch(() => null);
  const r = data && data.Response;
  if (!res.ok || !r || (r.Error && r.Error.Code)) {
    console.error('[sms]', JSON.stringify(r && r.Error || data).slice(0, 300));
    throw new Error('短信发送失败，稍后再试');
  }
  return true;
}

async function sendSmsCode(env, phone, code) {
  // 仅用于开发/自测：设置 SMS_DEV_CODE 时不下发短信，直接用这个固定验证码（正式环境不要设置）。
  if (env.SMS_DEV_CODE && /^[0-9]{6}$/.test(String(env.SMS_DEV_CODE))) return;
  await sendTencentSms(env, phone, code);
}

async function phoneSendCode(request, env, user) {
  await ensureExtraTables(env);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const phone = normalizePhone(body.phone);
  if (!phone) return json({ error: '请填 11 位手机号' }, 400);
  const purpose = body.purpose === 'bind' ? 'bind' : 'login';
  if (purpose === 'bind' && !user) return unauthorized();
  if (purpose === 'bind') {
    const bound = await env.DB.prepare('SELECT user_id FROM user_phones WHERE phone = ?1').bind(phone).first();
    if (bound && bound.user_id !== user.id) return json({ error: '这个手机号已经绑定了其他账号' }, 409);
  }
  const ipGate = await throttle(env, `sms:ip:${clientIp(request)}`, 10, 3600000);
  if (!ipGate.ok) return tooMany(600);
  const phoneGate = await throttle(env, `sms:phone:${phone}`, 5, 3600000);
  if (!phoneGate.ok) return tooMany(600);
  const now = Date.now();
  const prev = await env.DB.prepare('SELECT created_at FROM phone_codes WHERE phone = ?1 AND purpose = ?2').bind(phone, purpose).first();
  if (prev && now - prev.created_at < 60000) return json({ error: '发送太频繁了，1 分钟后再试' }, 429);
  const code = (env.SMS_DEV_CODE && /^[0-9]{6}$/.test(String(env.SMS_DEV_CODE)))
    ? String(env.SMS_DEV_CODE)
    : String(Math.floor(100000 + Math.random() * 900000));
  try {
    await sendSmsCode(env, phone, code);
  } catch (error) {
    if (error && error.code === 'not_configured') return json({ error: '短信服务还没配置好，先用用户名密码登录', code: 'sms_not_configured' }, 503);
    return json({ error: '短信发送失败，稍后再试' }, 502);
  }
  await env.DB.prepare(
    'INSERT INTO phone_codes (phone, purpose, code, expires_at, attempts, created_at) VALUES (?1, ?2, ?3, ?4, 0, ?5) ON CONFLICT(phone, purpose) DO UPDATE SET code = ?3, expires_at = ?4, attempts = 0, created_at = ?5',
  ).bind(phone, purpose, code, now + 10 * 60000, now).run();
  return json({ ok: true, expiresIn: 600, cooldown: 60 });
}

async function verifyPhoneCode(env, phone, purpose, code) {
  const row = await env.DB.prepare('SELECT * FROM phone_codes WHERE phone = ?1 AND purpose = ?2').bind(phone, purpose).first();
  if (!row) return { error: '先获取验证码' };
  if (row.expires_at < Date.now()) return { error: '验证码过期了，重新获取' };
  if (row.attempts >= 5) return { error: '验证码错太多次了，重新获取' };
  if (String(row.code) !== String(code)) {
    await env.DB.prepare('UPDATE phone_codes SET attempts = attempts + 1 WHERE phone = ?1 AND purpose = ?2').bind(phone, purpose).run();
    return { error: '验证码不对' };
  }
  await env.DB.prepare('DELETE FROM phone_codes WHERE phone = ?1 AND purpose = ?2').bind(phone, purpose).run();
  return { ok: true };
}

async function phoneLogin(request, env) {
  await ensureExtraTables(env);
  const limits = await limitsOf(env);
  const gate = await throttle(env, `login:${clientIp(request)}`, limits.login, LIMIT_WINDOWS.login);
  if (!gate.ok) return tooMany(Math.round(LIMIT_WINDOWS.login / 1000));
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const phone = normalizePhone(body.phone);
  const code = str(body.code, 8).trim();
  if (!phone) return json({ error: '请填 11 位手机号' }, 400);
  if (!/^[0-9]{6}$/.test(code)) return json({ error: '请填 6 位验证码' }, 400);
  const checked = await verifyPhoneCode(env, phone, 'login', code);
  if (checked.error) return json({ error: checked.error }, 400);

  let mapping = await env.DB.prepare('SELECT user_id FROM user_phones WHERE phone = ?1').bind(phone).first();
  let row = mapping ? await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(mapping.user_id).first() : null;
  let recover = '';
  if (!row) {
    // 手机号还没绑定账号：默认自动创建一个新账号（注册方式为邀请码时需要邀请码）。
    const site = await readSettings(env);
    if (site.regMode === 'code') {
      const invite = str(body.code_invite || body.inviteCode || body.invite, 32).trim().toUpperCase();
      if (!site.regCode || invite !== site.regCode.toUpperCase()) return json({ error: '需要邀请码，请填在下方', code: 'invite_required' }, 403);
    }
    const approved = site.regMode === 'review' ? 0 : 1;
    let username = '';
    for (let i = 0; i < 8; i += 1) {
      const suffix = String(Math.floor(10 + Math.random() * 90));
      const candidate = '用户' + phone.slice(-4) + suffix;
      const exists = await env.DB.prepare('SELECT id FROM users WHERE username_lower = ?1').bind(candidate.toLowerCase()).first();
      if (!exists) { username = candidate; break; }
    }
    if (!username) return json({ error: '注册失败，稍后再试' }, 500);
    const id = crypto.randomUUID();
    const salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
    const passHash = await hashPassword(crypto.randomUUID(), salt, ITERATIONS);
    const now = Date.now();
    recover = recoverCode();
    const nick = '用户' + phone.slice(-4);
    await env.DB.prepare(
      `INSERT INTO users (id, username, username_lower, nick, pass_hash, salt, iterations, points, created_at, last_login_at, last_daily, fail_count, last_fail_at, recover, status, approved)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8, ?8, ?9, 0, 0, ?10, 1, ?11)`,
    ).bind(id, username, username.toLowerCase(), nick, passHash, salt, ITERATIONS, now, todayKey(), recover, approved).run();
    await env.DB.prepare('INSERT OR REPLACE INTO user_phones (phone, user_id, created_at) VALUES (?1, ?2, ?3)').bind(phone, id, now).run();
    await award(env, id, POINTS.register, 'register', id);
    await audit(env, request, { id, username }, 'auth.phone.register', phone.slice(-4).padStart(11, '*'));
    row = await env.DB.prepare('SELECT * FROM users WHERE id = ?1').bind(id).first();
    const token = await newSession(env, id, request);
    return json({ token, user: publicUser(row, phone), recover });
  }
  if (row.status === 0) return json({ error: '这个账号被停用了，找管理员问问' }, 403);
  const now = Date.now();
  const day = todayKey();
  let points = row.points;
  if (row.last_daily !== day) {
    await award(env, row.id, POINTS.daily, 'daily', day);
    points += POINTS.daily;
  }
  await env.DB.prepare('UPDATE users SET last_login_at = ?2, fail_count = 0, last_daily = ?3 WHERE id = ?1').bind(row.id, now, day).run();
  const token = await newSession(env, row.id, request);
  await audit(env, request, row, 'auth.phone.login', '');
  return json({ token, user: publicUser({ ...row, points }, phone) });
}

async function phoneBind(request, env, user) {
  await ensureExtraTables(env);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const phone = normalizePhone(body.phone);
  const code = str(body.code, 8).trim();
  if (!phone) return json({ error: '请填 11 位手机号' }, 400);
  const checked = await verifyPhoneCode(env, phone, 'bind', code);
  if (checked.error) return json({ error: checked.error }, 400);
  const other = await env.DB.prepare('SELECT user_id FROM user_phones WHERE phone = ?1').bind(phone).first();
  if (other && other.user_id !== user.id) return json({ error: '这个手机号已经绑定了其他账号' }, 409);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_phones WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('INSERT INTO user_phones (phone, user_id, created_at) VALUES (?1, ?2, ?3)').bind(phone, user.id, now),
  ]);
  await audit(env, request, user, 'auth.phone.bind', phone.slice(-4).padStart(11, '*'));
  return json({ ok: true, phone });
}

async function selfDeleteAccount(request, env, user) {
  await ensureExtraTables(env);
  const body = await request.json().catch(() => null);
  if (!body || String(body.confirm || '').trim() !== '注销') return json({ error: '请输入「注销」确认删除账号' }, 400);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('UPDATE recipes SET deleted = 1, updated_at = ?2 WHERE author_id = ?1').bind(user.id, now),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM points_log WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM user_phones WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM user_blocks WHERE user_id = ?1 OR blocked_user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM content_reports WHERE reporter_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM favorites WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM cook_log WHERE user_id = ?1').bind(user.id),
    env.DB.prepare('DELETE FROM notification_read WHERE user_id = ?1').bind(user.id),
    env.DB.prepare("DELETE FROM notifications WHERE user_id = ?1").bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(user.id),
  ]);
  await audit(env, request, user, 'auth.delete', user.username, '用户自行注销账号，菜谱一并软删');
  return json({ ok: true });
}

// ── UGC 内容治理：举报 / 拉黑 ────────────────────────────
const REPORT_REASONS = ['垃圾广告', '色情低俗', '违法违规', '侵权抄袭', '其他'];

async function reportRecipe(request, env, user, recipeId) {
  await ensureExtraTables(env);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const reason = str(body.reason, 20).trim();
  if (!REPORT_REASONS.includes(reason)) return json({ error: '请选择举报原因' }, 400);
  const detail = str(body.detail, 300).trim();
  const recipe = await env.DB.prepare('SELECT id, author_id, title FROM recipes WHERE id = ?1 AND deleted = 0').bind(recipeId).first();
  if (!recipe) return json({ error: '没有这道菜' }, 404);
  const dup = await env.DB.prepare('SELECT id FROM content_reports WHERE recipe_id = ?1 AND reporter_id = ?2 AND status = 0').bind(recipeId, user.id).first();
  if (dup) return json({ ok: true, duplicate: true });
  await env.DB.prepare(
    'INSERT INTO content_reports (id, recipe_id, reporter_id, target_user_id, reason, detail, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)',
  ).bind('rp_' + crypto.randomUUID(), recipeId, user.id, recipe.author_id || '', reason, detail, Date.now()).run();
  await audit(env, request, user, 'recipe.report', recipe.title || recipeId, reason + (detail ? '：' + detail : ''));
  return json({ ok: true });
}

async function listBlocks(env, user) {
  await ensureExtraTables(env);
  const rows = await env.DB.prepare(
    `SELECT b.blocked_user_id AS userId, u.nick AS nick, u.username AS username, b.created_at AS created_at
     FROM user_blocks b LEFT JOIN users u ON u.id = b.blocked_user_id
     WHERE b.user_id = ?1 ORDER BY b.created_at DESC`,
  ).bind(user.id).all();
  return json({ blocks: rows.results || [] });
}

async function addBlock(request, env, user) {
  await ensureExtraTables(env);
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: '内容不对' }, 400);
  const targetId = str(body.userId, 80).trim();
  if (!targetId) return json({ error: '要说明拉黑谁' }, 400);
  if (targetId === user.id) return json({ error: '不能拉黑自己' }, 400);
  const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?1').bind(targetId).first();
  if (!target) return json({ error: '没有这个用户' }, 404);
  await env.DB.prepare('INSERT OR IGNORE INTO user_blocks (user_id, blocked_user_id, created_at) VALUES (?1, ?2, ?3)').bind(user.id, targetId, Date.now()).run();
  await audit(env, request, user, 'user.block', targetId, '拉黑作者');
  return json({ ok: true });
}

async function removeBlock(env, user, targetId) {
  await ensureExtraTables(env);
  await env.DB.prepare('DELETE FROM user_blocks WHERE user_id = ?1 AND blocked_user_id = ?2').bind(user.id, targetId).run();
  return json({ ok: true });
}

async function adminListReports(env) {
  await ensureExtraTables(env);
  const rows = await env.DB.prepare(
    `SELECT r.id, r.recipe_id AS recipeId, r.reporter_id AS reporterId, r.target_user_id AS targetUserId,
            r.reason, r.detail, r.status, r.created_at AS createdAt, r.handled_at AS handledAt,
            rc.title AS recipeTitle, rc.author_name AS authorName,
            ru.nick AS reporterNick, ru.username AS reporterUsername
     FROM content_reports r
     LEFT JOIN recipes rc ON rc.id = r.recipe_id
     LEFT JOIN users ru ON ru.id = r.reporter_id
     ORDER BY r.status ASC, r.created_at DESC LIMIT 200`,
  ).all();
  const list = rows.results || [];
  return json({ reports: list, pending: list.filter((r) => Number(r.status) === 0).length });
}

async function adminHandleReport(request, env, me, id) {
  await ensureExtraTables(env);
  const body = (await request.json().catch(() => null)) || {};
  const action = body.action === 'dismiss' ? 'dismiss' : 'resolve';
  const report = await env.DB.prepare('SELECT * FROM content_reports WHERE id = ?1').bind(id).first();
  if (!report) return json({ error: '没有这条举报' }, 404);
  const now = Date.now();
  const hide = action === 'resolve' && body.hideRecipe === true;
  const statements = [
    env.DB.prepare('UPDATE content_reports SET status = ?2, handled_at = ?3, handled_by = ?4 WHERE id = ?1').bind(id, action === 'resolve' ? 1 : 2, now, me.id),
  ];
  if (hide) {
    statements.push(env.DB.prepare('UPDATE recipes SET deleted = 1, updated_at = ?2 WHERE id = ?1').bind(report.recipe_id, now));
  }
  await env.DB.batch(statements);
  const recipe = await env.DB.prepare('SELECT title, author_id FROM recipes WHERE id = ?1').bind(report.recipe_id).first();
  if (hide && recipe && recipe.author_id) {
    await notifyUser(env, recipe.author_id, 'account', '菜谱已被隐藏', `你的菜谱「${recipe.title || ''}」因被举报经管理员核实后已隐藏，如有疑问请联系管理员。`);
  }
  await audit(env, request, me, hide ? 'recipe.hide' : (action === 'resolve' ? 'report.resolve' : 'report.dismiss'), (recipe && recipe.title) || report.recipe_id, '处理举报：' + report.reason);
  return json({ ok: true });
}

async function submitFeedback(request, env, user) {
  await ensureExtraTables(env);
  const body = (await request.json().catch(() => null)) || {};
  const content = str(body.content, 2000).trim();
  if (!content) return json({ error: '反馈内容不能为空' }, 400);
  const gate = await throttle(env, `feedback:${user.id}`, 20, 3600000);
  if (!gate.ok) return tooMany(3600);
  const id = `fb_${crypto.randomUUID()}`;
  const now = Date.now();
  await env.DB.prepare('INSERT INTO feedbacks (id, user_id, content, status, created_at) VALUES (?1, ?2, ?3, 0, ?4)')
    .bind(id, user.id, content, now)
    .run();
  await audit(env, request, user, 'feedback.submit', content.slice(0, 40));
  return json({ ok: true, id });
}

async function adminListFeedback(env) {
  await ensureExtraTables(env);
  const rows = await env.DB.prepare(
    `SELECT f.id, f.user_id AS userId, f.content, f.status, f.created_at AS createdAt,
            f.handled_at AS handledAt, u.nick AS userNick, u.username AS username, u.avatar AS avatar
     FROM feedbacks f LEFT JOIN users u ON u.id = f.user_id
     ORDER BY f.status ASC, f.created_at DESC LIMIT 200`,
  ).all();
  return json({ list: rows.results || [] });
}

async function adminHandleFeedback(request, env, me, id) {
  await ensureExtraTables(env);
  const row = await env.DB.prepare('SELECT * FROM feedbacks WHERE id = ?1').bind(id).first();
  if (!row) return json({ error: '没有这条反馈' }, 404);
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM feedbacks WHERE id = ?1').bind(id).run();
    await audit(env, request, me, 'feedback.delete', str(row.content, 40));
    return json({ ok: true });
  }
  const body = (await request.json().catch(() => null)) || {};
  const status = Number(body.status) === 1 ? 1 : 0;
  await env.DB.prepare('UPDATE feedbacks SET status = ?2, handled_at = ?3, handled_by = ?4 WHERE id = ?1')
    .bind(id, status, Date.now(), me.id)
    .run();
  await audit(env, request, me, 'feedback.handle', str(row.content, 40), status === 1 ? '标为已处理' : '恢复未处理');
  return json({ ok: true });
}

const LEGAL_CSS = `body{margin:0;background:#faf5ec;color:#2b211b;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.85}main{max-width:760px;margin:0 auto;padding:32px 20px 60px}h1{font-family:Georgia,"Songti SC",serif;font-size:28px;margin:0 0 6px}h2{font-size:17px;margin:26px 0 8px}p,li{font-size:14px;color:#4a423a}ul{padding-left:20px}.meta{font-size:12px;color:#8a7c72;margin-bottom:24px}a{color:#c05621}.box{background:#fffdf9;border:1px solid #e7dfd3;border-radius:14px;padding:16px 18px;margin:16px 0}footer{margin-top:36px;font-size:12px;color:#8a7c72}`;
const PRIVACY_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>灼记隐私政策</title><style>${LEGAL_CSS}</style></head><body><main>
<h1>灼记隐私政策</h1><div class="meta">更新日期：2026 年 12 月 19 日 · 生效日期：2026 年 12 月 19 日</div>
<div class="box">灼记（以下简称「我们」）是一款用于记录、识别和共享菜谱的应用。我们重视你的个人信息和隐私，本政策说明我们收集哪些信息、如何使用与保存，以及你可以如何管理自己的信息。使用灼记即表示你已阅读并同意本政策。</div>
<h2>一、我们收集的信息</h2><ul>
<li><b>账号信息</b>：用户名、昵称、头像、密码（仅保存加盐哈希，不保存明文）、恢复码；如果你选择绑定手机号，还会保存你的手机号。</li>
<li><b>菜谱与照片</b>：你主动添加或通过 AI 识别整理的菜名、食材、步骤、标签、备注和照片；这些内容会保存在云端并在应用内展示。</li>
<li><b>AI 功能输入</b>：你使用 AI 识别、AI 反推配方、AI 配图时提交的照片、文字或链接，会发送给我们的模型服务提供方处理，用于生成菜谱草稿；我们不会把你的照片用于训练模型。</li>
<li><b>日志与安全信息</b>：为保障账号安全和排查故障，我们会记录必要的操作日志（如登录、注册、识别次数、管理操作）、IP 地址和请求时间。</li>
</ul>
<h2>二、我们如何使用信息</h2><ul><li>提供登录、菜谱保存与同步、搜索、积分与等级、通知与管理功能；</li><li>向你发送短信验证码（仅在绑定手机号或手机号登录时）；</li><li>进行 AI 识别、反推配方与 AI 配图；</li><li>维护内容安全：处理举报、屏蔽违规内容；</li><li>保障服务安全、防止滥用和排查故障。</li></ul>
<h2>三、第三方服务</h2><ul>
<li><b>火山方舟（豆包 / Seedream）</b>：提供 AI 识别、AI 反推与 AI 配图能力，相关输入会传输给该服务用于生成结果。</li>
<li><b>腾讯云短信</b>：在你使用手机号验证码登录或绑定手机号时，用于发送验证码短信，我们会向其提供你的手机号与验证码内容。</li>
<li><b>Cloudflare</b>：提供页面与接口托管、数据库（D1）和对象存储（R2）服务，你的数据存储在其基础设施上。</li>
</ul>
<h2>四、信息的保存与保护</h2><ul>
<li>你的账号和菜谱数据保存在云端数据库中，照片保存在对象存储中；手机 App 可能会在你设备本地缓存这些数据以提升打开速度。</li>
<li>密码使用 PBKDF2-SHA256 加盐哈希保存；登录会话使用随机令牌，服务端只保存令牌哈希。</li>
<li>本地缓存保存在 App 自己的沙盒目录内；卸载 App 时系统会连同这些缓存一起删除。</li>
<li>我们仅在实现本政策所述目的所必需的期限内保留你的信息，法律法规另有规定的除外。</li>
</ul>
<h2>五、你的权利</h2><ul>
<li><b>查看与修改</b>：你可以在「我的 → 个人资料」里修改昵称、头像、称号，并绑定或更换手机号。</li>
<li><b>删除与注销</b>：你可以在「我的 → 设置 → 注销账号」中自行注销账号。注销后，你的账号、菜谱（含照片）、积分、手机号绑定等将被删除或匿名化处理，且无法恢复。</li>
<li><b>撤回与投诉</b>：你可以随时停止使用本服务；如发现违规内容，可在菜谱详情页举报或拉黑作者，也可以联系管理员处理。</li>
</ul>
<h2>六、未成年人保护</h2><p>如你未满 14 周岁，请在监护人同意和指导下使用本服务。如我们发现在未获得监护人同意的情况下收集了未成年人信息，会尽快删除。</p>
<h2>七、AI 生成内容说明</h2><p>灼记的菜谱识别、配方反推和 AI 配图由生成式人工智能辅助生成，结果仅供参考，可能存在不准确或不完整之处，请在烹饪前自行核实食材、过敏原、食品安全和操作步骤。</p>
<h2>八、政策更新</h2><p>本政策可能随功能变化而更新，更新后会在本页面公布并注明日期；重大变化会在 App 内提示。</p>
<h2>九、联系我们</h2><p>如对本政策或个人信息处理有疑问、意见或投诉，可通过邮箱 <a href="mailto:15903986083@163.com">15903986083@163.com</a> 联系我们，我们会在合理时间内回复。</p>
<footer>© 灼记 · 本政策适用于灼记网页端及 iOS / Android 原生 App。</footer>
</main></body></html>`;
const TERMS_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>灼记用户协议</title><style>${LEGAL_CSS}</style></head><body><main>
<h1>灼记用户协议</h1><div class="meta">更新日期：2026 年 12 月 19 日 · 生效日期：2026 年 12 月 19 日</div>
<div class="box">欢迎使用灼记。本协议是你与灼记之间关于使用菜谱记录、AI 识别与共享服务的约定。请仔细阅读；你注册、登录或使用本服务，即视为同意本协议。</div>
<h2>一、服务内容</h2><p>灼记提供菜谱记录、分类搜索、菜谱广场、AI 识别菜谱、抖音图文导入、配料表反推料汁、AI 配图、积分等级与分享等功能。我们可能根据实际情况调整、升级或暂停部分功能，并会提前在 App 内或本页面说明。</p>
<h2>二、账号规则</h2><ul>
<li>你应妥善保管账号、密码、恢复码和绑定手机号；因你主动泄露或保管不善造成的损失由你自行承担。</li>
<li>你可以使用用户名加密码、恢复码或手机号验证码登录；绑定手机号后可使用手机号验证码登录。</li>
<li>你可以在「我的 → 设置 → 注销账号」中注销账号；注销后账号、菜谱与照片、积分等信息将被删除或匿名化且不可恢复。</li>
<li>不得恶意注册、批量注册、出借或买卖账号，不得冒用他人身份。</li>
</ul>
<h2>三、用户内容与内容治理</h2><ul>
<li>你对自己上传的菜谱文字、照片、链接等内容负责，并保证拥有合法权利，不侵犯他人著作权、肖像权、隐私权等合法权益。</li>
<li><b>零容忍规则</b>：禁止发布色情低俗、暴力恐怖、违法犯罪、赌博诈骗、垃圾广告、人身攻击、侵权盗版等违法违规或不良内容。</li>
<li>其他用户可以在菜谱详情页对内容进行<b>举报</b>或<b>拉黑作者</b>；管理员会对举报内容进行核实，并视情况隐藏、删除内容或处理账号。</li>
<li>你同意授予我们在提供本服务所必需的范围内展示、存储和分发你上传内容的非独占许可；你保留对自己内容的权利。</li>
</ul>
<h2>四、AI 生成内容提示</h2><ul>
<li>AI 识别、配方反推和 AI 配图由人工智能生成，可能存在识别错误、遗漏或偏差，仅供参考，不构成专业烹饪、营养或食品安全建议。</li>
<li>请注意食材过敏原、交叉污染、生熟分开和加热熟透等食品安全事项；依据 AI 内容操作的风险由你自行判断和承担。</li>
<li>AI 生成内容会带有相应说明或标识；请勿利用 AI 功能生成违法违规内容。</li>
</ul>
<h2>五、禁止行为</h2><ul><li>不得利用本服务从事任何违反法律法规的活动；</li><li>不得攻击、干扰、爬取或滥用本服务接口，不得绕过限流、额度或权限控制；</li><li>不得上传恶意代码或病毒；不得冒充管理员或他人。</li></ul>
<h2>六、知识产权</h2><p>灼记的界面设计、图标、文字、程序等知识产权归灼记开发者或相关权利人所有。你不得未经许可复制、修改、反编译或用于商业用途。</p>
<h2>七、免责声明与责任限制</h2><ul>
<li>我们会尽力保障服务稳定和数据安全，但因网络故障、第三方服务（如云服务、AI 模型、短信服务）异常、不可抗力等导致的服务中断或数据丢失，我们会尽力恢复，但不承担超出法律允许范围的责任。</li>
<li>菜谱内容由用户或 AI 生成，请自行甄别；因参考菜谱内容进行烹饪、食用所产生的问题，应由你自行判断并承担相应风险。</li>
</ul>
<h2>八、协议变更与终止</h2><p>我们可能根据法律法规或功能变化更新本协议，更新后会在本页面公布并注明日期；重大变更会在 App 内提示。如你不同意变更后的协议，可以停止使用并注销账号。如你严重违反本协议，我们有权限制或终止向你提供服务。</p>
<h2>九、法律适用与争议解决</h2><p>本协议的订立、执行和解释适用中华人民共和国法律。如发生争议，双方应先友好协商；协商不成的，可向有管辖权的法院提起诉讼。</p>
<h2>十、联系我们</h2><p>如对本协议有疑问、意见或投诉，可通过邮箱 <a href="mailto:15903986083@163.com">15903986083@163.com</a> 联系我们。</p>
<footer>© 灼记 · 本协议适用于灼记网页端及 iOS / Android 原生 App。</footer>
</main></body></html>`;

async function handle(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });

    try {
      await ensureExtraTables(env);
      if (path === '/api/health') {
        const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0').first();
        return json({ ok: true, recipes: (row && row.n) || 0, at: Date.now() });
      }

      // 照片公开：<img> 标签带不了 Authorization，key 又不可猜。
      const photoMatch = path.match(/^\/api\/photos\/([^/]+)$/);
      if (photoMatch && request.method === 'GET') return servePhoto(decodeURIComponent(photoMatch[1]), url, env);

      if (path === '/api/auth/mode' && request.method === 'GET') {
        const site = await readSettings(env);
        return json({ mode: site.regMode });
      }
      // 全站界面风格：公开接口，没登录时登录页也要按管理员选的那套来显示。
      if (path === '/api/skin' && request.method === 'GET') {
        const site = await readSettings(env);
        return json({ skin: site.skin, nativeSkin: site.nativeSkin, shareStyle: site.shareStyle });
      }
      if (path === '/api/auth/register' && request.method === 'POST') return register(request, env);
      if (path === '/api/auth/login' && request.method === 'POST') return login(request, env);
      if (path === '/api/auth/recover' && request.method === 'POST') return recover(request, env);

      const user = await currentUser(request, env);

      if (path === '/api/auth/me') {
        if (!user) return unauthorized();
        const phoneRow = await env.DB.prepare('SELECT phone FROM user_phones WHERE user_id = ?1').bind(user.id).first();
        return json({ user: { ...publicUser(user, phoneRow ? phoneRow.phone : ''), phone: phoneRow ? phoneRow.phone : '' }, stats: await stats(env, user) });
      }
      // 手机号验证码登录 / 绑定
      if (path === '/api/auth/phone/send-code' && request.method === 'POST') return phoneSendCode(request, env, user);
      if (path === '/api/auth/phone/login' && request.method === 'POST') return phoneLogin(request, env);
      if (path === '/api/auth/phone/bind' && request.method === 'POST') {
        if (!user) return unauthorized();
        return phoneBind(request, env, user);
      }
      // 账号自助注销
      if (path === '/api/auth/delete' && request.method === 'POST') {
        if (!user) return unauthorized();
        return selfDeleteAccount(request, env, user);
      }
      // UGC：拉黑名单
      if (path === '/api/blocks' && request.method === 'GET') {
        if (!user) return unauthorized();
        return listBlocks(env, user);
      }
      if (path === '/api/blocks' && request.method === 'POST') {
        if (!user) return unauthorized();
        return addBlock(request, env, user);
      }
      const blockMatch = path.match(/^\/api\/blocks\/([^/]+)$/);
      if (blockMatch && request.method === 'DELETE') {
        if (!user) return unauthorized();
        return removeBlock(env, user, decodeURIComponent(blockMatch[1]));
      }
      if (path === '/api/notice' && request.method === 'GET') {
        if (!user) return unauthorized();
        const notice = await currentNotice(env);
        if (!notice) return json({ notice: null });
        // 「每次打开都弹」不受已读记录影响，照发。
        if (notice.once === false) return json({ notice });
        const seen = await env.DB.prepare('SELECT 1 AS ok FROM notification_read WHERE user_id = ?1 AND notification_id = ?2')
          .bind(user.id, notice.id)
          .first();
        return json({ notice: seen ? null : notice });
      }
      if (path === '/api/notice/seen' && request.method === 'POST') {
        if (!user) return unauthorized();
        const body = (await request.json().catch(() => null)) || {};
        const id = str(body.id, 60).trim();
        if (!id) return json({ ok: false }, 400);
        await env.DB.prepare(
          'INSERT INTO notification_read (user_id, notification_id, read_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id, notification_id) DO NOTHING',
        )
          .bind(user.id, id, Date.now())
          .run();
        return json({ ok: true, unread: await unreadCount(env, user) });
      }

      // 意见反馈：用户提交，管理员在后台查看处理。
      if (path === '/api/feedback' && request.method === 'POST') {
        if (!user) return unauthorized();
        return submitFeedback(request, env, user);
      }

      // 通知收件箱：公告 + 只发给自己的账号消息，按时间倒序。
      if (path === '/api/notifications' && request.method === 'GET') {
        if (!user) return unauthorized();
        const rows = await env.DB.prepare(
          `SELECT n.id, n.kind, n.title, n.body, n.created_at,
                  CASE WHEN r.notification_id IS NULL THEN 0 ELSE 1 END AS seen
           FROM notifications n
           LEFT JOIN notification_read r ON r.notification_id = n.id AND r.user_id = ?1
           WHERE (n.user_id = '' OR n.user_id = ?1) AND n.active = 1
           ORDER BY n.created_at DESC LIMIT 60`,
        )
          .bind(user.id)
          .all();
        return json({ list: rows.results || [], unread: await unreadCount(env, user) });
      }
      if (path === '/api/notifications/count' && request.method === 'GET') {
        if (!user) return unauthorized();
        return json({ unread: await unreadCount(env, user) });
      }
      if (path === '/api/notifications/read' && request.method === 'POST') {
        if (!user) return unauthorized();
        const body = (await request.json().catch(() => null)) || {};
        const now = Date.now();
        if (body.all) {
          await env.DB.prepare(
            `INSERT OR IGNORE INTO notification_read (user_id, notification_id, read_at)
             SELECT ?1, n.id, ?2 FROM notifications n
             WHERE (n.user_id = '' OR n.user_id = ?1) AND n.active = 1
               AND NOT EXISTS (SELECT 1 FROM notification_read r WHERE r.user_id = ?1 AND r.notification_id = n.id)`,
          )
            .bind(user.id, now)
            .run();
          return json({ ok: true, unread: 0 });
        }
        const id = str(body.id, 60).trim();
        if (!id) return json({ error: '要说明是哪一条' }, 400);
        const exists = await env.DB.prepare(
          "SELECT 1 AS ok FROM notifications WHERE id = ?1 AND (user_id = '' OR user_id = ?2)",
        )
          .bind(id, user.id)
          .first();
        if (!exists) return json({ error: '没有这条通知' }, 404);
        await env.DB.prepare(
          'INSERT OR IGNORE INTO notification_read (user_id, notification_id, read_at) VALUES (?1, ?2, ?3)',
        )
          .bind(user.id, id, now)
          .run();
        return json({ ok: true, unread: await unreadCount(env, user) });
      }

      if (path === '/api/ai/status' && request.method === 'GET') {
        if (!user) return unauthorized();
        return aiStatus(env, user);
      }
      if (path === '/api/ai/scan' && request.method === 'POST') {
        if (!user) return unauthorized();
        return aiScan(request, env, user);
      }
      if (path === '/api/ai/import' && request.method === 'POST') {
        if (!user) return unauthorized();
        return aiImportDouyin(request, env, user);
      }
      if (path === '/api/ai/formula' && request.method === 'POST') {
        if (!user) return unauthorized();
        return aiFormula(request, env, user);
      }
      if (path === '/api/auth/profile' && request.method === 'POST') {
        if (!user) return unauthorized();
        return updateProfile(request, env, user);
      }
      if (path === '/api/auth/titles' && request.method === 'GET') {
        if (!user) return unauthorized();
        const titles = await listTitles(env);
        return json({ titles: titles.filter((item) => !item.admin_only || user.role === 'admin') });
      }
      if (path === '/api/auth/points' && request.method === 'GET') {
        if (!user) return unauthorized();
        const rows = await env.DB.prepare(
          'SELECT delta, reason, ref_id, created_at FROM points_log WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 100',
        )
          .bind(user.id)
          .all();
        return json({ points: user.points, list: rows.results || [] });
      }
      if (path === '/api/auth/logout' && request.method === 'POST') {
        if (!user) return unauthorized();
        const header = request.headers.get('authorization') || '';
        const token = header.replace(/^Bearer\s+/i, '').trim();
        await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(await sha256(token)).run();
        return json({ ok: true });
      }

      // ── 收藏与「做过」记录（跟账号走）────────────────────
      // 前端每次变动把整份列表 PUT 上来，服务端整体替换；GET 给启动时合并本地缓存用。
      // 整份替换的取舍：两边同时改是后写赢，家里几个人的使用量级下可接受，
      // 比逐条 diff 同步简单得多，也不会漏删。
      if (path === '/api/library/favorites' || path === '/api/library/cooklog') {
        if (!user) return unauthorized();
        const isFav = path.endsWith('/favorites');
        const CAP = isFav ? 2000 : 5000;
        if (request.method === 'GET') {
          const rows = await env.DB.prepare(
            isFav
              ? 'SELECT recipe_id, created_at FROM favorites WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 2000'
              : 'SELECT recipe_id, at FROM cook_log WHERE user_id = ?1 ORDER BY at DESC LIMIT 5000',
          )
            .bind(user.id)
            .all();
          const list = (rows.results || []).map((row) => ({ id: row.recipe_id, at: isFav ? row.created_at : row.at }));
          return json(isFav ? { favorites: list } : { cookLog: list });
        }
        if (request.method === 'PUT') {
          // 固定内部限流（不进管理员那组 limit_*：那是登录/AI 的口径）。
          // 200 次 / 10 分钟对真人点收藏绰绰有余，挡住脚本刷写。
          const gate = await throttle(env, `library:${user.id}`, 200, 600000);
          if (!gate.ok) return tooMany(600);
          const body = await request.json().catch(() => null);
          if (!Array.isArray(body)) return json({ error: '数据格式不对' }, 400);
          if (body.length > CAP) return json({ error: '记录太多了，先清理一下' }, 400);
          const items = [];
          const seen = new Set();
          for (const entry of body) {
            if (!entry || typeof entry.id !== 'string' || !entry.id) continue;
            const id = str(entry.id, 80);
            const at = Number(entry.at) > 0 ? Math.floor(Number(entry.at)) : Date.now();
            // 收藏按菜谱去重；做过记录按 菜谱+时间 去重（同一次不该写两遍）
            const key = isFav ? id : `${id}:${at}`;
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({ id, at });
          }
          const stmts = [env.DB.prepare(isFav ? 'DELETE FROM favorites WHERE user_id = ?1' : 'DELETE FROM cook_log WHERE user_id = ?1').bind(user.id)];
          for (const item of items) {
            stmts.push(
              isFav
                ? env.DB.prepare('INSERT INTO favorites (user_id, recipe_id, created_at) VALUES (?1, ?2, ?3)').bind(user.id, item.id, item.at)
                : env.DB.prepare('INSERT INTO cook_log (id, user_id, recipe_id, at) VALUES (?1, ?2, ?3, ?4)').bind(
                    `cl_${crypto.randomUUID()}`,
                    user.id,
                    item.id,
                    item.at,
                  ),
            );
          }
          // 分片提交：整批 5000 条一次发可能撞 D1 的语句上限，400 条一片稳妥。
          const CHUNK = 400;
          for (let i = 0; i < stmts.length; i += CHUNK) {
            await env.DB.batch(stmts.slice(i, i + CHUNK));
          }
          return json({ ok: true, count: items.length });
        }
      }

      // 首页运营配置：登录即可读，推荐位/活动等。
      if (path === '/api/site/config' && request.method === 'GET') {
        if (!user) return unauthorized();
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'site_config'").first();
        return json({ siteConfig: row ? parse(row.value, {}) : {} });
      }

      if (path.startsWith('/api/admin/')) {
        if (!user) return unauthorized();
        if (!isAdmin(user)) return forbidden();

        if (path === '/api/admin/users' && request.method === 'GET') return adminListUsers(env);
        if (path === '/api/admin/recipes' && request.method === 'GET') return adminListRecipes(env);
        if (path === '/api/admin/overview' && request.method === 'GET') return json(await adminOverview(env));
        if (path === '/api/admin/audit' && request.method === 'GET') return adminAuditList(env);
        if (path === '/api/admin/reports' && request.method === 'GET') return adminListReports(env);
        if (path === '/api/admin/feedback' && request.method === 'GET') return adminListFeedback(env);
        const adminFeedbackMatch = path.match(/^\/api\/admin\/feedback\/([^/]+)$/);
        if (adminFeedbackMatch && (request.method === 'POST' || request.method === 'DELETE')) return adminHandleFeedback(request, env, user, decodeURIComponent(adminFeedbackMatch[1]));
        const adminReportMatch = path.match(/^\/api\/admin\/reports\/([^/]+)$/);
        if (adminReportMatch && request.method === 'POST') return adminHandleReport(request, env, user, decodeURIComponent(adminReportMatch[1]));
        if (path === '/api/admin/ai/quota' && request.method === 'GET') return aiQuota(env);
        if (path === '/api/admin/ai/covers' && request.method === 'GET') return adminAiCovers(env);
        if (path === '/api/admin/ai/covers' && request.method === 'POST') return adminGenerateCover(request, env, user);
        if (path === '/api/admin/settings' && request.method === 'GET') return adminGetSettings(env);
        if (path === '/api/admin/settings' && request.method === 'POST') return adminSetSettings(request, env, user);
        if (path === '/api/admin/site/config' && request.method === 'POST') {
          const body = (await request.json().catch(() => null)) || {};
          // 约定是 { siteConfig: {...} }；也兼容直接甩配置对象的调用，
          // 免得拿错一层就把整份配置存成空对象（这个坑已经踩过一次）。
          const raw = typeof body.siteConfig === 'object' && body.siteConfig ? body.siteConfig : body;
          const cfg = typeof raw === 'object' && raw ? raw : {};

          // 校验推荐位
          const rec = cfg.recommend || {};
          if (rec.title && String(rec.title).length > 40) return json({ error: '推荐位标题不能超过 40 字' }, 400);
          if (rec.text && String(rec.text).length > 200) return json({ error: '推荐位正文不能超过 200 字' }, 400);
          if (rec.actionType === 'url' && rec.actionValue && !/^https?:\/\//.test(String(rec.actionValue))) {
            return json({ error: '推荐位跳转链接必须以 http:// 或 https:// 开头' }, 400);
          }
          if (rec.startAt != null && !Number.isFinite(Number(rec.startAt))) return json({ error: '推荐位生效开始时间必须是数字' }, 400);
          if (rec.endAt != null && !Number.isFinite(Number(rec.endAt))) return json({ error: '推荐位生效结束时间必须是数字' }, 400);

          // 校验活动
          const act = cfg.activity || {};
          if (act.title && String(act.title).length > 40) return json({ error: '活动标题不能超过 40 字' }, 400);
          if (act.text && String(act.text).length > 200) return json({ error: '活动正文不能超过 200 字' }, 400);
          if (act.buttonText && String(act.buttonText).length > 20) return json({ error: '活动按钮文字不能超过 20 字' }, 400);
          if (act.actionType === 'url' && act.actionValue && !/^https?:\/\//.test(String(act.actionValue))) {
            return json({ error: '活动跳转链接必须以 http:// 或 https:// 开头' }, 400);
          }
          if (act.startAt != null && !Number.isFinite(Number(act.startAt))) return json({ error: '活动生效开始时间必须是数字' }, 400);
          if (act.endAt != null && !Number.isFinite(Number(act.endAt))) return json({ error: '活动生效结束时间必须是数字' }, 400);

          // 服务端补版本号和更新时间。
          const now = Date.now();
          const oldRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'site_config'").first();
          let oldVersion = 0;
          try { oldVersion = Number((parse(oldRow && oldRow.value, {}) || {}).version || 0); } catch {}
          // 活动 id 取内容指纹，不用时间戳：
          // 前端靠「id 变了才再弹」——用时间戳的话，只改推荐位、活动一个字没动，
          // 全站也会再看一遍弹窗；反过来改了正文但 id 不变，用户永远看不到新内容。
          const actStart = act.startAt ? Number(act.startAt) : 0;
          const actEnd = act.endAt ? Number(act.endAt) : 0;
          const actKey = [act.title, act.text, act.buttonText, act.actionType, act.actionValue, actStart, actEnd, act.once === false ? 'repeat' : 'once']
            .map((v) => (v == null ? '' : String(v).trim()))
            .join('|');
          let hash = 0x811c9dc5;
          for (let i = 0; i < actKey.length; i += 1) {
            hash ^= actKey.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193) >>> 0;
          }

          const next = {
            ...cfg,
            version: oldVersion + 1,
            updatedAt: now,
            recommend: { ...rec, startAt: rec.startAt ? Number(rec.startAt) : 0, endAt: rec.endAt ? Number(rec.endAt) : 0 },
            activity: {
              ...act,
              id: `act-${hash.toString(36)}`,
              // 老配置没有 once 的按「只显示一次」归一化，别把 undefined 存进库。
              once: act.once !== false,
              startAt: actStart,
              endAt: actEnd,
            },
          };

          await writeSetting(env, 'site_config', JSON.stringify(next));
          limitCache = { at: 0, values: null };
          await audit(env, request, user, 'settings.update', 'site_config', '更新首页运营配置');
          return json({ ok: true, siteConfig: next });
        }
        if (path === '/api/admin/titles' && request.method === 'POST') return adminAddTitle(request, env, user);
        if (path === '/api/admin/notice' && request.method === 'GET') return json({ notice: await currentNotice(env) });
        if (path === '/api/admin/notice' && request.method === 'POST') return adminSendNotice(request, env, user);
        if (path === '/api/admin/notice' && request.method === 'DELETE') return adminClearNotice(request, env, user);

        const adminTitle = path.match(/^\/api\/admin\/titles\/([^/]+)$/);
        if (adminTitle && request.method === 'DELETE') return adminDeleteTitle(request, env, user, decodeURIComponent(adminTitle[1]));

        const adminUser = path.match(/^\/api\/admin\/users\/([^/]+)$/);
        if (adminUser) {
          const id = decodeURIComponent(adminUser[1]);
          if (request.method === 'POST' || request.method === 'PUT') return adminPatchUser(request, env, user, id);
          if (request.method === 'DELETE') return adminDeleteUser(request, env, user, id);
        }

        const adminRecipe = path.match(/^\/api\/admin\/recipes\/([^/]+)$/);
        if (adminRecipe && (request.method === 'POST' || request.method === 'PUT')) {
          return adminFlagRecipe(request, env, user, decodeURIComponent(adminRecipe[1]));
        }
        return json({ error: '没有这个管理接口' }, 404);
      }

      const coverMatch = path.match(/^\/api\/recipes\/([^/]+)\/ai-cover$/);
      if (coverMatch && request.method === 'POST') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        return generateRecipeCover(request, env, user, decodeURIComponent(coverMatch[1]), { admin: false });
      }

      const coverOptMatch = path.match(/^\/api\/recipes\/([^/]+)\/ai-cover\/optimized$/);
      if (coverOptMatch && request.method === 'POST') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        return optimizeRecipeCover(request, env, user, decodeURIComponent(coverOptMatch[1]));
      }

      if (path === '/api/recipes') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        if (request.method === 'GET') return listRecipes(request, env, user);
        if (request.method === 'POST' || request.method === 'PUT') return saveRecipe(request, env, user);
      }

      const reportMatch = path.match(/^\/api\/recipes\/([^/]+)\/report$/);
      if (reportMatch && request.method === 'POST') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        return reportRecipe(request, env, user, decodeURIComponent(reportMatch[1]));
      }

      const recipeMatch = path.match(/^\/api\/recipes\/([^/]+)$/);
      if (recipeMatch) {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        const id = decodeURIComponent(recipeMatch[1]);
        if (request.method === 'GET') {
          const row = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1 AND deleted = 0').bind(id).first();
          if (!row) return json({ error: '没有这道菜' }, 404);
          return json({ recipe: toRecipe(row) });
        }
        if (request.method === 'POST' || request.method === 'PUT') return saveRecipe(request, env, user, id);
        if (request.method === 'DELETE') return deleteRecipe(request, env, user, id);
      }

      if (path === '/api/photos' && request.method === 'POST') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        return uploadPhoto(request, env, user);
      }

      return json({ error: '没有这个接口' }, 404);
    } catch (error) {
      // 详细报错只进日志：D1 的异常会带表名和 SQL 片段，不能回给前端。
      console.error('[api]', request.method, url.pathname, (error && (error.stack || error.message)) || error);
      return json({ error: '服务器开小差了，稍后再试' }, 500);
    }
}

// ── 页面 ──────────────────────────────────────────────
// 页面文件和接口同一个 Worker：app.aiyz.cloud 直接出 dist 里的东西，
// /api/* 还是走后面的接口逻辑。这样家里人不用再碰 github.io。
const SITE_HOSTS = new Set(['app.aiyz.cloud']);

function siteResponse(request, url) {
  let key = url.pathname;
  if (key === '/' || key === '') key = '/index.html';
  if (key === '/privacy.html' || key === '/terms.html') {
    const body = key === '/privacy.html' ? PRIVACY_HTML : TERMS_HTML;
    return new Response(request.method === 'HEAD' ? null : body, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
    });
  }
  let file = SITE[key];
  if (!file) {
    // 带后缀的当真是找不到；其余（比如 /recipes/xxx）回到首页
    if (/\.[a-z0-9]+$/i.test(key)) return new Response('Not found', { status: 404 });
    key = '/index.html';
    file = SITE[key];
  }
  const [type, body, isBase64] = file;
  // 图片是按 base64 打的包，出站前解回二进制。
  const payload = isBase64
    ? Uint8Array.from(atob(body), (char) => char.charCodeAt(0))
    : body;
  // 资源文件名不带指纹，靠 index.html 里的 ?v= 打缓存；所以 index 必须每次回来问。
  const cache = key === '/index.html' ? 'no-cache' : 'public, max-age=604800';
  const etag = `"${SITE_VERSION}-${key}"`;
  const headers = {
    'content-type': type,
    'cache-control': cache,
    etag,
    'x-site-version': SITE_VERSION,
    ...SECURITY_HEADERS,
  };
  // Service Worker 要能在根作用域接管整站。
  if (key === '/sw.js') headers['service-worker-allowed'] = '/';
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : payload, { status: 200, headers });
}

// ── 安装包下载镜像 ──────────────────────────────────────────
// GitHub 的 Release 链接在国内经常被拦或重置；这里由 Worker 从 GitHub 取包再回给浏览器，
// 用户只需要访问 app.aiyz.cloud/download/...。
const GH_RELEASE = 'https://github.com/Dream-886/recipes/releases/download';
function downloadProxy(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  let target = null;
  let fallback = null;
  let filename = '';
  if (url.pathname === '/download/android-latest.apk') {
    target = `${GH_RELEASE}/android-native-test/ZhuojiNative-android.apk`;
    fallback = `${GH_RELEASE}/android-native-test/ZhuojiNative-android-debug.apk`;
    filename = 'ZhuojiNative-android-latest.apk';
  } else if (url.pathname === '/download/ios-latest.ipa') {
    target = `${GH_RELEASE}/ios-native-test/ZhuojiNative-unsigned.ipa`;
    filename = 'ZhuojiNative-ios-latest.ipa';
  } else if (url.pathname.startsWith('/download/android/')) {
    const name = decodeURIComponent(url.pathname.slice('/download/android/'.length));
    if (!/^ZhuojiNative-[A-Za-z0-9._-]+\.apk$/.test(name)) return new Response('Not found', { status: 404 });
    target = `${GH_RELEASE}/android-native-test/${name}`;
    filename = name;
  } else if (url.pathname.startsWith('/download/ios/')) {
    const name = decodeURIComponent(url.pathname.slice('/download/ios/'.length));
    if (!/^ZhuojiNative-[A-Za-z0-9._-]+\.ipa$/.test(name)) return new Response('Not found', { status: 404 });
    target = `${GH_RELEASE}/ios-native-test/${name}`;
    filename = name;
  }
  if (!target) return null;
  return (async () => {
    try {
      const fetchUpstream = (u) => fetch(u, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'user-agent': 'Zhuoji-Download-Mirror/1.0', accept: '*/*' },
      });
      let upstream = await fetchUpstream(target);
      if (!upstream.ok && fallback) upstream = await fetchUpstream(fallback);
      if (!upstream.ok) {
        return new Response(`安装包暂时取不到（上游 ${upstream.status}），稍后再试`, {
          status: 502,
          headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      const headers = new Headers();
      const isApk = filename.toLowerCase().endsWith('.apk');
      headers.set('content-type', isApk ? 'application/vnd.android.package-archive' : 'application/octet-stream');
      headers.set('content-disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
      headers.set('cache-control', 'public, max-age=600');
      headers.set('x-content-type-options', 'nosniff');
      const len = upstream.headers.get('content-length');
      if (len) headers.set('content-length', len);
      return new Response(request.method === 'HEAD' ? null : upstream.body, { status: 200, headers });
    } catch (e) {
      return new Response('安装包暂时取不到，稍后再试', {
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
  })();
}

export default {
  async fetch(request, env) {
    const siteUrl = new URL(request.url);
    const dl = downloadProxy(request, siteUrl);
    if (dl) return dl;
    if (SITE_HOSTS.has(siteUrl.hostname) && !siteUrl.pathname.startsWith('/api/')) {
      return siteResponse(request, siteUrl);
    }
    const response = await handle(request, env);
    const headers = new Headers(response.headers);
    const origin = request.headers.get('origin') || '';

    // 预检请求直接返回
    if (request.method === 'OPTIONS') {
      headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
      headers.set('access-control-allow-headers', 'content-type, authorization');
      headers.set('access-control-max-age', '86400');
      if (ALLOWED_ORIGINS.has(origin)) {
        headers.set('access-control-allow-origin', origin);
        headers.set('access-control-allow-credentials', 'true');
      }
      return new Response(null, { status: 204, headers });
    }

    headers.set('vary', 'origin');
    if (ALLOWED_ORIGINS.has(origin)) {
      headers.set('access-control-allow-origin', origin);
      headers.set('access-control-allow-credentials', 'true');
    }
    return new Response(response.body, { status: response.status, headers });
  },
};
