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
    const wrapped = wrapText(context, line.text, contentWidth);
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
  let isLatinWord = false;

  const flush = () => {
    if (current) lines.push(current);
    current = '';
  };

  const chars = Array.from(source);
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i];
    const latin = /[A-Za-z0-9.,%()\-]/.test(char);
    if (latin && !isLatinWord && current) flush();
    isLatinWord = latin;
    current += char;
    if (context.measureText(current).width > maxWidth && current) {
      if (latin) {
        // 英文单词太长就整个挪到下一行。
        const word = current;
        current = '';
        lines.push(word);
      } else {
        lines.push(current);
        current = '';
      }
    }
  }
  flush();
  return lines.length ? lines : [''];
}

function paint(context, lines, width, padding, height) {
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);

  const contentWidth = width - padding * 2;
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
