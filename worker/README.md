# 灼记后端（Cloudflare Worker + D1）

页面也由这个 Worker 出（`https://app.aiyz.cloud`）：`worker/site.js` 里带着构建好的
`index.html / app.js / app.css / icon.svg / manifest`，域名一开就是 App，不用碰
`github.io`（那个域名在国内经常白屏）。GitHub Pages 留作镜像。

数据和账号都在 Cloudflare：

- 文字 → D1 的 `recipes` / `users` / `sessions` 等表
- 照片 → D1 的 `photo_meta` + `photo_chunks`（按 200KB 切片，绕开 D1 单行 1MB 上限）
- 地址 → `https://api.aiyz.cloud`（Worker 绑在自有域名上）

绑定的 D1：`recipes-db`（id `775d6f1b-ff7c-4942-b886-8ca4f9f9d3fc`），Worker 名 `recipes-api`。

## 为什么不用默认的 `*.workers.dev`

那个域名在国内被 DNS 污染（解析到 `28.0.4.239` 这类黑洞 IP，换真实 IP 后 TLS 也会被重置），
手机直接连不上。所以 Worker 挂在自己的域名下面。`api.cloudflare.com` 在国内是通的，
被墙的只是 workers.dev 这个给免费 Worker 用的默认域名。

## 访问规则（以代码为准）

**不需要登录**

- `GET /api/health`
- `GET /api/auth/mode`（注册模式）
- `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/recover`
- `GET /api/photos/:key`（`<img>` 带不了 Authorization，靠 key 不可猜）

**需要登录（Bearer token）**：其余全部接口。
`approved = 0`（等审核）的账号能登录、能看公告，但读写菜谱一律 403（`pendingGate`）。

**需要管理员（`role = 'admin'`）**：`/api/admin/*` 全部接口。路由入口统一校验，
不是靠前端藏按钮。

**只能动自己的东西**：修改/删除菜谱要 `author_id = 当前用户`；没有作者的旧菜谱
谁改谁认领（`author_id` 为空时允许写入）。

## 认证与会话

- 注册/登录成功发一个 32 字节随机 token（`crypto.getRandomValues`），90 天有效。
- 库里只存 `sha256(token)`（`sessions.token_hash`），明文 token 不落库。
- 密码 PBKDF2-SHA256，每人独立盐，60000 次迭代。
- 退出登录删当前会话；改密码、停用、删号会清掉该用户全部会话。
- 登录失败「同一账号 15 分钟内错 10 次锁 15 分钟」（`users.fail_count`）。
- 注册时发 6 位恢复码（crypto 随机）；`/api/auth/recover` 用它重置密码，
  **用一次就换新码**，并踢掉所有旧会话。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 存活检查，返回菜谱条数 |
