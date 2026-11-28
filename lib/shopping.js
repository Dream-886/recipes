// 购物清单：把几道菜的食材合并成一张能打勾的单子。
//
// 存在 localStorage 里，和菜谱分开——删掉一道菜谱，清单里的东西还在，
// 这才是购物清单该有的样子（东西已经买过了，和菜谱没关系）。
//
// 合并规则：同名食材并成一条；单位一样就相加（500 克 + 300 克 = 800 克），
// 单位不一样不硬加，并列写出来；「适量」「少许」这类不定的原样留着。

import { useEffect, useState } from 'react';

const KEY = 'recipes.shopping';

// 常见调料：这些归到「调料」组，其余归「主料」。可以继续加。
const SEASONINGS = new Set([
  '盐', '食盐', '糖', '白糖', '冰糖', '红糖', '食用油', '油', '植物油', '花生油', '菜籽油', '色拉油', '橄榄油',
  '香油', '麻油', '芝麻油', '酱油', '生抽', '老抽', '蒸鱼酱油', '醋', '陈醋', '香醋', '白醋', '米醋',
  '料酒', '黄酒', '米酒', '蚝油', '鱼露', '味精', '鸡精', '胡椒', '白胡椒', '黑胡椒', '胡椒粉',
  '花椒', '花椒粉', '八角', '大料', '桂皮', '香叶', '干辣椒', '辣椒', '辣椒面', '辣椒粉', '孜然', '孜然粉',
  '五香粉', '十三香', '咖喱', '咖喱粉', '淀粉', '生粉', '玉米淀粉', '红薯淀粉', '面粉', '豆瓣酱', '甜面酱',
  '番茄酱', '蜂蜜', '葱', '小葱', '葱花', '姜', '生姜', '姜片', '姜末', '蒜', '大蒜', '蒜末', '蒜瓣',
  '香菜', '芝麻', '熟白芝麻', '孜然粒', '白胡椒粉', '淀粉水', '老抽王', '生抽王', '蒸鱼豉油', '辣椒酱',
]);

const NON_NUMERIC = /适量|少许|少量|若干|按需|随意|足量|数个|数粒|一大把|一小把|半[个勺碗杯]/;

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(stored) ? stored.filter((item) => item && item.name) : [];
  } catch {
    return [];
  }
}

let current = read();
const listeners = new Set();

function commit(next) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch (error) {
    console.warn('[shopping]', error);
  }
  listeners.forEach((listener) => listener(current));
}

function uid() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/// 两份用量能不能直接相加：单位一样（空格无所谓）、同为数字型才行。
/// 结果保留第一份的写法（「500 克」+「300克」→「800 克」，不写成「800克」）。
function sumAmounts(a, b) {
  const parse = (text) => {
    const value = String(text || '').trim();
    if (!value || NON_NUMERIC.test(value)) return null;
    const match = value.match(/^(\d+(?:\.\d+)?(?:\s*\/\s*\d+)?)(.*)$/);
    if (!match) return null;
    const raw = match[1].includes('/')
      ? Number(match[1].split('/')[0]) / Number(match[1].split('/')[1])
      : Number(match[1]);
    if (!Number.isFinite(raw)) return null;
    const unit = match[2].trim();
    if (!unit) return null;
    return { number: raw, unit, spacing: match[2] };
  };
  const left = parse(a);
  const right = parse(b);
  if (!left || !right || left.unit !== right.unit) return null;
  const total = Math.round((left.number + right.number) * 100) / 100;
  return `${total}${left.spacing}`;
}

/// 这个食材算调料还是主料。
export function groupOf(name) {
  const value = String(name || '').trim();
  if (!value) return 'main';
  if (SEASONINGS.has(value)) return 'seasoning';
  // 「盐」「白糖」这类以「盐/糖/油」结尾的也算调料。
  if (/[盐糖油醋酱汁粉酒]$/.test(value)) return 'seasoning';
  return 'main';
}

