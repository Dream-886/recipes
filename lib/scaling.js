// 份量换算：把一道菜的用量按人数比例放大或缩小。
//
// 三条底线：
//   1. 菜谱没有份量就不换算——绝不猜。识别出来的菜谱经常没有 servings，
//      猜一个「大概 2 人份」比不换算更危险。
//   2. 换算结果不写回菜谱。原始 servings 和用量是「原方」，是唯一可信的基准；
//      把换算值存回去，下次再换算就以换算值为基准，越算越偏。
//   3. 步骤和备注不换算。步骤里的「切成 3 厘米见方」「焯水 40 秒」是尺寸和时间，
//      不是份量，跟着人数翻倍是错的。

import { useEffect, useState } from 'react';

const KEY = 'recipes.scaling';

// ── 份量解析 ────────────────────────────────────────────

const CN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function cnToNumber(text) {
  if (/^\d/.test(text)) {
    const value = Number(text);
    return Number.isFinite(value) ? value : null;
  }
  if (!text) return null;
  if (text === '十') return 10;
  if (text.includes('十')) {
    const [head, tail] = text.split('十');
    const high = head ? CN_DIGITS[head] : undefined;
    const low = tail ? CN_DIGITS[tail] : undefined;
    if (high === undefined && low === undefined) return null;
    return (high || 1) * 10 + (low || 0);
  }
  let total = 0;
  for (const char of text) {
    const digit = CN_DIGITS[char];
    if (digit === undefined) return null;
    total = total * 10 + digit;
  }
  return total;
}

/// 解析份量。「3 人份」「两人份」「4人食用」都行。
/// 范围值（「3-4 人份」）、「适量」这类一律返回 null —— 拿不准就不换算。
export function parseServings(text) {
  const source = String(text || '').trim();
  if (!source) return null;
  // 「3-4 人份」「3~4 人份」是范围，取哪个都不对，不换算。
  if (/[-~～至到]/.test(source)) return null;
  const match = source.match(/(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)\s*(?:人份|人食|人量|人)/);
  if (!match) return null;
  const value = cnToNumber(match[1]);
  if (value === null || value <= 0) return null;
  return { servings: value, raw: source };
}

// ── 用量单位分类 ─────────────────────────────────────────

// 可以数出来的单位：结果必须是整数，不能是 0.5 个。
const COUNT_UNITS = new Set([
  '个', '只', '根', '片', '瓣', '颗', '粒', '杯', '碗', '把', '条', '张', '块',
  '袋', '包', '盒', '瓶', '朵', '支', '枚', '滴', '撮', '段', '串',
]);

// 重量与体积：可以带小数。
const WEIGHT_UNITS = new Set([
  '克', '千克', '公斤', '斤', '两', '毫升', '升', 'ml', 'mL', 'ML', 'L', 'kg', 'KG', 'g', 'G',
]);

// 勺子一族：能到半勺。
const SPOON_UNITS = new Set(['勺', '大勺', '小勺', '茶匙', '汤匙', '匙']);

// 尺寸单位：跟着人变没有意义，不换算。
const SIZE_UNITS = new Set(['厘米', 'cm', '寸', '毫米', 'mm', '米', '米粒']);

// 说不定的用量。
const VAGUE = /适量|少许|少量|若干|按需|随意|足量|数个|数粒|一大把|一小把|按口味/;

/// 拆一段用量：{ value, unit, spacing }，认不出返回 null。
export function parseAmount(text) {
  const source = String(text || '').trim();
  if (!source) return null;
  // 「半勺」「半碗」这种「半」在前的写法。
  const half = source.match(/^半\s*(.*)$/);
  if (half) {
    const unit = half[1].trim();
    if (!unit) return null;
    if (VAGUE.test(source)) return null;
    return { value: 0.5, unit, spacing: ` ${unit}` };
  }
  if (VAGUE.test(source)) return null;
  // 「1/4 勺」这种分数先算成小数。
  const fraction = source.match(/^(\d+)\s*\/\s*(\d+)(\s*)(.*)$/);
  if (fraction) {
    const top = Number(fraction[1]);
    const bottom = Number(fraction[2]);
    if (!bottom) return null;
    const unit = fraction[4].trim();
    if (!unit) return null;
    return { value: top / bottom, unit, spacing: `${fraction[3]}${unit}` };
  }
  const match = source.match(/^(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)(\s*)(.*)$/);
  if (!match) return null;
  let value = cnToNumber(match[1]);
  if (value === null) return null;
  const gap = match[2];
  let unit = match[3].trim();
  // 数字和单位之间的空格原样留着：「500 克」换算后还是「670 克」。
  const spacing = `${gap}${unit}`;
  // 「两勺」= 两（个）勺，不是 50 克。两只在可数单位前当数字用。
  if (match[1] === '两' && COUNT_UNITS.has(unit)) {
    value = 2;
  } else if (match[1] === '两' && !unit) {
    return null;
  }
  if (!unit) return null;
  if (SIZE_UNITS.has(unit)) return { value, unit, spacing, size: true };
  return { value, unit, spacing };
}

