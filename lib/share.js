// 分享长图：把一道菜排成一张干净的图，分享出去。
//
// 可行性已实测（本机 iOS 18.7 WKWebView + 网页版构建产物，两端都验过）：
//   · canvas 生成 PNG        → 两端都正常
//   · navigator.share(文件)  → 两端在「用户手势里」都能弹出系统分享面板
//   · 不在手势里调 share     → 两端都报 NotAllowedError，必须在点击处理里调
//   · <a download>           → 属性支持，App 端 window.open 被拦但 download 可用
//   · navigator.clipboard    → 两端都能写，execCommand('copy') 还能再兜一层
//
// 所以三级出口：分享图片 → 下载图片 → 复制文字。
// 「复制文字」是永远存在的保底，任何时候都不能失灵。

import { asText } from './format.js';
import { isNative, shareFileNative } from './native.js';

const FILE_NAME = '菜谱.png';

/// 把一段文字画成一张长图（PNG blob）。
/// 纯 canvas 排版：白底、标题大、食材和步骤分块、行高舒服。
export async function renderRecipeImage(recipe, options = {}) {
  const width = options.width || 750;
  const padding = options.padding || 48;
  const title = (recipe && recipe.title) || '菜谱';

  const lines = buildLines(recipe);

  // 先量高度：先画一遍到离屏 canvas 量文本，再用同样参数画到正式 canvas。
  const probe = document.createElement('canvas');
  const probeContext = probe.getContext('2d');
  const metrics = measure(probeContext, lines, width, padding);
  // canvas 的宽高必须是整数，否则会被截断。
  const height = Math.max(600, Math.ceil(metrics.height + padding * 2));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  paint(context, lines, width, padding, height);

  const blob = await new Promise((resolve, reject) => {
    if (!canvas.toBlob) {
      reject(new Error('这个浏览器不支持生成图片'));
      return;
    }
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('图片生成失败'));
    }, 'image/png');
  });

  return { blob, canvas, width, height };
}

/// 排版内容：标题、份量耗时、食材、做法、备注。
function buildLines(recipe) {
  const lines = [];
  lines.push({ type: 'title', text: (recipe && recipe.title) || '未命名菜谱' });

  const meta = [(recipe && recipe.servings) || '', (recipe && recipe.time) || ''].filter(Boolean).join(' · ');
  if (meta) lines.push({ type: 'meta', text: meta });

  const ingredients = ((recipe && recipe.ingredients) || []).filter((item) => item && item.name);
  if (ingredients.length) {
    lines.push({ type: 'heading', text: '食材' });
    for (const item of ingredients) {
      lines.push({
        type: 'ingredient',
        name: item.name,
        amount: item.amount || '',
      });
    }
  }

  const steps = ((recipe && recipe.steps) || []).filter(Boolean);
  if (steps.length) {
    lines.push({ type: 'heading', text: '做法' });
    steps.forEach((step, index) => {
      lines.push({ type: 'step', index: index + 1, text: step });
    });
  }

  if (recipe && recipe.notes) {
    lines.push({ type: 'heading', text: '备注' });
    lines.push({ type: 'note', text: recipe.notes });
  }

  return lines;
}

const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif';

const SIZE = {
  title: 46,
  meta: 26,
  heading: 30,
  ingredient: 28,
  step: 28,
  note: 25,
};


// ── 右上角品牌小签（暖纸小签，设计稿 ①）──────────────────
// 尺寸照设计稿：贴 48 留白、圆角 20、1px #ececec 描边、内边距 13/18/13/14，
// 左边 56 的灼记印章，右边「灼记」34 特粗 + 两行 16 的灰小字。
// logo 不读图片：canvas 直接画黑底白「灼」，离线也能出图，还不会糊。
const BRAND_SERIF = '"Songti SC", "Noto Serif SC", Georgia, serif';
const BRAND = {
  padTop: 13, padLeft: 14, padRight: 18, gap: 14,
  logo: 56, logoRadius: 15,
  nameSize: 34, nameTracking: 5,
  lineSize: 16, lineTracking: 1.5, lineGap: 5,
  radius: 20, bg: '#f7f5f1', border: '#ececec',
};

function drawTracked(context, text, x, y, tracking) {
  let cursor = x;
  for (const ch of Array.from(String(text))) {
    context.fillText(ch, cursor, y);
    cursor += context.measureText(ch).width + tracking;
  }
  return cursor - tracking - x;
}

function trackedWidth(context, text, tracking) {
  let total = 0;
  for (const ch of Array.from(String(text))) total += context.measureText(ch).width + tracking;
  return Math.max(0, total - tracking);
}