/// 把一道菜的食材并进清单。
export function addRecipeToList(recipe) {
  const items = (recipe && recipe.ingredients) || [];
  let added = 0;
  let merged = 0;
  const next = [...current];
  for (const item of items) {
    const name = String((item && item.name) || '').trim();
    if (!name) continue;
    const amount = String((item && item.amount) || '').trim();
    const key = name.replace(/\s/g, '').toLowerCase();
    const existing = next.find((entry) => entry.key === key);
    if (!existing) {
      next.push({
        id: uid(),
        key,
        name,
        amount,
        group: groupOf(name),
        done: false,
        from: recipe.id ? [recipe.id] : [],
        at: Date.now(),
      });
      added += 1;
      continue;
    }
    if (amount && existing.amount !== amount) {
      const summed = sumAmounts(existing.amount, amount);
      existing.amount = summed || (existing.amount.includes(amount) ? existing.amount : `${existing.amount} + ${amount}`);
    }
    if (recipe.id && !existing.from.includes(recipe.id)) existing.from.push(recipe.id);
    merged += 1;
  }
  commit(next);
  return { added, merged };
}

/// 手工加一项。
export function addItem({ name, amount = '', group } = {}) {
  const value = String(name || '').trim();
  if (!value) return null;
  const key = value.replace(/\s/g, '').toLowerCase();
  const item = {
    id: uid(),
    key,
    name: value,
    amount: String(amount || '').trim(),
    group: group || groupOf(value),
    done: false,
    from: [],
    at: Date.now(),
  };
  commit([...current, item]);
  return item;
}

export function listItems() {
  return [...current].sort((a, b) => (a.done === b.done ? (b.at || 0) - (a.at || 0) : a.done ? 1 : -1));
}

export function toggleItem(id) {
  commit(current.map((item) => (item.id === id ? { ...item, done: !item.done } : item)));
}

export function removeItem(id) {
  commit(current.filter((item) => item.id !== id));
}

export function updateItem(id, patch) {
  commit(
    current.map((item) => {
      if (item.id !== id) return item;
      const next = { ...item, ...patch };
      if (patch.name !== undefined) {
        next.name = String(patch.name).trim();
        next.key = next.name.replace(/\s/g, '').toLowerCase();
      }
      if (patch.amount !== undefined) next.amount = String(patch.amount).trim();
      if (patch.group !== undefined) next.group = patch.group;
      return next;
    }),
  );
}

export function clearDone() {
  commit(current.filter((item) => !item.done));
}

export function clearAll() {
  commit([]);
}

/// 汇总：共几项、已买几项。
export function shoppingStats() {
  const total = current.length;
  const done = current.filter((item) => item.done).length;
  return { total, done };
}

/// 导出给备份用。
export function exportShopping() {
  return current.map((item) => ({ ...item }));
}

/// 导入备份。merge＝同名合并，replace＝整体替换。
export function importShopping(data, mode = 'merge') {
  const incoming = Array.isArray(data) ? data.filter((item) => item && item.name) : [];
  if (mode === 'replace') {
    commit(incoming.map((item) => ({ ...item, id: item.id || uid(), key: item.key || item.name.replace(/\s/g, '').toLowerCase() })));
    return;
  }
  const next = [...current];
  for (const item of incoming) {
    const key = item.key || String(item.name).replace(/\s/g, '').toLowerCase();
    const existing = next.find((entry) => entry.key === key);
    if (!existing) {
      next.push({ ...item, id: uid(), key });
      continue;
    }
    if (item.amount && existing.amount !== item.amount) {
      const summed = sumAmounts(existing.amount, item.amount);
      existing.amount = summed || (existing.amount.includes(item.amount) ? existing.amount : `${existing.amount} + ${item.amount}`);
    }
    existing.done = existing.done || Boolean(item.done);
  }
  commit(next);
}

export function useShoppingList() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
