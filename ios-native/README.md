# 灼记 · 原生 iOS 预览版（SwiftUI）

不是网页套壳：界面、按钮和交互都用 Swift 原生实现，数据直接调用现有 `https://api.aiyz.cloud` 接口。

## 已实现（预览版）
- 登录 / 注册 / 恢复码重设密码（接 `/api/auth/login`、`/api/auth/register`、`/api/auth/recover`、`/api/auth/me`）
- 菜谱「我的菜谱」列表、广场列表，支持搜索（菜名 / 食材 / 做法）、下拉刷新
- 菜谱详情：封面、标签、时间、份量、食材、步骤、备注
- 新增 / 编辑 / 删除菜谱：相册多选、拍照、压缩上传大图与缩略图、自定义标签、食材与步骤增删
- AI 拍照识别（最多 6 张合并）、抖音图文链接导入、配料表反推料汁（最多 3 张，家庭厨房版 / 工厂版）
- 我的主页：头像、昵称、等级、积分、统计、积分明细、公告弹窗、退出登录
- 个人资料：换头像、改昵称、选称号
- 通知收件箱：公告 / 账号 / 系统消息，未读红点、单条已读、全部已读
- 管理员管理：站点概览、用户审核/停用/升管/删除、菜谱隐藏/恢复、公告发布与清除、操作日志
- 分享给朋友：按管理员选择的 10 款风格之一生成邀请页，支持发送邀请图、保存到相册、复制链接
- 设置：关于（版本/构建号）、更新日志（20 个版本）、刷新数据
- 管理员设置子页：界面风格（3 套皮肤 + 10 款分享页风格）、账号（注册方式/邀请码/称号管理）、AI 与额度（豆包余额与用量、频率限制、Seedream 配图模型与开关、无图菜谱一键补齐/单张重新生成）、内容（公告）
- 无图新菜谱保存后自动后台生成 AI 封面；品牌图标与暖纸配色沿用灼记
- 三套全站界面风格（暖纸手记 / 磨砂收纳 / 暖橙玻璃）随管理员设置实时切换，菜谱列表等页面排版保持不变
- 详情页：份量换算（原方保留、按人数缩放用量）、食材替代建议（42 条本地规则）、步骤计时器、AI 封面展示
- 首页运营配置：推荐位卡片与活动弹窗（按起止时间自动生效、支持只显示一次 / 每次打开都显示），管理员在「内容」里编辑
- 管理员可编辑用户（积分、称号等）与完整站点设置

## 工程结构
- `project.yml`：XcodeGen 工程描述（不提交 `.xcodeproj`，CI 动态生成）
- `ZhuojiNative/Core/`：接口客户端、数据模型、登录态
- `ZhuojiNative/Views/`：原生 SwiftUI 页面
- `ZhuojiNative/Resources/Assets.xcassets`：App 图标与品牌 Logo
- `.github/workflows/ios-native.yml`：GitHub Actions 云构建未签名 IPA，发布到 Release `ios-native-test`
- 预览包使用独立 bundle id `cloud.aiyz.zhuoji.native`、桌面名「灼记原生」，可以和现有 1.2.2 灼记同时安装

## 构建
本地（需要 macOS + Xcode + XcodeGen）：
```bash
cd ios-native
xcodegen generate
open Zhuoji.xcodeproj
```
云端：在 GitHub Actions 手动触发 `Build native iOS IPA`，产物发布到 Release `ios-native-test` 的 `ZhuojiNative-unsigned.ipa`。

## 说明
- 现有网页版（`app.aiyz.cloud` 与 GitHub Pages 镜像）完全不受影响，继续独立运行。
- 预览期登录 token 暂存 UserDefaults，正式版会挪到 Keychain。
- 后续计划：添加/编辑菜谱、拍照 AI 识别、抖音图文导入、配料反推、头像上传、分享、管理员后台等。
