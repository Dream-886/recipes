// 颜色风格：和「界面风格」（布局）分开一层，只换配色，不动排版。
//
// 实现方式是往 <html> 上挂 data-theme，wechat.css 里按这个属性覆盖
// --wx-* 那组变量。默认（black）就是原来那套黑白，不挂属性。
//
// 选这一组颜色而不是让用户自由调色：几套挑好的配色切换起来快，
// 也不会切出难看的组合。

import { useEffect, useState } from 'react';

const KEY = 'recipes.theme';

export const THEMES = [
  {
    id: 'black',
    label: '黑白',
    hint: '默认配色，极简高级',
    swatch: ['#f2f2f7', '#111111'],
  },
  {
    id: 'blue',
    label: '海蓝',
    hint: '清爽，偏工具感',
    swatch: ['#eef4fb', '#1f6feb'],
  },
  {
    id: 'green',
    label: '草木',
    hint: '温和，看着不累',
    swatch: ['#eef5ee', '#2f7d4f'],
  },
  {
    id: 'warm',
    label: '暖橙',
    hint: '饭菜感，偏暖',
    swatch: ['#fdf3ea', '#c65f1c'],
  },
  {
    id: 'purple',
    label: '暮紫',
    hint: '安静，夜间友好',
    swatch: ['#f2eff8', '#6548b8'],
  },
];

const IDS = new Set(THEMES.map((theme) => theme.id));

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    return IDS.has(stored) ? stored : 'black';
  } catch {
    return 'black';
  }
}

let current = read();
const listeners = new Set();

export function applyTheme(id = current) {
  try {
    const root = document.documentElement;
    // 默认那套不挂属性，和以前完全一样。
    if (id === 'black') root.removeAttribute('data-theme');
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
