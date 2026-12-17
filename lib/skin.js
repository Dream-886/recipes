// 全站界面风格：由管理员在后台选，所有用户共用同一套。
//
// 三套：
//   * paper  —— 暖纸手记（原有界面，默认，配色仍由 lib/theme.js 的四色圆点控制）
//   * pocket —— 磨砂收纳（亚克力插袋、便签纸签、液态玻璃底栏、暖橙渐变主按钮）
//   * glass  —— 暖橙玻璃（分屏毛玻璃、暖橙光球、磨砂白卡片、暖橙渐变主按钮）
//
// 落盘：html[data-skin] 决定皮肤，CSS 写在 skins.css 里；本地 localStorage
// 只做缓存，打开页面先按缓存挂上避免闪一下，再以服务端 /api/skin 为准。
// 每 60 秒、切回前台时各拉一次，管理员一改，别人下次回来/最多一分钟内就换。

import { useEffect, useState } from 'react';
import { fetchSkin } from './cloud.js';
import { applyScheme } from './ui.js';
import { DEFAULT_SHARE_STYLE, SHARE_STYLE_IDS } from './shareStyles.js';

const KEY = 'recipes.skin';
const DEFAULT = 'paper';

export const SKINS = [
  {
    id: 'paper',
    label: '暖纸手记',
    hint: '暖纸底、陶土橙、衬线标题，现在的默认界面',
    swatch: ['#faf5ec', '#bf5522'],
  },
  {
    id: 'pocket',
    label: '磨砂收纳',
    hint: '亚克力插袋、便签纸签、液态玻璃底栏、暖橙渐变主按钮',
    swatch: ['#f6f6f7', '#ff6b1a'],
  },
  {
    id: 'glass',
    label: '暖橙玻璃',
    hint: '分屏毛玻璃、暖橙光球、磨砂白卡片、暖橙渐变主按钮',
    swatch: ['#fffaf6', '#ff6b1a'],
  },
];

const IDS = new Set(SKINS.map((item) => item.id));

function read() {
  try {
    const stored = localStorage.getItem(KEY);
    return IDS.has(stored) ? stored : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let current = read();
const listeners = new Set();

const SHARE_KEY = 'recipes.shareStyle';
function readShare() {
  try {
    const stored = localStorage.getItem(SHARE_KEY);
    return SHARE_STYLE_IDS.includes(stored) ? stored : DEFAULT_SHARE_STYLE;
  } catch {
    return DEFAULT_SHARE_STYLE;
  }
}
let currentShare = readShare();
const shareListeners = new Set();

export function getShareStyle() {
  return currentShare;
}

export function setShareStyle(id) {
  if (!SHARE_STYLE_IDS.includes(id)) return;
  try {
    localStorage.setItem(SHARE_KEY, id);
  } catch {}
  if (id === currentShare) return;
  currentShare = id;
  shareListeners.forEach((listener) => listener(id));
}

export function useShareStyle() {
  const [value, setValue] = useState(currentShare);
  useEffect(() => {
    shareListeners.add(setValue);
    setValue(currentShare);
    startSync();
    return () => shareListeners.delete(setValue);
  }, []);
  return value;
}

export function applySkin(id = current) {
  try {
    const root = document.documentElement;
    root.dataset.skin = id;
    localStorage.setItem(KEY, id);
    // 磨砂收纳 / 暖橙玻璃是固定浅色设计，不挂 data-dark；暖纸手记继续跟随系统。
    applyScheme();
  } catch {}
}

applySkin(current);

export function getSkin() {
  return current;
}

export function setSkin(id) {
  if (!IDS.has(id)) return;
  if (id === current && document.documentElement.dataset.skin === id) return;
  current = id;
  applySkin(id);
  listeners.forEach((listener) => listener(id));
}

// 向服务端要当前全站风格；断网或失败时保持现状，不把界面切坏。
export async function refreshSkin() {
  try {
    const data = await fetchSkin();
    const id = data && data.skin;
    if (IDS.has(id) && id !== current) setSkin(id);
    const sid = data && data.shareStyle;
    if (SHARE_STYLE_IDS.includes(sid) && sid !== currentShare) setShareStyle(sid);
    return id || current;
  } catch {
    return current;
  }
}

// 启动就拉一次；切回前台、每 60 秒再对一次。
let started = false;
function startSync() {
  if (started) return;
  started = true;
  refreshSkin();
  try {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshSkin();
    });
    setInterval(() => {
      if (!document.hidden) refreshSkin();
    }, 60000);
  } catch {}
}

export function useSkin() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    startSync();
    return () => listeners.delete(setValue);
  }, []);
  return value;
}

// 模块加载就同步一次（App 之外、登录页也能立刻拿到最新皮肤）。
startSync();
