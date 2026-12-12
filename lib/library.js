// 收藏 + 「做过」记录：优先跟账号走云端（D1），本地 localStorage 做缓存和离线兜底。
//
// 数据流：
//   1. 登录/切换账号后调用 init(userId)，从云端拉 favorites/cookLog，合并进本地缓存。
//   2. toggleFavorite / recordCook 先写本地（立即响应），再异步推云端；失败时下次登录重试。
//   3. 断网时只读写本地，恢复后下次登录会自动对齐。
//   4. 导出/导入备份时，library 字段继续走本地缓存（与 backup.js 兼容）。
//
// 对外接口与原来完全一致，调用方（App.jsx、FavoriteButton.jsx、Detail.jsx）无需改动。

import { useEffect, useState } from 'react';
import { fetchFavorites, saveFavorites, fetchCookLog, saveCookLog } from './cloud.js';

const KEY = 'recipes.library';

const EMPTY = { favorites: [], cookLog: [] };

let current = EMPTY;
let currentUserId = '';
const listeners = new Set();
let pendingSync = false;
let syncPromise = Promise.resolve();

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

// 登录/切换账号时调用：从云端拉取，与本地缓存合并（云端为准，本地有但云端没有的也保留）。
export async function init(userId) {
  if (userId === currentUserId) return current;
  currentUserId = userId;
  if (!userId) {
    current = read();
    listeners.forEach((listener) => listener(current));
    return current;
  }

  const local = read();
  let remoteFavorites = [];
  let remoteCookLog = [];
  try {
    const [favRes, cookRes] = await Promise.all([
      fetchFavorites().catch(() => null),
      fetchCookLog().catch(() => null),
    ]);
    remoteFavorites = Array.isArray(favRes && favRes.favorites) ? favRes.favorites : [];
    remoteCookLog = Array.isArray(cookRes && cookRes.cookLog) ? cookRes.cookLog : [];
  } catch {
    // 云端拿不到就只用本地
  }

  const mergedFavorites = [...local.favorites];
  const seen = new Set(mergedFavorites.map((item) => item.id));
  for (const item of remoteFavorites) {
    if (!seen.has(item.id)) {
      mergedFavorites.push(item);
      seen.add(item.id);
    }
  }

  commit({ favorites: mergedFavorites, cookLog: [...local.cookLog, ...remoteCookLog] });
  return current;
}

// 把本地缓存推到云端（失败时静默，下次登录再试）。
async function pushToCloud() {
  if (!currentUserId || pendingSync) return;
  pendingSync = true;
  try {
    await Promise.all([
      saveFavorites(current.favorites).catch(() => {}),
      saveCookLog(current.cookLog).catch(() => {}),
    ]);
  } finally {
    pendingSync = false;
  }
}

// 触发异步云端同步，不阻塞 UI。
function syncToCloud() {
  syncPromise = syncPromise.then(() => pushToCloud());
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
  syncToCloud();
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
  syncToCloud();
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
  syncToCloud();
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
    syncToCloud();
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
  syncToCloud();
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