/// 这个单位换算后怎么取整。
///   可数单位 → 取整，最小 1（半个鸡蛋没法做）
///   勺子     → 取到 0.5，最小 0.5
///   重量体积 → 按量级取整：<20 取 1，<100 取 5，≥100 取 10
function roundFor(value, unit) {
  if (COUNT_UNITS.has(unit)) {
    return { value: Math.max(1, Math.round(value)), unit, rounded: Math.round(value) !== value };
  }
  if (SPOON_UNITS.has(unit)) {
    const rounded = Math.max(0.5, Math.round(value * 2) / 2);
    return { value: rounded, unit, rounded: Math.abs(rounded - value) > 1e-9 };
  }
  if (WEIGHT_UNITS.has(unit)) {
    const step = value < 20 ? 1 : value < 100 ? 5 : 10;
    const rounded = Math.max(step, Math.round(value / step) * step);
    return { value: rounded, unit, rounded: Math.abs(rounded - value) > 1e-9 };
  }
  // 不认识的单位不动它。
  return { value, unit, rounded: false };
}

/// 换算一段用量。
/// 返回 { text, changed, note }：
///   text    —— 换算后的文字（「500 克」→「750 克」）
///   changed —— 是否与原文不同
///   note    —— '按口味加'（用量说不定、尺寸单位、认不出数字）
export function scaleAmount(amount, ratio) {
  const original = String(amount || '').trim();
  if (!original) return { text: original, changed: false, note: '' };
  if (ratio === 1) return { text: original, changed: false, note: '' };
  if (VAGUE.test(original)) return { text: original, changed: false, note: '按口味加' };
  const parsed = parseAmount(original);
  if (!parsed) return { text: original, changed: false, note: '按口味加' };
  if (parsed.size) return { text: original, changed: false, note: '按口味加' };
  const raw = parsed.value * ratio;
  const { value, unit, rounded } = roundFor(raw, parsed.unit);
  const prefix = rounded ? '约 ' : '';
  const text = `${prefix}${value}${parsed.spacing || ` ${unit}`}`.trim();
  return { text, changed: text !== original, note: '' };}

// ── 整道菜的换算 ────────────────────────────────────────

/// 把一道菜换算到目标份量。
/// baseServings 认不出来时返回 null —— 调用方要据此提示「没写份量，不能换算」。
export function scaleRecipe(recipe, targetServings) {
  const base = parseServings(recipe && recipe.servings);
  if (!base) return null;
  const target = Number(targetServings);
  if (!Number.isFinite(target) || target <= 0) return null;
  const ratio = target / base.servings;
  const ingredients = (recipe.ingredients || []).map((item) => {
    const result = scaleAmount(item && item.amount, ratio);
    return {
      name: (item && item.name) || '',
      amount: result.text,
      note: result.note,
      changed: result.changed,
    };
  });
  return {
    baseServings: base.servings,
    targetServings: target,
    ratio,
    ingredients,
    // 用量说不定的，单独列出来提醒一句。
    vague: ingredients.filter((item) => item.note === '按口味加').map((item) => item.name),
  };
}

// ── 记住用户上次选的份量 ────────────────────────────────
//
// 存在 localStorage，不写在菜谱对象上：App.jsx 保存菜谱时是拿显式字段重建对象的，
// 写在菜谱对象上会被丢掉（收藏那批功能已经踩过这个坑）。

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

let current = read();
const listeners = new Set();

function commit(next) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch (error) {
    console.warn('[scaling]', error);
  }
  listeners.forEach((listener) => listener(current));
}

/// 记住这道菜上次选的份量。
export function rememberServings(recipeId, servings) {
  if (!recipeId) return;
  const value = Number(servings);
  if (!Number.isFinite(value) || value <= 0) {
    forgetServings(recipeId);
    return;
  }
  commit({ ...current, [recipeId]: value });
}

/// 忘掉，回到菜谱原方。
export function forgetServings(recipeId) {
  if (!recipeId || current[recipeId] === undefined) return;
  const next = { ...current };
  delete next[recipeId];
  commit(next);
}

/// 这道菜上次选的份量；没有就返回 null（= 用原方）。
export function lastServings(recipeId) {
  const value = current[recipeId];
  return typeof value === 'number' && value > 0 ? value : null;
}

export function useScaling() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
