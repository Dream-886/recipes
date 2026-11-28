# 第二批 · 分享长图：可行性验证结论与交互规格

给 GLM 实现用。**可行性已实测**，本篇第一部分就是实测数据，别再猜。

---

## 0. 可行性验证结论（先看这个）

两端都实测过：App 端（本机 iOS 18.7 WKWebView，`fishapp://recipes`）和网页版（构建产物，起 http 服务打开）。

| 能力 | App 端 | 网页版 |
|---|---|---|
| canvas 生成 PNG | ✅ 13KB blob，PNG 正常 | ✅ 8.8KB blob，PNG 正常 |
| `navigator.share({files})` **在真实用户手势里** | ✅ **系统分享面板真的弹出来了** | ✅ 同样弹出来了 |
| `navigator.share()` 不在手势里 | ❌ `NotAllowedError` | ❌ 同左 |
| `navigator.share()` 只传文字、不在手势里 | ❌ `NotAllowedError` | ❌ 同左 |
| `navigator.canShare({files})` | ✅ true | ✅ true |
| `<a download>` | ✅ 属性支持，`window.open` 被拦 | ✅ |
| `navigator.clipboard.writeText` | ✅ | ✅ |
| `document.execCommand('copy')` | ✅ | ✅ |
| **页面在后台时写剪贴板** | ❌ **失败** | ❌ 同左 |

**两条必须记住的实现要求：**

1. **`navigator.share` 必须在用户手势（点击处理函数）里调用。** 这是硬限制——不在手势里就直接 `NotAllowedError`，不是「弹不出来」，是压根不执行。数据层的 `shareImage()` 因此设计成「在点击处理里直接调用，不要先 await 别的东西」。
2. **复制在页面不可见时会失败**（浏览器不允许后台页面改剪贴板）。所以「复制文字」这个保底出口要能退化成「把文字显示出来让用户长按复制」，不能失败就没下文。

**结论：分享长图可以做，三个出口都真实可用。** 不需要退化成「只有复制文字」。

---

## 1. 交互规格

### 1.1 入口

详情页导航条右侧（收藏星标旁边）加一个分享图标，lucide 的 `share-2`。

**先出一个预览**再决定怎么发：点分享 → 弹出分享面板（iOS 风格底部弹层），上半部分是**长图预览**（一张缩略的图），下半部分是出口按钮。

### 1.2 三个出口（按顺序排）

```
[ 分享图片 ]   ← 主按钮：调 navigator.share，带 PNG 文件
[ 保存到本地 ] ← 次要：<a download>
[ 复制文字 ]   ← 保底：永远可用
```

- **「分享图片」**：调 `navigator.share({ files: [png], title: 菜名 })`。
  - 成功 → 关闭弹层，toast「已分享」。
  - 用户取消 → **静默**，不报错、不弹提示（`AbortError` 是正常退出）。
  - 平台不支持 → 自动降级到「保存到本地」，并提示「这台设备不支持直接分享，图片已保存」。
- **「保存到本地」**：下载 PNG 文件。App 端会存到「文件」App，网页版存到浏览器的下载目录。
  - 成功 → toast「图片已保存」。
  - 失败 → 提示「保存不了，长按上面的图保存吧」。
- **「复制文字」**：复制排版好的纯文字菜谱（复用 `lib/format.js` 的 `asText`）。
  - 成功 → toast「菜谱文字已复制」。
  - 失败（页面在后台等）→ **把文字显示在一个可选中的区域里**，提示「长按上面的文字复制」。

### 1.3 长图长什么样

`lib/share.js` 已经实现好排版，GLM 直接调用 `renderRecipeImage(recipe)` 拿 `{ blob, canvas }`。

**版式**（750px 宽，按 2 倍图存，微信里看着清晰）：

- 白底。
- **菜名**：46px 粗体，最上面。
- **份量 · 耗时**：26px 灰色小字。
- **「食材」标题**：30px 半粗。
- **食材行**：名字在左、用量在右，中间一条浅灰引导线（像菜谱纸）。
- **「做法」标题**：30px 半粗。
- **步骤**：绿色圆点 + 白色序号，正文 28px 自动折行。
- **「备注」标题 + 备注正文**：25px 灰色。