/// 量出小签的宽高（和 drawBrand 用同一套字号，两边不能各算一遍）。
function brandSize(context) {
  context.save();
  context.textBaseline = 'top';
  context.font = `800 ${BRAND.nameSize}px ${FONT}`;
  const nameW = trackedWidth(context, '灼记', BRAND.nameTracking);
  context.font = `400 ${BRAND.lineSize}px ${FONT}`;
  const lineW = Math.max(
    trackedWidth(context, '百味配方', BRAND.lineTracking),
    trackedWidth(context, '一同共享', BRAND.lineTracking),
  );
  context.restore();
  const textW = Math.max(nameW, lineW);
  const textH = BRAND.nameSize * 1.15 + BRAND.lineGap + BRAND.lineSize * 1.45 * 2;
  return {
    width: BRAND.padLeft + BRAND.logo + BRAND.gap + textW + BRAND.padRight,
    height: Math.max(BRAND.logo, textH) + BRAND.padTop * 2,
  };
}

function drawBrand(context, width, padding) {
  const box = brandSize(context);
  const x = width - padding - box.width;
  const y = padding;

  context.save();
  // 暖纸底 + 一道很淡的描边
  const r = Math.min(BRAND.radius, box.height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + box.width, y, x + box.width, y + box.height, r);
  context.arcTo(x + box.width, y + box.height, x, y + box.height, r);
  context.arcTo(x, y + box.height, x, y, r);
  context.arcTo(x, y, x + box.width, y, r);
  context.closePath();
  context.fillStyle = BRAND.bg;
  context.fill();
  context.strokeStyle = BRAND.border;
  context.lineWidth = 1;
  context.stroke();

  // 印章：黑底白「灼」，和 App 图标同一个东西
  const lr = BRAND.logoRadius;
  const lx = x + BRAND.padLeft;
  const ly = y + (box.height - BRAND.logo) / 2;
  context.beginPath();
  context.moveTo(lx + lr, ly);
  context.arcTo(lx + BRAND.logo, ly, lx + BRAND.logo, ly + BRAND.logo, lr);
  context.arcTo(lx + BRAND.logo, ly + BRAND.logo, lx, ly + BRAND.logo, lr);
  context.arcTo(lx, ly + BRAND.logo, lx, ly, lr);
  context.arcTo(lx, ly, lx + BRAND.logo, ly, lr);
  context.closePath();
  context.fillStyle = '#111111';
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = `700 34px ${BRAND_SERIF}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('灼', lx + BRAND.logo / 2, ly + BRAND.logo / 2 + 1);

  // 名字 + 两行小字，左对齐着放
  const textX = lx + BRAND.logo + BRAND.gap;
  const textH = BRAND.nameSize * 1.15 + BRAND.lineGap + BRAND.lineSize * 1.45 * 2;
  let ty = y + (box.height - textH) / 2;
  context.textAlign = 'left';
  context.textBaseline = 'top';
  context.fillStyle = '#111111';
  context.font = `800 ${BRAND.nameSize}px ${FONT}`;
  drawTracked(context, '灼记', textX, ty, BRAND.nameTracking);
  ty += BRAND.nameSize * 1.15 + BRAND.lineGap;
  context.fillStyle = '#8a8a8e';
  context.font = `400 ${BRAND.lineSize}px ${FONT}`;
  drawTracked(context, '百味配方', textX, ty, BRAND.lineTracking);
  ty += BRAND.lineSize * 1.45;
  drawTracked(context, '一同共享', textX, ty, BRAND.lineTracking);
  context.restore();

  return box;
}

function styleOf(type) {
  const size = SIZE[type] || 28;
  if (type === 'title') return { size, weight: '700', color: '#111111', lineHeight: size * 1.4 };
  if (type === 'meta') return { size, weight: '400', color: '#8a8a8e', lineHeight: size * 1.6 };
  if (type === 'heading') return { size, weight: '600', color: '#111111', lineHeight: size * 1.6 };
  if (type === 'ingredient') return { size, weight: '400', color: '#333333', lineHeight: size * 1.75 };
  if (type === 'note') return { size, weight: '400', color: '#666666', lineHeight: size * 1.7 };
  return { size, weight: '400', color: '#222222', lineHeight: size * 1.75 };
}

/// 量一遍，算出总高度和每段的 y 坐标。
function measure(context, lines, width, padding) {
  const contentWidth = width - padding * 2;
  let y = 0;
  const placed = [];
  for (const line of lines) {
    const style = styleOf(line.type);
    context.font = `${style.weight} ${style.size}px ${FONT}`;
    if (line.type === 'ingredient') {
      placed.push({ ...line, style, y, height: style.lineHeight });
      y += style.lineHeight;
      continue;
    }
    if (line.type === 'step') {
      const indent = 46;
      const wrapped = wrapText(context, line.text, contentWidth - indent);
      placed.push({ ...line, style, y, height: wrapped.length * style.lineHeight, indent });
      y += wrapped.length * style.lineHeight;
      continue;
    }
    if (line.type === 'heading') {
      placed.push({ ...line, style, y, height: style.lineHeight, marginTop: y === 0 ? 0 : 26 });
      y += style.lineHeight + 26;
      continue;
    }
    // 标题和小签同一行：可用宽度先扣掉小签和一段间距，超长就折行，别压到角标上。
    const maxWidth = line.type === 'title'
      ? Math.max(120, contentWidth - brandSize(context).width - 24)
      : contentWidth;
    const wrapped = wrapText(context, line.text, maxWidth);
    placed.push({ ...line, style, y, height: wrapped.length * style.lineHeight, wrapped });
    y += wrapped.length * style.lineHeight;
  }
  return { height: y, placed };
}

/// 按宽度折行（中文按字断，英文按词断）。
function wrapText(context, text, maxWidth) {
  const source = String(text || '');
  if (!source) return [''];

  const lines = [];
  let current = '';
  // 英文/数字整词不拆：记下这一串的起点，放不下时整串挪到下一行。
  let wordStart = -1;
  const isWordChar = (ch) => /[A-Za-z0-9.,%()\-]/.test(ch);

  const push = (line) => {
    if (line) lines.push(line);
  };

  const chars = Array.from(source);
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i];
    const word = isWordChar(char);
    if (word && wordStart < 0) wordStart = current.length;
    if (!word) wordStart = -1;

    current += char;
    if (context.measureText(current).width <= maxWidth) continue;

    if (word && wordStart > 0) {
      // 断在一个英文词的中间：把这串整段挪到下一行，别拆成两半。
      const head = current.slice(0, wordStart);
      const tail = current.slice(wordStart);
      push(head);
      current = tail;
      continue;
    }
    // 中文按字断：最后放不下的那个字留给下一行。
    const overflow = current.slice(-1);
    if (/[，。、；：！？）】」』%…]/.test(overflow)) {
      // 标点不许站到行首：宁可让这一行稍微出格一点，也把它留在原行。
      push(current);
      current = '';
      continue;
    }
    const rest = current.slice(0, -1);
    push(rest);
    current = overflow;
  }
  push(current);
  return lines.length ? lines : [''];
}

function paint(context, lines, width, padding, height) {
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);

  const contentWidth = width - padding * 2;
  // 右上角品牌小签：分享图、保存到本地都是这一张，所以只在这里画一次。
  drawBrand(context, width, padding);
  const metrics = measure(context, lines, width, padding);

  for (const line of metrics.placed) {
    const { style } = line;
    context.font = `${style.weight} ${style.size}px ${FONT}`;
    context.fillStyle = style.color;
    context.textBaseline = 'top';

    if (line.type === 'ingredient') {
      const y = line.y + padding;
      context.fillText(line.name, padding, y);
      // 名字和用量之间画一条细线，像菜谱纸上的引导线。
      const nameWidth = context.measureText(line.name).width;
      const amountWidth = context.measureText(line.amount).width;
      const lineStart = padding + nameWidth + 16;
      const lineEnd = width - padding - amountWidth - 16;
      if (lineEnd > lineStart) {
        context.strokeStyle = '#e5e5e5';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(lineStart, y + style.size * 0.72);
        context.lineTo(lineEnd, y + style.size * 0.72);
        context.stroke();
      }
      if (line.amount) {
        context.fillStyle = '#666666';
        context.textAlign = 'right';
        context.fillText(line.amount, width - padding, y);
        context.textAlign = 'left';
      }
      continue;
    }

    if (line.type === 'step') {
      const y = line.y + padding;
      const radius = 15;
      const cy = y + style.size * 0.62;
      // 序号用小圆点标出来。
      context.fillStyle = '#07c160';
      context.beginPath();
      context.arc(padding + radius, cy, radius, 0, Math.PI * 2);
      context.fill();
      // 数字在圆点正中：先用 middle 基线画，再把基线挪到圆心。
      context.fillStyle = '#ffffff';
      context.font = `600 ${Math.round(style.size * 0.58)}px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(line.index), padding + radius, cy + 1);
      context.textBaseline = 'top';
      context.textAlign = 'left';
      // 正文第一行跟序号在同一行上，不另起一行。
      context.fillStyle = style.color;
      context.font = `${style.weight} ${style.size}px ${FONT}`;
      const textLeft = padding + radius * 2 + 16;
      const wrapped = wrapText(context, line.text, width - padding - textLeft);      wrapped.forEach((part, row) => {
        context.fillText(part, textLeft, y + row * style.lineHeight);
      });
      continue;
    }

    if (line.type === 'heading') {
      const y = line.y + padding + (line.marginTop || 0);
      context.fillStyle = style.color;
      context.font = `${style.weight} ${style.size}px ${FONT}`;
      context.fillText(line.text, padding, y);
      continue;
    }

    const y = line.y + padding;
    context.fillStyle = style.color;
    context.font = `${style.weight} ${style.size}px ${FONT}`;
    const wrapped = line.wrapped || wrapText(context, line.text, contentWidth);
    wrapped.forEach((part, row) => {
      context.fillText(part, padding, y + row * style.lineHeight);
    });
  }
}

