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

// 卡片和详情里统一展示耗时：像「30」这种只存了数字的旧数据补成「30 分钟」，
// 其余原样保留（长说明在卡片里用省略号截断，完整内容仍能在详情看到）。
export function timeText(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d+(\.\d+)?$/.test(raw)) return `${raw} 分钟`;
  return raw;
}

export function ingredientCount(recipe) {
  return (recipe.ingredients || []).filter((item) => item.name).length;
}

/// 没有照片时的占位底色：由菜名决定，同一道菜永远同一个色。
///
/// 刻意做成低饱和的暖纸色，彼此只差一点点温度和深浅——
/// 一屏菜摆在一起像一叠纸卡片，而不是几颗彩色糖豆。
/// 颜色只用于「区分」，不用于「强调」，所以都很轻。
const TONES = [
  ['#EADFCC', '#DFD0B8'],
  ['#E7DCCB', '#DAC9AE'],
  ['#EDE3D3', '#E1D2BB'],
  ['#E5D9C6', '#D6C4A8'],
  ['#EBE1D0', '#DDCFB9'],
  ['#E8DDC9', '#DBC9AB'],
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
