# 灼记 · 原生 iOS 预览版（SwiftUI）

不是网页套壳：界面、按钮和交互都用 Swift 原生实现，数据直接调用现有 `https://api.aiyz.cloud` 接口。

## 已实现（预览版）
- 登录 / 注册 / 恢复码重设密码（接 `/api/auth/login`、`/api/auth/register`、`/api/auth/recover`、`/api/auth/me`）
- 菜谱「我的菜谱」列表、广场列表，支持搜索（菜名 / 食材 / 做法）、下拉刷新
- 菜谱详情：封面、标签、时间、份量、食材、步骤、备注
- 我的主页：头像、昵称、等级、积分、统计、积分明细、公告弹窗、退出登录
- 读取管理员全站设置里的注册模式与公告；品牌图标与暖纸配色沿用灼记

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
