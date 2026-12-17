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
// 2026-12：界面风格设置里的「菜谱列表 / 图文列表」已去掉，
// 全站固定用图文列表（双列大图），不再从本地存储读布局，也不再给用户切换。
function readLayout() {
  try {
    localStorage.removeItem(LEGACY_UI_KEY);
    localStorage.setItem(LAYOUT_KEY, 'grid');
  } catch {}
  return 'grid';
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

// 深浅模式：暖纸手记跟随系统；磨砂收纳 / 暖橙玻璃是固定的浅色设计，不挂 data-dark。
function currentSkin() {
  try {
    return document.documentElement.dataset.skin || 'paper';
  } catch {
    return 'paper';
  }
}

export function applyLayout() {
  try {
    const root = document.documentElement;
    root.dataset.layout = 'grid';
    if (systemDark() && currentSkin() === 'paper') root.dataset.dark = '1';
    else delete root.dataset.dark;
    localStorage.removeItem(LEGACY_UI_KEY);
  } catch {}
}

export function applyScheme() {
  try {
    const root = document.documentElement;
    if (systemDark() && currentSkin() === 'paper') root.dataset.dark = '1';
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

export function setLayout() {
  // 固定图文列表，保留这个导出只是为了不破坏老调用方。
  current = 'grid';
  applyLayout();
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
