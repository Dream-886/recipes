# 识别链路的真机 / runtime 实测笔记

这一页记的是**在这个 App 的运行环境里实测出来的坑**，不是推测。每条都有当时的数字。
以后再动 `lib/ocr.js` / `lib/image.js`，先看这里。

环境：iPhone · iOS 26.4.2，Mini App 运行时（`fishapp://recipes`），网页版为 `web/` 构建产物。

---

## 1. `fishapp://` 下 HEAD 请求会挂住，Range GET 很快

| 请求 | 实测 |
|---|---|
| `HEAD fishapp://recipes/chi_sim.traineddata.gz` | 15–27 ms，正常 |
| `HEAD fishapp://recipes/tesseract-core-simd-lstm.wasm.js` | **挂住 59 秒**才 AbortError |
| `GET`（Range: bytes=0-0）同一个文件 | **17 ms** |

**结论：探测地址要用 Range GET，或者让 HEAD 和 Range GET 赛跑，谁先回用谁。**
只探 HEAD 的话会白等一分钟。

## 2. `AbortController.abort()` 在真机 WebView 里不会及时打断请求

`probeModel` 原本靠 `abort()` 实现 4 秒超时。实测：unpkg 的 HEAD 挂了 **209 秒**才返回，
jsdelivr 挂了 **54 秒**才 AbortError——abort 调了，但请求没立刻断。

**结论：超时必须自己计时**（`Promise.race`），不能只靠 abort。

## 3. 模型地址不要全探一遍

本地模型明明 15 毫秒就探到了，代码却把 4 个 CDN 地址全探一遍，其中一个挂了 209 秒。

**结论：探到能用就停。** 这一条把真机首次识别从「3 分半白等」变成「15 毫秒」。

## 4. `loadEngine()` 原来完全没有超时

加载 `tesseract.min.js` 的 `<script>` 标签一旦挂住（onload/onerror 都不触发），
`recognize()` 就永远不返回，界面永远停在「加载识别引擎」，用户只能取消。

**结论：每个 CDN 地址都要有超时，并且要能顺次退到下一条。**

## 5. App 包里的本地资源

| 文件 | 大小 | 在包里？ |
|---|---|---|
| `tesseract-worker.min.js` | 123,724 | ✓ |
| `chi_sim.traineddata.gz` | 20,159,757 | ✓ |
| `tesseract.min.js` | 66,695 | ✓（本轮补上） |
| `tesseract-core-simd-lstm.wasm.js` | 3,938,657 | ✓（本轮补上） |

- `app.json` 不列文件清单 → **整个 app 目录都会打进包**。
- `fishapp://` 下 **Worker 能正常启动**（不是被 WebView 拦了）。本轮一开始误判成「被拦」，
  其实是我探针发了条 worker 不认识的 `{hello:1}` 消息，它执行了才报错。
- 四个文件都不进 git（`.gitignore`），仓库保持 516 KB；App 包里是全的 → **识别完全离线**。

## 6. 纠偏：带阴影时整图均值会被拉低，判断反了

`estimateSkew` 原本用整图灰度均值判断「墨是深是浅」。带阴影时均值掉到 127 以下 →
把阴影当成纸、纸当成墨 → 投影法看到的是阴影不是文字 → **歪斜角一律估成 0°**。

修法：阴影场景（`lightingSpread > 14`）改用局部自适应阈值（`adaptiveBinary`）找墨迹。

修完实测（同一张仿真配方照）：

| 实际 | 阴影 | 修复前估出 | 修复后估出 |
|---|---|---|---|
| 3° | 无 | 2.9° | 2.9° |
| 5° | 无 | 4.9° | 4.9° |
| 8° | 无 | 7.9° | 7.9° |
| 3° | **有** | **0°** | **2.9°** |
| 5° | **有** | **0°** | **4.9°** |
| 8° | **有** | **0°** | **7.9°** |

## 7. 小角度不要转

tesseract 自己会做行基线纠偏，页面再转一次等于重采样一遍，把字认糊。
所以只在 **|歪斜| ≥ 4°** 时才真的旋转（`SKEW_APPLY`）。实测 3° 的图只提示「已去掉阴影」，
不转；5°/8° 才转，提示「已自动转正 X°」。

## 8. 测量时的两个坑

- **这台设备上反复 reload 会让上一个 tesseract worker 留在后台抢 CPU**，
  耗时数据会越来越难看（35 秒 → 132 秒 → 5 分钟）。测耗时要先重启 App。
- **编辑器里食材是 `<input>`**，值不在 `textContent` 里。
  断言食材要用 `input.value`，用 `textContent` 会误报「食材丢了」。

---

## 附：网页版（GitHub Pages）的模型路径

20 MB 完整模型在 `.gitignore` 里 → **网页版上线后没有本地模型**，走 CDN 量化模型（1.7 MB）。

实测两条路径都是 9/9 食材、5/5 步骤：

| 模型 | 首次 | 之后 |
|---|---|---|
| 本地完整模型 20 MB | 49 秒 | 2.9 秒 |
| CDN 量化模型 1.7 MB | 2.9 秒 | 2.9 秒 |

**降级路径完全可用**，网页版甚至比带本地模型的还快（少下 18 MB）。
