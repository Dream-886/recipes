# 灼记 · Recipe Book

一家人共用的菜谱 App：拍照识别菜谱、按菜名/食材/做法搜索、计时、份量换算、分享长图。
数据存在云端，换手机、换浏览器登录同一个账号就能看到同一份菜谱。

- 网页 / PWA：<https://dream-886.github.io/recipes/>
- 后端 API：<https://api.aiyz.cloud>（Cloudflare Worker + D1，源码在 `worker/`，接口和表结构见 [worker/README.md](worker/README.md)）

## 现在有什么

- **账号**：注册 / 登录 / 记住登录；强密码（PBKDF2-SHA256 加盐）；忘记密码用注册时发的 6 位恢复码重设；注册可设「开放 / 邀请码 / 管理员审核」。
- **拍照识别**：拍照或相册选图，交给豆包视觉模型（火山方舟）识别成菜谱草稿；识别失败会区分「额度用完」「超时」「连不上」。
- **菜谱**：新增、编辑、删除（只有作者能改删）；按菜名、食材、做法搜索；标签筛选；收藏与最近查看；份量换算；步骤计时；分享长图。
- **广场**：别人加的菜能看、能一键收进自己的库（复制不重复计分）。
- **我的**：资料与头像、积分等级、通知收件箱（公告 / 账号消息）、设置（布局、配色、刷新数据）。
- **管理员**：用户管理（停用、审核、改角色、重置密码、改积分）、菜谱隐藏/恢复、注册模式与邀请码、称号、公告、审计日志。
- **外观**：暖纸、藏青、墨绿、紫檀四套配色；列表 / 图文两种布局；深色跟随系统；iOS 液态玻璃底栏。

## 数据在哪

- 账号、菜谱、照片、积分、通知、审计日志都在 Cloudflare D1（照片按 200KB 切片存表里）。
- 浏览器本地仍留一份 IndexedDB 兜底：断网时能看已经拉下来过的菜谱，联网后以云端为准。
- 照片走 `https://api.aiyz.cloud/api/photos/<key>`，key 是随机的，不可枚举。

## 部署

前端：

1. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**（只需一次）。
2. 推送到 `main`，Actions 自动构建并发布到 `https://<用户名>.github.io/<仓库名>/`。

本地构建（Node 20+、pnpm）：

```bash
cd web && pnpm install && node build.mjs   # 产物在 dist/
```

产物是自包含的单文件，运行时不依赖任何 CDN。

后端：改完 `worker/index.js` 后按 [worker/README.md](worker/README.md) 的「部署」一节用 REST 接口上传。
改表结构没有 migration 工具，直接在执行 D1 的 SQL 后把建表语句同步进那份文档。

## 结构

- `App.jsx`、`screens/`、`components/`、`lib/`：App 源码。
- `worker/`：后端 Worker（`index.js`）与接口、表结构文档。
- `web/`：网页版构建脚本与入口。
- `docs/`：历史规格与规划（部分功能已上线下线，见 `docs/roadmap.md`）。
- `.github/workflows/deploy.yml`：推送到 main 后自动构建并发布。
- `design-drafts/`：品牌与界面设计稿。
