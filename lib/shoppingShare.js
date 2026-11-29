// 购物清单分享：把清单变成一张图或一段文字，发给家人去超市买。
//
// 复用分享长图那套已实测跑通的出口（navigator.share / download / clipboard），
// 这里只负责「排什么内容」。清单的版式比菜谱简单：两段列表，没有步骤。
//
// 三条已经定死的规则：
//   1. 勾选状态要带——清单的意义就是「买没买」，发出去是给人看的；
//   2. 已买的项也发，但**淡化**（划线置灰），不删——
//      「只发还没买的」是一个开关，不是默认行为；
//   3. 每项带来源菜谱（这道菜要买什么），菜谱被删了就不显示来源，
//      也不显示「未知菜谱」这种占位符。

const GROUPS = [
  { id: 'main', label: '主料' },
  { id: 'seasoning', label: '调料' },
];

/// 分享日期：今年只写月日，今年之前才带年份。
export function formatShareDate(now = Date.now()) {
  const date = new Date(now);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return sameYear
    ? `${date.getMonth() + 1} 月 ${date.getDate()} 日`
    : `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

/// 共几项、已买几项、还差几项。
export function shoppingShareStats(items, onlyUnbought = false) {
  const list = (items || []).filter((item) => item && item.name);
  const done = list.filter((item) => item.done).length;
  return {
    total: list.length,
    done,
    pending: list.length - done,
    sharing: onlyUnbought ? list.length - done : list.length,
  };
}

/// 只发还没买的时候，可能一条都不剩——界面要据此提示，不能分享一张空图。
export function isShareEmpty(items, onlyUnbought = false) {
  return shoppingShareStats(items, onlyUnbought).sharing === 0;
}

/// 排好序的条目：没买的在前（和清单页一致），买过的在后。
/// 分组顺序：主料 → 调料。
export function shoppingRows(items, options = {}) {
  const { recipes = [], onlyUnbought = false } = options;
  const titleOf = new Map();
  for (const recipe of recipes || []) {
    if (recipe && recipe.id) titleOf.set(recipe.id, recipe.title || '');
  }

  let list = (items || []).filter((item) => item && item.name);
  if (onlyUnbought) list = list.filter((item) => !item.done);

  // 和清单页同一套排序：未买的按加入时间倒序在前，已买的在后。
  list = [...list].sort((a, b) => {
    if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
    return (b.at || 0) - (a.at || 0);
  });

  const rows = [];
  for (const group of GROUPS) {
    // 分组不认识的项归到主料，不能整条丢掉。
    const groupItems = list.filter((item) => (item.group === 'seasoning' ? 'seasoning' : 'main') === group.id);
    if (!groupItems.length) continue;
    rows.push({ type: 'heading', label: group.label });
    for (const item of groupItems) {
      const sources = (item.from || [])
        .map((id) => titleOf.get(id))
        .filter((title) => Boolean(title));
      rows.push({
        type: 'item',
        name: item.name,
        amount: item.amount || '',
        done: Boolean(item.done),
        sources,
      });
    }
  }
  return rows;
}

/// 来源菜谱怎么写：1 个写全名，2 个都写，3 个以上写第一个加「等 N 道菜」。
export function formatSources(sources) {
  const list = (sources || []).filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}、${list[1]}`;
  return `${list[0]} 等 ${list.length} 道菜`;
}

/// 排成纯文字。保底出口，任何时候都要能用。
export function buildShoppingText(items, options = {}) {
  const { recipes = [], onlyUnbought = false, now = Date.now() } = options;
  const stats = shoppingShareStats(items, onlyUnbought);
  const rows = shoppingRows(items, { recipes, onlyUnbought });

  const lines = [];
  lines.push(`购物清单 · ${formatShareDate(now)}`);
  lines.push(`共 ${stats.total} 项，已买 ${stats.done} 项`);
  lines.push('');

  for (const row of rows) {
    if (row.type === 'heading') {
      lines.push(`【${row.label}】`);
      continue;
    }
    const box = row.done ? '☑' : '☐';
    const source = formatSources(row.sources);
    const parts = [row.name];
    if (row.amount) parts.push(row.amount);
    let line = `${box} ${parts.join(' ')}`;
    if (source) line += `（${source}）`;
    lines.push(line);
  }

  return lines.join('\n');
}

// ── 长图 ────────────────────────────────────────────────

const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", system-ui, sans-serif';

const SIZE = {
  title: 46,
  meta: 26,
  heading: 30,
  item: 28,
};

const GREEN = '#07c160';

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
        lines.push(current);
        current = '';
      } else {
        lines.push(current);
        current = '';
      }
    }
  }
  flush();
  return lines.length ? lines : [''];
}

const ROW_HEIGHT = 56;
const ROW_GAP = 10;