// ── 三个出口 ────────────────────────────────────────────

/// 当前环境支不支持分享文件。
export function canShareFile() {
  try {
    if (typeof navigator === 'undefined') return false;
    if (typeof navigator.share !== 'function') return false;
    if (typeof navigator.canShare !== 'function') return true;
    return navigator.canShare({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'a.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/// 出口一：系统分享面板。**必须在用户手势里调用。**
/// 返回 'shared' | 'cancelled' | 'failed'
/// fileName 可选：清单分享时传 '购物清单.png'，默认还是 '菜谱.png'。
export async function shareImage(blob, title = '菜谱', fileName = FILE_NAME) {
  if (isNative()) return shareFileNative(blob, title, fileName);
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return 'failed';
  try {
    const file = new File([blob], fileName, { type: 'image/png' });
    const payload = { files: [file], title };
    // 有的平台对带文件的分享有限制，先降级成只发文字再试一次。
    if (typeof navigator.canShare === 'function' && !navigator.canShare(payload)) {
      await navigator.share({ title, text: title });
      return 'shared';
    }
    await navigator.share(payload);
    return 'shared';
  } catch (error) {
    // 用户取消不是错误。
    if (error && (error.name === 'AbortError' || error.name === 'NotAllowedError')) return 'cancelled';
    return 'failed';
  }
}

/// 原生 App 里保存图片：写入缓存后调系统分享面板（iOS 可选存储图像，安卓可存相册/发好友）。
export async function saveImageFile(blob, fileName = FILE_NAME) {
  if (isNative()) return shareFileNative(blob, '保存图片', fileName);
  return downloadImage(blob, fileName) ? 'saved' : 'failed';
}

/// 出口二：下载。
export function downloadImage(blob, fileName = FILE_NAME) {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // 别急着撤销，Safari 需要一会儿才认这次下载。
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  } catch {
    return false;
  }
}

/// 出口三：复制排版好的文字。永远要能用，是保底。
///
/// 实测：页面在后台（document.hidden）时，写剪贴板会失败——
/// 浏览器不允许后台页面改剪贴板。这时退回「把文字显示出来让用户长按复制」，
/// 不能直接说失败就没下文了。
export async function copyRecipeText(recipe) {
  const text = asText(recipe);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, field.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

/// 页面不可见时用不了剪贴板。返回排版好的文字，让界面显示出来给用户长按复制。
export function manualCopyText(recipe) {
  return asText(recipe);
}

// ── 分享给朋友：邀请图 ──────────────────────────────────
// 纯 canvas 画一张品牌邀请海报：logo + 灼记 + 两行口号 + 三项核心能力 + 邀请人。
export async function renderInviteImage({ user, stats, palette } = {}) {
  const W = 1080, H = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const bg = (palette && palette[0]) || '#f6f0e4';
  const accent = (palette && palette[1]) || '#b35a36';
  const dark = ['#141311', '#0c1014', '#1a120c', '#15130f', '#17130f'].includes(bg);
  const ink = dark ? '#f6f0e4' : '#231b14';
  const sub = dark ? 'rgba(246,240,228,.62)' : 'rgba(35,27,20,.6)';
  const card = dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.62)';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // 柔光
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 20, W * 0.85, H * 0.12, 520);
  glow.addColorStop(0, dark ? 'rgba(217,245,92,.18)' : 'rgba(255,150,90,.28)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 品牌：印章 + 灼记 + 两行口号
  const sx = 88, sy = 92, ss = 132, sr = 30;
  ctx.beginPath();
  ctx.moveTo(sx + sr, sy);
  ctx.arcTo(sx + ss, sy, sx + ss, sy + ss, sr);
  ctx.arcTo(sx + ss, sy + ss, sx, sy + ss, sr);
  ctx.arcTo(sx, sy + ss, sx, sy, sr);
  ctx.arcTo(sx, sy, sx + ss, sy, sr);
  ctx.closePath();
  ctx.fillStyle = dark ? '#f6f0e4' : '#1f1a15';
  ctx.fill();
  ctx.fillStyle = dark ? '#141311' : '#f6f0e4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 78px ${BRAND_SERIF}`;
  ctx.fillText('灼', sx + ss / 2, sy + ss / 2 + 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = ink;
  ctx.font = `800 80px ${BRAND_SERIF}`;
  drawTracked(ctx, '灼记', sx + ss + 38, sy - 2, 12);
  ctx.fillStyle = sub;
  ctx.font = `400 32px ${FONT}`;
  drawTracked(ctx, '百味配方', sx + ss + 40, sy + 96, 8);
  drawTracked(ctx, '一同共享', sx + ss + 40, sy + 148, 8);

  // 主标题
  ctx.fillStyle = ink;
  ctx.font = `700 72px ${BRAND_SERIF}`;
  ctx.fillText('把家常味道，', 88, 360);
  ctx.fillText('分给朋友。', 88, 456);
  ctx.fillStyle = sub;
  ctx.font = `400 32px ${FONT}`;
  ctx.fillText('一个会读图、会反推配方、还能和朋友共享的手记本。', 88, 572);

  // 三项能力卡
  const feats = [
    ['01', 'AI 识别菜谱', '拍配方卡、菜单或成品，自动整理成菜谱', 'IMG→RECIPE'],
    ['02', 'AI 反推配方', '拍瓶身配料表，反向推理出完整料汁配方', 'LABEL→SAUCE'],
    ['03', '共享配方', '朋友打开就能一起看、一起做，互相收菜谱', 'SHARE→FRIENDS'],
  ];
  feats.forEach(([no, title, desc, code], i) => {
    const y = 678 + i * 148;
    ctx.fillStyle = card;
    roundRect(ctx, 88, y, W - 176, 122, 26);
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,.14)' : 'rgba(35,27,20,.1)';
    ctx.lineWidth = 2;
    roundRect(ctx, 88, y, W - 176, 122, 26);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.font = `700 28px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(no, 124, y + 61);
    ctx.fillStyle = ink;
    ctx.font = `700 38px ${FONT}`;
    ctx.fillText(title, 196, y + 42);
    ctx.fillStyle = sub;
    ctx.font = `400 24px ${FONT}`;
    ctx.fillText(desc, 196, y + 86);
    ctx.textAlign = 'right';
    ctx.fillStyle = dark ? 'rgba(217,245,92,.7)' : 'rgba(35,27,20,.35)';
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(code, W - 122, y + 61);
  });

  // 邀请人
  const name = (user && (user.nick || user.username)) || '灼记用户';
  const initial = Array.from(name)[0] || '灼';
  const mine = (stats && stats.mine) || 0;
  const points = (user && user.points) || 0;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.beginPath();
  ctx.arc(122, 1230, 36, 0, Math.PI * 2);
  ctx.fillStyle = dark ? '#f6f0e4' : accent;
  ctx.fill();
  ctx.fillStyle = dark ? '#141311' : '#fff';
  ctx.font = `700 34px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(initial, 122, 1232);
  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(`${name} 邀请你一起记菜谱`, 180, 1212);
  ctx.fillStyle = sub;
  ctx.font = `400 26px ${FONT}`;
  ctx.fillText(`${mine} 道菜谱 · ${points} 积分 · app.aiyz.cloud`, 180, 1260);

  // 底部署名
  ctx.strokeStyle = dark ? 'rgba(255,255,255,.16)' : 'rgba(35,27,20,.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(88, 1332);
  ctx.lineTo(W - 88, 1332);
  ctx.stroke();
  ctx.fillStyle = sub;
  ctx.font = `400 24px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('灼记 · 手记本味', 88, 1372);
  ctx.textAlign = 'right';
  ctx.fillText('百味配方 · 一同共享', W - 88, 1372);

  const blob = await new Promise((resolve, reject) => {
    if (!canvas.toBlob) {
      reject(new Error('这个浏览器不支持生成图片'));
      return;
    }
    canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('图片生成失败'))), 'image/png');
  });
  return blob;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
