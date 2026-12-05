# 菜谱库后端（Cloudflare Worker + D1）

前端还是 GitHub Pages 上的静态站点，数据搬到 Cloudflare：

- 文字 → D1 的 `recipes` 表
- 照片 → D1 的 `photo_meta` + `photo_chunks`（按 200KB 切片，绕开 D1 单行 1MB 上限）
- 地址 → `https://api.aiyz.cloud`（Worker 绑在自有域名上）

## 为什么不用默认的 `*.workers.dev`

那个域名在国内被 DNS 污染（解析到 `28.0.4.239` 这类黑洞 IP，换真实 IP 后 TLS 也会被重置），
手机直接连不上。所以 Worker 挂在自己的域名下面。`api.cloudflare.com` 在国内是通的，
被墙的只是 workers.dev 这个给免费 Worker 用的默认域名。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 存活检查，返回菜谱条数 |
| GET | `/api/recipes` | 全部菜谱（`?since=时间戳` 可增量） |
| GET | `/api/recipes/:id` | 单条 |
| POST/PUT | `/api/recipes[/:id]` | 新增或覆盖，body 就是前端那份菜谱对象 |
| DELETE | `/api/recipes/:id` | 软删除（`deleted=1`） |
| POST | `/api/photos[?key=&k=thumb]` | 上传图片，body 是原始二进制 |
| GET | `/api/photos/:key[?k=thumb]` | 取图片，带一年不可变缓存 |

大图和缩略图共用一个 `key`，靠 `?k=thumb` 区分，所以菜谱里只存一个地址。

## 表结构

```sql
CREATE TABLE recipes (
  id TEXT PRIMARY KEY, title TEXT NOT NULL,
  ingredients TEXT NOT NULL DEFAULT '[]', steps TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '',
  servings TEXT NOT NULL DEFAULT '', time TEXT NOT NULL DEFAULT '',
  image_ids TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  contributor TEXT NOT NULL DEFAULT '', deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE photo_meta (
  key TEXT NOT NULL, variant TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'image/jpeg',
  size INTEGER NOT NULL DEFAULT 0, chunks INTEGER NOT NULL DEFAULT 1,
  created INTEGER NOT NULL, PRIMARY KEY (key, variant)
);
CREATE TABLE photo_chunks (
  key TEXT NOT NULL, variant TEXT NOT NULL, idx INTEGER NOT NULL,
  data BLOB NOT NULL, PRIMARY KEY (key, variant, idx)
);
CREATE INDEX idx_recipes_updated ON recipes (updated_at DESC);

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
```

> 通知中心：`/api/notifications` 是收件箱，`/api/notifications/count` 只取未读数，
> `/api/notifications/read` 支持单条（`{id}`）和全部（`{all:true}`）。
> 公告仍走 `/api/notice`：只返回「最新一条还没看过的全员公告」，用来弹窗。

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

## 写入口径

公开可写：谁打开这个库都能加菜谱，这是需求本身决定的。防滥用的手段是请求体上限
（图片 4MB）和软删除（删掉的只是标记，能捞回来）。以后要收紧再加编辑码。
