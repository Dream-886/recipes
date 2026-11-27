// 外观设置：主题（跟随系统 / 浅色 / 深色）和强调色，存在 localStorage，换页不丢。
// 主题直接写到 <html> 上（data-theme + CSS 变量），所以切主题不用重新挂载整个 App。

import { useEffect, useState } from 'react';

const KEY = 'recipes.settings';

export const THEME_OPTIONS = [
  { id: 'system', label: '跟随系统' },
  { id: 'light', label: '浅色' },
  { id: 'dark', label: '深色' },
];

// 强调色：swatch 是色卡上显示的颜色，light / dark 各是 [accent, accent-ink, accent-soft]。
export const ACCENT_OPTIONS = [
  {
    id: 'ember',
    label: '暖橙',
    swatch: '#bf5522',
    light: ['#bf5522', '#8f3a10', '#f6e2d3'],
    dark: ['#e67744', '#f2a37b', 'rgba(230, 119, 68, 0.16)'],
  },
  {
    id: 'sage',
    label: '青竹',
    swatch: '#3f7d52',
    light: ['#3f7d52', '#2c5b3b', '#dcece0'],
    dark: ['#6cc08a', '#9ad7ae', 'rgba(108, 192, 138, 0.16)'],
  },
  {
    id: 'indigo',
    label: '雾蓝',
    swatch: '#3d659c',
    light: ['#3d659c', '#2b4a75', '#dfe7f4'],
    dark: ['#7aa8e8', '#a8c8f5', 'rgba(122, 168, 232, 0.16)'],
  },
  {
    id: 'plum',
    label: '莓紫',
    swatch: '#8a3f6d',
    light: ['#8a3f6d', '#6a2c53', '#f2dfec'],
    dark: ['#d47ab0', '#e9a8ce', 'rgba(212, 122, 176, 0.16)'],
  },
];

const DEFAULTS = { theme: 'system', accent: 'ember' };

let media = null;
try {
  media = window.matchMedia('(prefers-color-scheme: dark)');
} catch {}

export function systemDark() {
  return Boolean(media && media.matches);
}

/// 设置里选的可能是「跟随系统」，这里给出真正要用的 light / dark。
export function resolvedTheme(settings) {
  if (settings && (settings.theme === 'light' || settings.theme === 'dark')) return settings.theme;
  return systemDark() ? 'dark' : 'light';
}

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
    const theme = THEME_OPTIONS.some((option) => option.id === stored.theme) ? stored.theme : DEFAULTS.theme;
    const accent = ACCENT_OPTIONS.some((option) => option.id === stored.accent) ? stored.accent : DEFAULTS.accent;
    return { theme, accent };
  } catch {
    return { ...DEFAULTS };
  }
}

function applyTheme(settings) {
  const mode = resolvedTheme(settings);
  const accent = ACCENT_OPTIONS.find((option) => option.id === settings.accent) || ACCENT_OPTIONS[0];
  const [main, ink, soft] = mode === 'dark' ? accent.dark : accent.light;
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.dataset.accent = accent.id;
  root.style.colorScheme = mode;
  root.style.setProperty('--accent', main);
  root.style.setProperty('--accent-ink', ink);
  root.style.setProperty('--accent-soft', soft);
}

let current = read();
const listeners = new Set();

applyTheme(current);

/// 系统深浅色变了，只有在「跟随系统」时才要跟着换。
if (media) {
  const onChange = () => {
    applyTheme(current);
    // 给一份新对象，跟着系统切换时界面上的文字（比如「手机是深色模式」）也能更新。
    const next = { ...current };
    listeners.forEach((listener) => listener(next));
  };
  if (media.addEventListener) media.addEventListener('change', onChange);
  else if (media.addListener) media.addListener(onChange);
}

export function getSettings() {
  return current;
}

export function updateSettings(patch) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch (error) {
    console.warn('[settings]', error);
  }
  applyTheme(current);
  listeners.forEach((listener) => listener(current));
}

export function useSettings() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
