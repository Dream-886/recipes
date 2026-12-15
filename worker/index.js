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

const publicUser = (row) => ({
  id: row.id,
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

async function readSettings(env) {
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const row of rows.results || []) map[row.key] = row.value;
  return {
    regMode: ['open', 'code', 'review'].includes(map.reg_mode) ? map.reg_mode : 'open',
    regCode: map.reg_code || '',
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

async function recordAiUsage(env, user, usage) {
  if (!usage) return;
  const prompt = Number(usage.prompt_tokens || 0);
  const completion = Number(usage.completion_tokens || 0);
  const total = Number(usage.total_tokens || prompt + completion);
  if (!prompt && !completion && !total) return;
  try {
    await env.DB.prepare(
      'INSERT INTO ai_usage (id, user_id, model, prompt_tokens, completion_tokens, total_tokens, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
    )
      .bind(crypto.randomUUID(), user.id, ARK_MODEL, prompt, completion, total, Date.now())
      .run();
  } catch (error) {
    // 记账失败不能连带识别失败，吞掉就是了。
  }
}

async function usageSince(env, since) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS calls,
            COALESCE(SUM(prompt_tokens), 0) AS prompt,
            COALESCE(SUM(completion_tokens), 0) AS completion,
            COALESCE(SUM(total_tokens), 0) AS total
     FROM ai_usage WHERE created_at >= ?1`,
  )
    .bind(since)
    .first();
  const n = (value) => Number(value || 0);
  return { calls: n(row && row.calls), prompt: n(row && row.prompt), completion: n(row && row.completion), total: n(row && row.total) };
}

// 方舟每个模型给 50 万 token 免费额度，控制台「开通管理」能看剩多少。
// 接口层拿不到这个数，所以由管理员在设置里写一条基线；之后每次识别从里面扣。
async function readAiBaseline(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'ai_baseline'").first();
    const parsed = row ? JSON.parse(row.value) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    return {};
  }
}

async function aiQuota(env) {
  const now = Date.now();
  const local = new Date(now + BEIJING_OFFSET);
  // 「本月」「今天」都按北京时间算，不然月初那八小时会算错。
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - BEIJING_OFFSET;
  const monthStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - BEIJING_OFFSET;

  const [today, month, recentRows] = await Promise.all([
    usageSince(env, dayStart),
    usageSince(env, monthStart),
    env.DB.prepare(
      'SELECT prompt_tokens, completion_tokens, total_tokens, created_at FROM ai_usage ORDER BY created_at DESC LIMIT 10',
    ).all(),
  ]);
  const recent = (recentRows.results || []).map((row) => ({
    at: Number(row.created_at || 0),
    prompt: Number(row.prompt_tokens || 0),
    completion: Number(row.completion_tokens || 0),
    total: Number(row.total_tokens || 0),
  }));
  const limits = await limitsOf(env);

  const baseline = await readAiBaseline(env);
  const allRow = await usageSince(env, 0);
  const freeTotal = Number(baseline.freeTotal || 0);
  const freeUsedAt = Number(baseline.freeUsed || 0);
  const freeUsed = freeUsedAt + allRow.total;
  const free = freeTotal
    ? { total: freeTotal, used: freeUsed, remaining: Math.max(0, freeTotal - freeUsed), at: Number(baseline.at || 0) }
    : null;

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
    baseline,
    free,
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
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ?1 AND created_at >= ?2')
        .bind(user.id, dayStart)
        .first();
      usedToday = Number((row && row.n) || 0);
    } catch (error) {
      // 数不出来就当没用过，别把状态接口弄成 500。
    }
  }
  return json({
    enabled: true,
    model: ARK_MODEL,
    dailyLimit,
    usedToday,
    remaining: dailyLimit > 0 ? Math.max(0, dailyLimit - usedToday) : null,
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
    usageSince(env, dayStart),
    usageSince(env, monthStart),
    env.DB.prepare('SELECT created_at FROM ai_usage WHERE created_at >= ?1').bind(weekStart).all(),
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
    `SELECT id, title, author_name, author_id, updated_at, deleted, json_array_length(image_ids) AS imgs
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
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  authorId: row.author_id || '',
  authorName: row.author_name || '',
  fromId: row.from_id || '',
  fromName: row.from_name || '',
});

async function listRecipes(request, env) {
  const url = new URL(request.url);
  const since = Number(url.searchParams.get('since') || 0) || 0;
  const rows = since
    ? await env.DB.prepare('SELECT * FROM recipes WHERE deleted = 0 AND updated_at > ?1 ORDER BY updated_at DESC LIMIT 500')
        .bind(since)
        .all()
    : await env.DB.prepare('SELECT * FROM recipes WHERE deleted = 0 ORDER BY updated_at DESC LIMIT 500').all();
  return json({ recipes: (rows.results || []).map(toRecipe) });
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
  const imageIds = Array.isArray(body.imageIds) ? body.imageIds.slice(0, 12) : [];
  const steps = Array.isArray(body.steps) ? body.steps : [];
  // 从菜谱广场「添加到我的菜谱库」是复制，不是原创，所以不给积分。
  const isCopy = Boolean(body.copyOf);
  const fromId = isCopy ? str(body.copyOf, 80) : str(body.fromId, 80);
  const fromName = isCopy ? str(body.fromName, 40) : str(body.fromName, 40);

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
  const variant = url.searchParams.get('k') === 'thumb' ? 'thumb' : 'full';
  // 照片按 key+variant 是不可变的，放进 Cloudflare 边缘缓存：
  // 否则每张图都要回源 Worker、从 D1 读切片再拼一遍，国内看一张要慢好几百毫秒。
  const cacheKey = new Request(`${url.origin}/api/photos/${encodeURIComponent(key)}?k=${variant}`, { method: 'GET' });
  const edge = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  if (edge) {
    const hit = await edge.match(cacheKey).catch(() => null);
    if (hit) return hit;
  }
  const meta = await env.DB.prepare('SELECT type, size FROM photo_meta WHERE key = ?1 AND variant = ?2')
    .bind(key, variant)
    .first();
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

  const response = new Response(out, {
    headers: {
      'content-type': meta.type || 'image/jpeg',
      'content-length': String(size),
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${key}-${variant}-${size}"`,
    },
  });
  if (edge) {
    try {
      await edge.put(cacheKey, response.clone());
    } catch {}
  }
  return response;
}

// ── 路由 ──────────────────────────────────────────────

async function handle(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204 });

    try {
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
      if (path === '/api/auth/register' && request.method === 'POST') return register(request, env);
      if (path === '/api/auth/login' && request.method === 'POST') return login(request, env);
      if (path === '/api/auth/recover' && request.method === 'POST') return recover(request, env);

      const user = await currentUser(request, env);

      if (path === '/api/auth/me') {
        if (!user) return unauthorized();
        return json({ user: publicUser(user), stats: await stats(env, user) });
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
        if (path === '/api/admin/ai/quota' && request.method === 'GET') return aiQuota(env);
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

      if (path === '/api/recipes') {
        if (!user) return unauthorized();
        const gate = pendingGate(user);
        if (gate) return gate;
        if (request.method === 'GET') return listRecipes(request, env);
        if (request.method === 'POST' || request.method === 'PUT') return saveRecipe(request, env, user);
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

export default {
  async fetch(request, env) {
    const siteUrl = new URL(request.url);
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