function measure(context, rows, width, padding) {
  const contentWidth = width - padding * 2;
  const nameLeft = padding + 46;
  let y = 0;
  const placed = [];
  for (const row of rows) {
    if (row.type === 'heading') {
      placed.push({ ...row, y, height: SIZE.heading * 1.6, marginTop: y === 0 ? 0 : 26 });
      y += SIZE.heading * 1.6 + 26;
      continue;
    }
    const context2 = context;
    context2.font = `400 ${SIZE.item}px ${FONT}`;
    const sourceText = formatSources(row.sources);
    const nameWidth = context2.measureText(row.name).width;
    const sourceWidth = sourceText ? context2.measureText(sourceText).width + 12 : 0;
    const amountWidth = row.amount ? context2.measureText(row.amount).width : 0;
    // 名字 + 来源 + 用量挤在一行放不下就换行。
    const need = nameWidth + sourceWidth + amountWidth + 24;
    const wrapped = need > contentWidth ? wrapText(context2, row.name, contentWidth - amountWidth - 24) : null;
    placed.push({
      ...row,
      y,
      height: (wrapped ? wrapped.length : 1) * ROW_HEIGHT + ROW_GAP,
      wrapped,
      sourceText,
    });
    y += (wrapped ? wrapped.length : 1) * ROW_HEIGHT + ROW_GAP;
  }
  return { height: y, placed };
}

function paint(context, rows, width, padding, height, stats) {
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.textBaseline = 'top';

  // 标题
  context.fillStyle = '#111111';
  context.font = `700 ${SIZE.title}px ${FONT}`;
  context.fillText('购物清单', padding, padding);

  // 副标题：日期 + 统计
  context.fillStyle = '#8a8a8e';
  context.font = `400 ${SIZE.meta}px ${FONT}`;
  context.fillText(
    `${formatShareDate()} · 共 ${stats.total} 项，已买 ${stats.done} 项`,
    padding,
    padding + SIZE.title * 1.4,
  );

  const metrics = measure(context, rows, width, padding);
  const top = padding + SIZE.title * 1.4 + SIZE.meta * 1.6 + 20;

  for (const row of metrics.placed) {
    if (row.type === 'heading') {
      const y = top + row.y + (row.marginTop || 0);
      context.fillStyle = '#111111';
      context.font = `600 ${SIZE.heading}px ${FONT}`;
      context.fillText(row.label, padding, y);
      continue;
    }

    const nameLeft = padding + 46;
    const firstY = top + row.y;
    const cy = firstY + ROW_HEIGHT * 0.5;

    // 勾选框：买过的填绿并画勾，没买的画空圈。
    context.beginPath();
    context.arc(padding + 15, cy, 14, 0, Math.PI * 2);
    if (row.done) {
      context.fillStyle = GREEN;
      context.fill();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(padding + 8, cy);
      context.lineTo(padding + 13, cy + 6);
      context.lineTo(padding + 23, cy - 6);
      context.stroke();
    } else {
      context.strokeStyle = '#c8c8cd';
      context.lineWidth = 2;
      context.stroke();
    }

    // 名字：买过的置灰并划一道横线。
    context.fillStyle = row.done ? '#b0b0b5' : '#222222';
    context.font = `400 ${SIZE.item}px ${FONT}`;
    const nameLines = row.wrapped || [row.name];
    nameLines.forEach((part, index) => {
      context.fillText(part, nameLeft, firstY + index * ROW_HEIGHT);
    });
    if (row.done) {
      const lineWidth = context.measureText(nameLines[0]).width;
      context.strokeStyle = '#b0b0b5';
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(nameLeft, cy);
      context.lineTo(nameLeft + lineWidth, cy);
      context.stroke();
    }

    // 来源菜谱：小字灰色跟在名字后面。
    let sourceEnd = nameLeft;
    if (row.sourceText) {
      const nameWidth = context.measureText(nameLines[0]).width;
      context.fillStyle = row.done ? '#c8c8cd' : '#a0a0a6';
      context.font = `400 22px ${FONT}`;
      context.fillText(row.sourceText, nameLeft + nameWidth + 12, firstY + ROW_HEIGHT * 0.25);
      sourceEnd = nameLeft + nameWidth + 12 + context.measureText(row.sourceText).width;
    }

    // 用量：右对齐。
    if (row.amount) {
      context.fillStyle = row.done ? '#c8c8cd' : '#666666';
      context.font = `400 ${SIZE.item}px ${FONT}`;
      context.textAlign = 'right';
      context.fillText(row.amount, width - padding, firstY + ROW_HEIGHT * 0.25);
      const amountWidth = context.measureText(row.amount).width;
      context.textAlign = 'left';

      // 名字和用量之间画一条细引导线，和菜谱长图一个路子；
      // 起点避开来源小字，免得线从字底下穿过去。
      const lineStart = sourceEnd + 16;
      const lineEnd = width - padding - amountWidth - 16;
      if (lineEnd > lineStart) {
        context.strokeStyle = row.done ? '#ededf0' : '#e5e5e5';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(lineStart, cy);
        context.lineTo(lineEnd, cy);
        context.stroke();
      }
    }
  }
}

/// 把清单画成一张长图（PNG blob）。版式：标题、统计、主料/调料两段、每行一项。
export async function renderShoppingImage(items, options = {}) {
  const { recipes = [], onlyUnbought = false, width = 750, padding = 48 } = options;
  const stats = shoppingShareStats(items, onlyUnbought);
  const rows = shoppingRows(items, { recipes, onlyUnbought });

  const probe = document.createElement('canvas');
  const probeContext = probe.getContext('2d');
  const metrics = measure(probeContext, rows, width, padding);
  const headerHeight = SIZE.title * 1.4 + SIZE.meta * 1.6 + 20;
  // canvas 的宽高必须是整数，否则会被截断。
  const height = Math.max(420, Math.ceil(metrics.height + headerHeight + padding * 2));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  paint(context, rows, width, padding, height, stats);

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

  return { blob, canvas, width, height, stats };
}
