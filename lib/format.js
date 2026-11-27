export function relativeTime(seconds) {
  if (!seconds) return '';
  const now = Date.now();
  const diff = Math.max(0, now - seconds);
  const minute = 60000;
  const hour = 3600000;
  const day = 86400000;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < day * 7) return `${Math.floor(diff / day)} 天前`;
  const date = new Date(seconds);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return sameYear ? `${date.getMonth() + 1} 月 ${date.getDate()} 日` : `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function metaLine(recipe) {
  const parts = [];
  if (recipe.servings) parts.push(recipe.servings);
  if (recipe.time) parts.push(recipe.time);
  if (recipe.steps && recipe.steps.length) parts.push(`${recipe.steps.length} 步`);
  return parts.join(' · ');
}

export function ingredientCount(recipe) {
  return (recipe.ingredients || []).filter((item) => item.name).length;
}

/// 卡片配色：由菜名决定，同一道菜永远是同一个颜色。
const TONES = [
  ['#B24018', '#EB9D72'],
  ['#7C4A26', '#DCAE84'],
  ['#3D6A47', '#A8C79F'],
  ['#A5751B', '#E9CC80'],
  ['#8A3A3A', '#DFA6A1'],
  ['#4C5B79', '#ACBBD3'],
  ['#6C456F', '#CBB0CE'],
];

export function toneFor(text) {
  let hash = 0;
  const value = String(text || '');
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) % 100000;
  return TONES[hash % TONES.length];
}

export function initialOf(text) {
  const value = String(text || '').trim();
  return value ? value.slice(0, 1) : '菜';
}

export function asText(recipe) {
  const lines = [recipe.title || '未命名菜谱'];
  if (recipe.servings || recipe.time) lines.push([recipe.servings, recipe.time].filter(Boolean).join(' · '));
  if (recipe.ingredients && recipe.ingredients.length) {
    lines.push('', '【食材】');
    for (const item of recipe.ingredients) {
      if (!item.name) continue;
      lines.push(item.amount ? `${item.name} ${item.amount}` : item.name);
    }
  }
  if (recipe.steps && recipe.steps.length) {
    lines.push('', '【做法】');
    recipe.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  }
  if (recipe.notes) lines.push('', '【备注】', recipe.notes);
  return lines.join('\n');
}

export async function copyText(text) {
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
    const ok = document.execCommand('copy');
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}
