# 菜谱库 · Recipe Book

一个可以装进手机主屏的菜谱 App：拍照识别菜谱、搜索、收藏、备份。它最初是 DSH 里的一个 Mini App（`~/apps/recipes`），这个仓库负责把它构建成网页版，发布到 GitHub Pages 用链接打开。

## 部署

1. 在仓库的 **Settings → Pages → Source** 里选 **GitHub Actions**（只需一次）。
2. 推送到 `main`，Actions 会自动构建并发布。
3. 地址是 `https://<用户名>.github.io/<仓库名>/`。

本地构建（需要 Node 20+、pnpm）：

```bash
cd web && pnpm install && node build.mjs   # 产物在 dist/
```

## 结构

- `App.jsx`、`screens/`、`components/`、`lib/`：App 源码，和 Mini App 共用一份。
- `web/`：网页版的构建脚本与入口（Rollup 打成单文件，不依赖 CDN）。
- `.github/workflows/deploy.yml`：推送到 main 后自动构建并发布到 GitHub Pages。
- `chi_sim.traineddata.gz`：中文识别模型（20 MB）。只在手机内用它，网页版从 CDN 取模型，所以不进仓库。

## 说明

- 数据存在浏览器本地（IndexedDB），每个设备各存各的，不上传服务器。
- 网页版不依赖任何外部 CDN 运行时文件，只有第一次用拍照识别时才会下载识别引擎和中文模型。
