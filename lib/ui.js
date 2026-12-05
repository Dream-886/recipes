// 布局：只决定「列表怎么排」，不再承担配色。
//
// 以前这里是三套「皮肤」（微信原生 / 微信深色 / 微信图文），但深色是配色、
// 图文是排版，硬捆成三选一，用户没法要「深色 + 图文」。现在拆开了：
//   * 布局（本文件）：菜谱列表 / 图文列表，只改排布；
//   * 配色（lib/theme.js）：暖纸、藏青、墨绿、紫檀，改整站颜色；
//   * 深浅：跟随系统，由 data-dark 标记，不占用户选项。
//
// 落盘时用 localStorage，属性挂在 <html> 上：data-layout / data-dark。
// CSS 里所有规则都挂在 html[data-layout] 下，所以只要这两个属性之一在，
// 整套样式就生效。

import { useEffect, useState } from 'react';

const LAYOUT_KEY = 'recipes.layout';
const LEGACY_UI_KEY = 'recipes.ui';

export const LAYOUTS = [
  { id: 'list', label: '菜谱列表', hint: '一行一道菜，扫得快' },
  { id: 'grid', label: '图文列表', hint: '双列大图，像相册' },
];

const IDS = new Set(LAYOUTS.map((layout) => layout.id));

// 老用户的 localStorage 里只有 recipes.ui（wechat / wechat-dark / wechat-grid）。
// 迁移时只认布局：图文 → grid，其余 → list。看完即删，不必留第二个来源。
function readLayout() {
  try {
    const stored = localStorage.getItem(LAYOUT_KEY);
    if (IDS.has(stored)) return stored;
    const legacy = localStorage.getItem(LEGACY_UI_KEY);
    if (legacy === 'wechat-grid') return 'grid';
    return 'list';
  } catch {
    return 'list';
  }
}

let current = readLayout();
const listeners = new Set();

// 深色不占用户选项，跟着系统走；系统不支持时给个兜底。
function systemDark() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
}

export function applyLayout(id = current) {
  try {
    const root = document.documentElement;
    root.dataset.layout = id;
    if (systemDark()) root.dataset.dark = '1';
    else delete root.dataset.dark;
    localStorage.removeItem(LEGACY_UI_KEY);
  } catch {}
}

export function applyScheme() {
  try {
    const root = document.documentElement;
    if (systemDark()) root.dataset.dark = '1';
    else delete root.dataset.dark;
  } catch {}
}

applyLayout(current);

// 系统深色开关一拨就跟着变，不用重开页面。
try {
  if (window.matchMedia) {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyScheme();
    if (typeof query.addEventListener === 'function') query.addEventListener('change', onChange);
    else if (typeof query.addListener === 'function') query.addListener(onChange);
  }
} catch {}

export function getLayout() {
  return current;
}

export function setLayout(id) {
  if (!IDS.has(id)) return;
  current = id;
  try {
    localStorage.setItem(LAYOUT_KEY, id);
  } catch {}
  applyLayout(id);
  listeners.forEach((listener) => listener(id));
}

export function useLayout() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
