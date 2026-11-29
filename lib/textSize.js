// 字号档位：标准 / 大 / 特大。挂在 <html data-text-size>，由 wechat.css 里的
// --text-scale 换算所有 --fs-* 字号，和系统配色一样只改一个属性。

import { useEffect, useState } from 'react';

const KEY = 'recipes.text';

export const TEXT_SIZES = [
  { id: 'standard', label: '标准', hint: '跟随默认排版' },
  { id: 'large', label: '大', hint: '正文放大一档' },
  { id: 'xlarge', label: '特大', hint: '离得远也看得清' },
];

const IDS = new Set(TEXT_SIZES.map((item) => item.id));

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    return IDS.has(stored) ? stored : 'standard';
  } catch {
    return 'standard';
  }
}

let current = read();
const listeners = new Set();

export function applyTextSize(id = current) {
  try {
    document.documentElement.dataset.textSize = id;
  } catch {}
}

applyTextSize(current);

export function getTextSize() {
  return current;
}

export function setTextSize(id) {
  if (!IDS.has(id)) return;
  current = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {}
  applyTextSize(id);
  listeners.forEach((listener) => listener(id));
}

export function useTextSize() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
