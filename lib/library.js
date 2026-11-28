// 收藏 + 「做过」记录：存在 localStorage 里，和菜谱数据分开。
//
// 为什么分开放：App.jsx 保存菜谱时是拿显式字段重建对象的，没列上的字段会被丢掉。
// 收藏要是存在菜谱对象上，每编辑一次菜谱收藏就没了。分开存两边都不受影响，
// 切换收藏也不用写数据库、不用等异步。

import { useEffect, useState } from 'react';

const KEY = 'recipes.library';

const EMPTY = { favorites: [], cookLog: [] };

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '{}');
    const favorites = Array.isArray(stored.favorites)
      ? stored.favorites.filter((item) => item && typeof item.id === 'string' && item.id)
      : [];
    const cookLog = Array.isArray(stored.cookLog)
      ? stored.cookLog.filter((item) => item && typeof item.id === 'string' && item.id)
      : [];
    return { favorites, cookLog };
  } catch {
    return { ...EMPTY };
  }
}

let current = read();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch (error) {
    console.warn('[library]', error);
  }
}

function commit(next) {
  current = next;
  persist();
  listeners.forEach((listener) => listener(current));
}

export function getFavorite(id) {
  return current.favorites.some((item) => item.id === id);
}

export function isFavorite(id) {
  return getFavorite(id);
}

export function toggleFavorite(id) {
  if (!id) return false;
  const has = getFavorite(id);
  const favorites = has
    ? current.favorites.filter((item) => item.id !== id)
    : [{ id, at: Date.now() }, ...current.favorites];
  commit({ ...current, favorites });
  return !has;
}

/// 收藏列表：最近收藏的排前面。
export function listFavorites() {
  return [...current.favorites].sort((a, b) => (b.at || 0) - (a.at || 0));
}

/// 记一次「做过」。同一条菜谱可以反复记，每次追加一条。
export function recordCook(id) {
  if (!id) return 0;
  const cookLog = [...current.cookLog, { id, at: Date.now() }];
  commit({ ...current, cookLog });
  return cookLog.filter((item) => item.id === id).length;
}

/// 这道菜做过几次、上次什么时候做的。
export function cookStats(id) {
  const records = current.cookLog.filter((item) => item.id === id);
  const times = records.map((item) => item.at || 0).sort((a, b) => b - a);
  return { count: times.length, lastAt: times[0] || 0 };
}

/// 最近做过的菜谱：同一道菜只出现一次，按最近一次做的时间倒序。
export function listRecentlyCooked(limit = 12) {
  const byId = new Map();
  for (const item of current.cookLog) {
    const existing = byId.get(item.id);
    if (!existing || (item.at || 0) > (existing.lastAt || 0)) {
      byId.set(item.id, { id: item.id, count: existing ? existing.count + 1 : 1, lastAt: item.at || 0 });
    } else {
      existing.count += 1;
    }
  }
  return [...byId.values()].sort((a, b) => b.lastAt - a.lastAt).slice(0, limit);
}

/// 删掉一道菜谱时，把它从收藏和做过记录里清掉。
export function forgetRecipe(id) {
  const favorites = current.favorites.filter((item) => item.id !== id);
  const cookLog = current.cookLog.filter((item) => item.id !== id);
  if (favorites.length === current.favorites.length && cookLog.length === current.cookLog.length) return;
  commit({ ...current, favorites, cookLog });
}

/// 导出给备份用。
export function exportLibrary() {
  return { favorites: listFavorites(), cookLog: [...current.cookLog] };
}

/// 导入备份。merge＝并集，replace＝整体替换。
export function importLibrary(data, mode = 'merge') {
  const incoming = data || {};
  const favorites = Array.isArray(incoming.favorites) ? incoming.favorites.filter((item) => item && item.id) : [];
  const cookLog = Array.isArray(incoming.cookLog) ? incoming.cookLog.filter((item) => item && item.id) : [];
  if (mode === 'replace') {
    commit({ favorites, cookLog });
    return;
  }
  const seen = new Set(current.favorites.map((item) => item.id));
  const mergedFavorites = [...current.favorites];
  for (const item of favorites) {
    if (!seen.has(item.id)) {
      mergedFavorites.push(item);
      seen.add(item.id);
    }
  }
  commit({ favorites: mergedFavorites, cookLog: [...current.cookLog, ...cookLog] });
}

export function useLibrary() {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    setValue(current);
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
