// 配色：只换颜色，不动排版和字体。
//
// 默认是「暖纸」——布局那边不挂 data-theme，直接吃 wechat.css 里
// html[data-layout] 那组默认变量。其余几套用 data-theme 覆盖。
//
// 换色会整站生效：底色、卡片、文字、主色、标签、底栏一起换，
// 不只是某个点缀色。字体不动，衬线标题在所有配色下都保留。

import { useEffect, useState } from 'react';

const KEY = 'recipes.theme';

export const THEMES = [
  {
    id: 'paper',
    label: '暖纸',
    hint: '默认配色，暖纸底配陶土橙',
    swatch: ['#faf5ec', '#bf5522'],
  },
  {
    id: 'ink',
    label: '藏青',
    hint: '冷静克制，偏工具感',
    swatch: ['#eef2f7', '#1f4e79'],
  },
  {
    id: 'moss',
    label: '墨绿',
    hint: '沉静的绿，看久了不累',
    swatch: ['#eef4ef', '#2f6b4a'],
  },
  {
    id: 'plum',
    label: '紫檀',
    hint: '深紫，安静有分量',
    swatch: ['#f3eef4', '#6b3f6e'],
  },
];

const IDS = new Set(THEMES.map((theme) => theme.id));
const DEFAULT = 'paper';

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    // 老用户存的是 black/blue/green/warm/purple，那些 id 已经没了，
    // 一律回到默认，别让页面挂在一个不存在的主题上。
    return IDS.has(stored) ? stored : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let current = read();
const listeners = new Set();

export function applyTheme(id = current) {
  try {
    const root = document.documentElement;
    // 默认那套不挂属性，直接吃 CSS 里的默认变量。
    if (id === DEFAULT) root.removeAttribute('data-theme');
    else root.dataset.theme = id;
  } catch {}
}

applyTheme(current);

export function getTheme() {
  return current;
}

export function setTheme(id) {
  if (!IDS.has(id)) return;
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {}
  applyTheme(id);
  listeners.forEach((listener) => listener(id));
}

export function useTheme() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