| GET | `/api/auth/mode` | 当前注册模式（open / code / review） |
| POST | `/api/auth/register` | 注册，返回 token + user + 恢复码 |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/recover` | 用户名 + 恢复码 + 新密码，返回新 token 和新恢复码 |
| GET | `/api/auth/me` | 当前用户和统计 |
| POST | `/api/auth/profile` | 改昵称 / 头像 / 称号 |
| GET | `/api/auth/titles` | 可选称号 |
| GET | `/api/auth/points` | 积分明细 |
| POST | `/api/auth/logout` | 退出，删当前会话 |
| GET | `/api/notice` | 最新一条还没看过的全员公告（弹窗用） |
| POST | `/api/notice/seen` | 标记公告已读 |
| GET | `/api/notifications` | 通知收件箱（最近 60 条 + 未读数） |
| GET | `/api/notifications/count` | 只取未读数 |
| POST | `/api/notifications/read` | 标已读：`{id}` 或 `{all:true}` |
| GET | `/api/ai/status` | AI 识别是否可用 |
| POST | `/api/ai/scan` | 图片识别成菜谱（每天每人 30 次） |
| GET | `/api/recipes` | 全部菜谱（`?since=时间戳` 增量） |
| GET | `/api/recipes/:id` | 单条 |
| POST/PUT | `/api/recipes[/:id]` | 新增或覆盖，body 是前端那份菜谱对象 |
| DELETE | `/api/recipes/:id` | 软删除（`deleted=1`） |
| POST | `/api/photos[?key=&k=thumb]` | 上传图片，body 是原始二进制 |
| GET | `/api/photos/:key[?k=thumb]` | 取图片，一年不可变缓存 |
| GET | `/api/admin/overview` | 用户 / 菜谱 / 照片总数 |
| GET | `/api/admin/users` | 用户列表（最近 200） |
| POST/PUT | `/api/admin/users/:id` | 改用户：状态、角色、审核、昵称、用户名、密码、头像、积分、称号 |
| DELETE | `/api/admin/users/:id` | 删号（菜谱一起软删） |
| GET | `/api/admin/recipes` | 菜谱列表（最近 300） |
| POST/PUT | `/api/admin/recipes/:id` | 隐藏 / 恢复菜谱 |
| GET | `/api/admin/audit` | 审计日志（最近 200，只读） |
| GET | `/api/admin/ai/quota` | 豆包额度：真实余额（要 AK/SK）+ 本站本月/今日用量 |
| GET | `/api/admin/settings` | 注册模式、邀请码、称号 |
| POST | `/api/admin/settings` | 同上，写入 |
| POST | `/api/admin/titles` | 新增称号 |
| DELETE | `/api/admin/titles/:id` | 删称号（戴着的自动清空） |
| GET | `/api/admin/notice` | 当前公告 |
| POST | `/api/admin/notice` | 发公告（人人可见，打开应用弹一次） |
| DELETE | `/api/admin/notice` | 撤回公告 |

大图和缩略图共用一个 `key`，靠 `?k=thumb` 区分，所以菜谱里只存一个地址。

## 豆包额度

管理面板「AI 与额度 → 豆包额度」显示两样东西：

- **真实余额**：火山引擎账单接口 `QueryBalanceAcct`（`billing.volcengineapi.com`，
  服务 `billing`，区域 `cn-north-1`，版本 `2022-01-01`）。方舟的 API Key 查不了余额，
  必须另外配一对账号级 **AK/SK**，只给账单只读权限就够。签名是火山自家的 HMAC-SHA256，
  Worker 里用 WebCrypto 现算。密钥作为 Worker secret 存在 `VOLC_AK` / `VOLC_SK`，
  不落库、不回传前端（只回 `AKLT****mMTE` 这种掩码）。
- **本站用量**：每次识别成功后，把方舟返回的 `usage.prompt_tokens` /
  `completion_tokens` / `total_tokens` 写进 `ai_usage` 表，按北京时间算「今天」「本月」。
  记账失败不会让识别失败。

没配 AK/SK 时接口照常返回，只是 `configured=false`、`balance=null`，前端显示一行说明。

**免费额度**：方舟给每个模型 50 万 token 的免费推理额度，这个数在控制台「开通管理」里，
OpenAPI 拿不到。所以由管理员把控制台那一刻的余量写成一条基线（`settings` 表的 `ai_baseline`，
含 `freeTotal` 总量、`freeUsed` 已用、以及历史调用次数与 token），之后每次识别的用量从基线里扣，
接口返回的 `free.remaining` 就是当前剩余。基线之前的调用不逐条记录，只在总数里体现。

## 限流

用 D1 的 `rate_limits` 表按时间片计数，过期行顺手清掉。
**次数由管理员在「管理员设置 → 设置 → 频率限制」里改**，存 `settings` 表的 `limit_*` 键，
`0` 表示不限；窗口固定，不开放修改。改完本进程立刻生效，其它 Worker 实例最多晚一分钟。

| 场景 | 默认值 | 窗口 | 键 |
| --- | --- | --- | --- |
| 注册 | 10 | 每小时 / 每个 IP | `limit_register` |
| 登录 | 30 | 每 10 分钟 / 每个 IP | `limit_login` |
| 恢复码 | 8 | 每小时 / 每个账号 | `limit_recover` |
| AI 识别 | 30 | 每天 / 每人 | `limit_ai` |
| 照片上传 | 120 | 每小时 / 每人 | `limit_photo` |

上限本身也有硬顶（注册/登录/恢复码 1000、AI 500、照片 5000），防止填出离谱的值。
账号级「密码错 10 次锁 15 分钟」是独立的，不受这里控制。

超限返回 429，body 形如 `{error:"操作太频繁了，歇一会儿再试", code:"rate"}`，带 `Retry-After`。

## 审计日志

`audit_log` 只写不改：代码里没有修改和删除它的接口。除了管理员的动作
（改用户、删用户、隐藏菜谱、发公告、改设置、称号增删），**用户自己的动作也记**：
注册、登录、恢复码重设密码、拍照识别（带 token 数）、新加/编辑/收藏/删除菜谱。
每条含操作者、目标、摘要、IP、时间。管理面板的「日志」页读的就是它，可以按
「全部 / 管理员 / 用户」筛。

## CORS

只对白名单内的 Origin 回 `Access-Control-Allow-Origin`（当前为
`https://dream-886.github.io` 和本地调试的 `localhost/127.0.0.1:8210`），
其余 Origin 拿不到 CORS 头。没有 `allow-credentials`：凭证走 `Authorization` 头，
不依赖 Cookie，因此没有 CSRF 面。