**长图的图不要加载菜谱照片**——照片在 IndexedDB 里是 blob，取出来要异步，图会变大、分享变慢。要照片的话另说，这版先纯文字排版，干净。

### 1.4 预览图怎么显示

- 弹层里显示长图的缩略（宽度撑满，高度按比例，最多占弹层一半，超出可滚动）。
- 缩略图用 `canvas.toDataURL` 或 `URL.createObjectURL(blob)` 都能行，**用 blob URL**，别用 dataURL（长图的 dataURL 有几百 KB，会卡）。
- 弹层打开时就把图生成好（`renderRecipeImage` 是异步的，要等），生成期间显示一个转圈。

---

## 2. 数据层契约（minimax 已交付）

```js
// lib/share.js
export async function renderRecipeImage(recipe, options)
// → { blob, canvas, width, height }
//   生成排版好的长图。width 默认 750，height 是整数。

export function canShareFile()
// → boolean  当前环境支不支持分享文件

export async function shareImage(blob, title)
// → 'shared' | 'cancelled' | 'failed'
//   **必须在用户手势里直接调用**（不要先 await 别的 Promise）。
//   用户取消返回 'cancelled'，不是错误。

export function downloadImage(blob, fileName)
// → boolean

export async function copyRecipeText(recipe)
// → boolean  页面不可见时可能返回 false

export function manualCopyText(recipe)
// → string  复制失败时，把这段文字显示出来让用户长按复制
```

**「必须在用户手势里」这条怎么落地**：点击处理函数里直接

```js
const onShare = async () => {
  // 先把图准备好（可能已经准备好了）
  const { blob } = image;
  const result = await shareImage(blob, recipe.title);   // ← 这个调用不能被别的东西「隔开」
  ...
};
```

**注意**：`await` 一个已经 resolve 的 Promise 再调 `shareImage`，手势上下文可能就丢了。所以**图要在弹层打开时就生成好**，点击时直接调 `shareImage`，中间不要插别的 await。

---

## 3. 验收用例

| # | 操作 | 期望 |
|---|---|---|
| P1 | 详情页点分享 | 弹出分享面板，上半是长图预览，下半是三个出口按钮 |
| P2 | 看长图内容 | 菜名大标题、份量耗时小字、食材分左右带引导线、步骤带绿色序号圆点、备注灰色 |
| P3 | 长图里的步骤序号 | 序号数字**在绿色圆点里**，不是空白圆点 |
| P4 | 长图里没有照片 | 只有文字排版，不含菜谱照片 |
| P5 | 点「分享图片」 | 系统分享面板弹出（App 端和网页版都试） |
| P6 | 在分享面板里取消 | 静默返回，**不弹错误提示** |
| P7 | 点「保存到本地」 | 图片下载成功，toast「图片已保存」 |
| P8 | 点「复制文字」 | 菜谱文字进剪贴板，toast「菜谱文字已复制」 |
| P9 | 长按预览图 | 能存图（App 端存到「文件」） |
| P10 | 控制台检查 | 没有未处理的 Promise 拒绝（`share()` 的拒绝要接住） |
| P11 | 分享按钮在页面后台时不报未处理拒绝 | `shareImage` 把 `AbortError`/`NotAllowedError` 都归到 'cancelled' |

---

## 4. 已知取舍

- **长图不含照片**：照片在 IndexedDB 里是 blob，取出来要异步，图会变大分享变慢。这版先做纯文字版式。
- **网页版「保存到本地」是下载**：存到浏览器下载目录，不是相册——浏览器没有相册概念。
- **不做「分享给微信好友」的快捷入口**：小程序/微信里的专用分享接口在这个 App 里没有，`navigator.share` 弹的是系统面板，用户自己选微信。
- **复制失败时显示纯文字**：这是最后的保底，永远要让用户拿得到内容。

---

## 5. 交付状态

- 数据层 `lib/share.js`：已交付并实测（长图 750×1293、136KB PNG，序号圆点已验证数字在圆内，高度为整数）。
- 界面层：GLM 实现（`screens/ShareSheet.jsx` 或直接在 `Detail.jsx` 里做 + `wechat.css`）。
- 验收请大肥鱼按 P1–P11 逐条走，重点是 **P5、P6、P11**（分享面板真的弹不弹、取消会不会报错）。
