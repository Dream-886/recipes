// 界面风格：三套微信风，存在 localStorage，切换时直接改 <html data-ui>。
// 颜色和布局都在 wechat.css 里，这里只负责「选哪一套」和持久化。

import { useEffect, useState } from 'react';

const KEY = 'recipes.ui';

export const UI_STYLES = [
  { id: 'wechat', label: '微信原生', hint: '灰底、白列表、绿色点缀' },
  { id: 'wechat-dark', label: '微信深色', hint: '夜间模式，深灰底' },
  { id: 'wechat-grid', label: '微信图文', hint: '双列大图，像小程序' },
];

const IDs = new Set(UI_STYLES.map((style) => style.id));

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    return IDs.has(stored) ? stored : UI_STYLES[0].id;
  } catch {
    return UI_STYLES[0].id;
  }
}

let current = read();
const listeners = new Set();

export function applyUiStyle(id = current) {
  try {
    document.documentElement.dataset.ui = id;
  } catch {}
}

applyUiStyle(current);

export function getUiStyle() {
  return current;
}

export function setUiStyle(id) {
  if (!IDs.has(id)) return;
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {}
  applyUiStyle(id);
  listeners.forEach((listener) => listener(id));
}

export function useUiStyle() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