## 错误格式

统一 `{ error: "人话说明" }`，部分接口带 `code`（`rate` / `expired` / `quota` / `timeout` / `network`）。
5xx 只回「服务器开小差了，稍后再试」，详细异常只进 Worker 日志。

## 表结构

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL, username_lower TEXT NOT NULL UNIQUE,
  nick TEXT NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL,
  iterations INTEGER NOT NULL DEFAULT 60000, points INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, last_login_at INTEGER NOT NULL DEFAULT 0,
  last_daily TEXT NOT NULL DEFAULT '', fail_count INTEGER NOT NULL DEFAULT 0,
  last_fail_at INTEGER NOT NULL DEFAULT 0, recover TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 1, avatar TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user', approved INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL DEFAULT ''
);

CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '', prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0, total_tokens INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  ua TEXT NOT NULL DEFAULT ''
);

CREATE TABLE recipes (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  ingredients TEXT NOT NULL DEFAULT '[]', steps TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '',
  servings TEXT NOT NULL DEFAULT '', time TEXT NOT NULL DEFAULT '',
  image_ids TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  contributor TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0,
  author_id TEXT NOT NULL DEFAULT '', author_name TEXT NOT NULL DEFAULT '',
  from_id TEXT NOT NULL DEFAULT '', from_name TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_recipes_updated ON recipes (updated_at DESC);

CREATE TABLE photo_meta (
  key TEXT NOT NULL, variant TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'image/jpeg',
  size INTEGER NOT NULL DEFAULT 0, chunks INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL, PRIMARY KEY (key, variant)
);
CREATE TABLE photo_chunks (
  key TEXT NOT NULL, variant TEXT NOT NULL, idx INTEGER NOT NULL,
  data BLOB NOT NULL, PRIMARY KEY (key, variant, idx)
);

CREATE TABLE points_log (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, delta INTEGER NOT NULL,
  reason TEXT NOT NULL, ref_id TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '');
CREATE TABLE titles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  admin_only INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);

-- 通知：公告（user_id 为空）和只发给某个人的账号消息共用一张表
CREATE TABLE notifications (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'notice',
  title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
  user_id TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE notification_read (
  user_id TEXT NOT NULL, notification_id TEXT NOT NULL, read_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, notification_id)
);

-- 限流计数：key = 桶:时间片，过期行会被顺手清掉
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY, bucket TEXT NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL
);

-- 审计：只写不改
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '', action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
```

旧表 `notices` / `notice_seen` 是通知中心上线前的结构，数据已迁到
`notifications` / `notification_read`，新代码不再读写它们，确认无回滚需求后可以删。

## 部署

这台机器没有 npm，装不了 wrangler，所以走 REST 接口直传（脚本在本地，不进仓库）：

```bash
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$AID/workers/scripts/recipes-api" \
  -H "Authorization: Bearer $TOKEN" \
  -F "metadata=@metadata.json;type=application/json" \
  -F "index.js=@index.js;type=application/javascript+module"
```

`metadata.json` 里声明 D1 绑定：

```json
{"main_module":"index.js","compatibility_date":"2026-12-01",
 "bindings":[{"type":"d1","name":"DB","id":"<D1 数据库 id>"}]}
```

改表结构时用 Cloudflare 控制台的 D1 查询执行 SQL；没有 migration 工具，
建表语句以本文档为准，改完顺手更新这里。

## 更新页面（别只更 GitHub Pages）

页面是打包进 Worker 的，只推 GitHub 只会更新镜像：

```sh
cd web && node build.mjs          # 出 dist
node ../worker/build-site.mjs     # 把 dist 打进 worker/site.js（生成物，不进仓库）
```

然后用部署脚本把 `worker/index.js` + `worker/site.js` 一起 PUT 到 `workers/scripts/recipes-api`
（`metadata.main_module = index.js`，两个文件都按模块上传），自定义域名 `app.aiyz.cloud`
已经绑好，不用再动 DNS。
