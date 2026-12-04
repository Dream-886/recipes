// 把菜谱画成一张图，方便发微信群——纯文字没人看，带封面的卡片才有人点开。
//
// 用 canvas 本地画，不依赖任何服务端；封面照片如果存在云端（http 地址）也能画，
// 因为我们的照片接口带 Access-Control-Allow-Origin: *，不会污染画布。

import { getImage } from './db.js';

const W = 1080;
const H = 1350;
const PAD = 72;
const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif';

const isRemote = (id) => typeof id === 'string' && /^https?:\/\//.test(id);

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/.test(src)) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function imageOf(id) {
  if (!id) return null;
  if (isRemote(id)) return loadImage(id);
  try {
    const record = await getImage(id);
    const blob = record && (record.blob || record.thumb);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    const img = await loadImage(url);
    if (img) URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

// 逐字折行：中文没有空格，按宽度量着切。
function wrap(ctx, text, maxWidth, maxLines) {
  const chars = [...String(text || '')];
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line = next;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  return lines;
}

/// 画一张 1080×1350 的菜谱卡片，返回 PNG Blob。
export async function buildRecipeCard(recipe) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('这台设备画不了图');

  ctx.fillStyle = '#f7f5f1';
  ctx.fillRect(0, 0, W, H);

  // 封面
  const coverH = 620;
  const cover = await imageOf((recipe.imageIds || [])[0]);
  ctx.save();
  roundRect(ctx, PAD, PAD, W - PAD * 2, coverH, 36);
  ctx.clip();
  if (cover) {
    const scale = Math.max((W - PAD * 2) / cover.width, coverH / cover.height);
    const dw = cover.width * scale;
    const dh = cover.height * scale;
    ctx.drawImage(cover, PAD + (W - PAD * 2 - dw) / 2, PAD + (coverH - dh) / 2, dw, dh);
  } else {
    const gradient = ctx.createLinearGradient(PAD, PAD, W - PAD, PAD + coverH);
    gradient.addColorStop(0, '#c98a5e');
    gradient.addColorStop(1, '#9a5533');
    ctx.fillStyle = gradient;
    ctx.fillRect(PAD, PAD, W - PAD * 2, coverH);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `600 220px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(recipe.title || '菜').slice(0, 1), W / 2, PAD + coverH / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  let y = PAD + coverH + 92;

  // 标题
  ctx.fillStyle = '#111111';
  ctx.font = `700 64px ${FONT}`;
  const titleLines = wrap(ctx, recipe.title || '未命名菜谱', W - PAD * 2, 2);
  for (const line of titleLines) {
    ctx.fillText(line, PAD, y);
    y += 76;
  }

  // 一行元信息
  const steps = (recipe.steps || []).filter(Boolean).length;
  const meta = [recipe.servings, recipe.time, steps ? `${steps} 步` : ''].filter(Boolean).join(' · ');
  if (meta) {
    ctx.fillStyle = '#6e6e73';
    ctx.font = `400 32px ${FONT}`;
    ctx.fillText(meta, PAD, y);
    y += 30;
  }

  y += 26;
  ctx.strokeStyle = 'rgba(60,60,67,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();
  y += 62;

  // 食材
  const items = (recipe.ingredients || []).filter((item) => item && item.name).slice(0, 9);
  if (items.length) {
    ctx.fillStyle = '#111111';
    ctx.font = `600 36px ${FONT}`;
    ctx.fillText('食材', PAD, y);
    y += 54;
    ctx.font = `400 32px ${FONT}`;
    for (const item of items) {
      const name = String(item.name || '');
      const amount = String(item.amount || '');
      ctx.fillStyle = '#2b2b2b';
      const nameLines = wrap(ctx, name, W - PAD * 2 - 240, 1);
      ctx.fillText(nameLines[0] || '', PAD, y);
      if (amount) {
        ctx.fillStyle = '#6e6e73';
        const amountLines = wrap(ctx, amount, 210, 1);
        ctx.fillText(amountLines[0] || '', W - PAD - ctx.measureText(amountLines[0] || '').width, y);
      }
      y += 48;
      if (y > H - 190) break;
    }
  }

  // 做法：还有空间就补上前面几步，食材少的菜不至于留一大片空白
  const stepsText = (recipe.steps || [])
    .map((step) => (typeof step === 'string' ? step : step && step.text))
    .filter(Boolean);
  if (stepsText.length && y < H - 210) {
    ctx.fillStyle = '#111111';
    ctx.font = `600 36px ${FONT}`;
    ctx.fillText('做法', PAD, y);
    y += 54;
    ctx.font = `400 30px ${FONT}`;
    stepsText.forEach((text, index) => {
      if (y > H - 185) return;
      ctx.fillStyle = '#aeaeb2';
      ctx.fillText(String(index + 1), PAD, y);
      ctx.fillStyle = '#2b2b2b';
      const lines = wrap(ctx, text, W - PAD * 2 - 56, 2);
      for (const line of lines) {
        ctx.fillText(line, PAD + 56, y);
        y += 40;
      }
      y += 8;
    });
  }

  // 页脚
  const author = recipe.authorName ? `@${recipe.authorName}` : '';
  ctx.fillStyle = '#aeaeb2';
  ctx.font = `400 28px ${FONT}`;
  const footer = [author, '菜谱库'].filter(Boolean).join(' · ');
  ctx.fillText(footer, PAD, H - 64);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.92));
  if (!blob) throw new Error('图片生成失败');
  return blob;
}

/// 分享（能调系统分享面板就调，不能就下载）。返回 'share' | 'download'。
export async function shareRecipeCard(recipe) {
  const blob = await buildRecipeCard(recipe);
  const name = `${(recipe.title || '菜谱').replace(/[\\/:*?"<>|]/g, '')}.png`;
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;

  const canShareFiles = typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  if (file && canShareFiles) {
    await navigator.share({ files: [file], title: recipe.title || '菜谱' });
    return 'share';
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'download';
}
