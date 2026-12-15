// 登录态：一个模块级的小 store，App 用它决定显示登录页还是菜谱库。
//
// 为什么不用 context：只有 App 根部和一个「我的」页关心登录态，
// 一个订阅式 store 比层层穿 props 简单。刷新页面时先看本地 token，
// 有效就静默续上，用户根本看不到登录页——这就是「记住密码」的效果。

import { useEffect, useState } from 'react';
import { apiLogin, apiLogout, apiMe, apiRegister, apiUpdateProfile, cloudReady, fetchRecipes, fetchSiteConfig, getToken, setToken, unreadNotifications } from './cloud.js';

let state = { ready: false, user: null, stats: null, error: '' };
const listeners = new Set();

function commit(next) {
  state = next;
  listeners.forEach((listener) => listener(state));
}

// 启动时并行做的事：校验登录态、拉菜谱。两件事本来是要一前一后的
// （没登录就不该拉菜谱），但启动时本地已经有 token，请求头能直接带上，
// 所以可以让它们一起飞——省掉一整个网络来回，弱网下差别很明显。
let preloadRecipes = null;
// 首页 hero 和红点用的两个小接口，也一起飞：它们本来要等 apiMe 返回、App 挂载后才发，
// 变成第二趟网络来回；提前到启动时发，返回时省掉一整趟。
let preloadSiteConfig = null;
let preloadUnread = null;

export async function bootstrap() {
  if (!cloudReady() || !getToken()) {
    commit({ ready: true, user: null, stats: null, error: '' });
    return;
  }

  // 先读本地缓存，有缓存直接进主页，不等网络
  const cached = readCachedUser();
  if (cached) {
    commit({ ready: true, user: cached.user, stats: cached.stats, error: '', degraded: true });
  }

  // 和 apiMe 同时发起，不 await 在它这里；App 那边要用的时候再取。
  preloadRecipes = fetchRecipes().catch(() => null);
  preloadSiteConfig = fetchSiteConfig().catch(() => null);
  preloadUnread = unreadNotifications().catch(() => null);

  // 启动页最多等 1.5 秒，之后用缓存放行；但后台继续跑 apiMe，成功再静默刷新
  const timeoutPromise = new Promise((resolve) =>
    setTimeout(() => resolve({ timeout: true }), 1500)
  );

  const raceResult = await Promise.race([apiMe().then(d => ({ data: d })), timeoutPromise]);

  if (raceResult.data) {
    // 1.5 秒内成功：写入缓存，清除降级标记
    writeCachedUser(raceResult.data.user, raceResult.data.stats);
    commit({ ready: true, user: raceResult.data.user, stats: raceResult.data.stats, error: '', degraded: false });
  } else if (cached) {
    // 超时但有缓存：先进主页，降级模式；后台继续等 apiMe
    commit({ ready: true, user: cached.user, stats: cached.stats, error: '网络不稳，已离线可用', degraded: true });
    // 后台静默重试 apiMe，成功则刷新缓存并清除降级
    apiMe().then(data => {
      writeCachedUser(data.user, data.stats);
      commit({ ready: true, user: data.user, stats: data.stats, error: '', degraded: false });
    }).catch(err => {
      if (err && err.status === 401) {
        setToken('');
        clearCachedUser();
        commit({ ready: true, user: null, stats: null, error: '' });
      }
    });
  } else {
    // 超时且无缓存：给提示但不清 user（token 还在）
    commit({ ready: true, user: null, stats: null, error: '连接超时，点击重试', degraded: false });
    // 后台继续等 apiMe
    apiMe().then(data => {
      writeCachedUser(data.user, data.stats);
      commit({ ready: true, user: data.user, stats: data.stats, error: '', degraded: false });
    }).catch(err => {
      if (err && err.status === 401) {
        setToken('');
        clearCachedUser();
        commit({ ready: true, user: null, stats: null, error: '' });
      }
    });
  }
}

// 缓存 key 带 userId，防切换账号串号
function cacheKey(userId) {
  return `recipes.cachedUser.${userId}`;
}

function readCachedUser() {
  try {
    const token = getToken();
    if (!token) return null;
    // 同一台设备可能登录过多个账号；优先读最后使用的那个，别拿别人的缓存先顶上。
    const activeId = localStorage.getItem('recipes.activeUser') || '';
    if (activeId) {
      const raw = localStorage.getItem(cacheKey(activeId));
      if (raw) {
        const data = JSON.parse(raw || '{}');
        if (data.user && data.user.id === activeId) return data;
      }
    }
    // 没有 activeUser 标记时（老版本升级上来），只有本机只缓存过一个账号才敢直接信；
    // 多个账号并存时宁可多等一次 apiMe 校验，也别把别人的账号先顶上来。
    const matches = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('recipes.cachedUser.')) matches.push(key);
    }
    if (matches.length === 1) {
      const data = JSON.parse(localStorage.getItem(matches[0]) || '{}');
      if (data.user && data.user.id) return data;
    }
  } catch {}
  return null;
}

function writeCachedUser(user, stats) {
  try {
    if (!user || !user.id) return;
    localStorage.setItem('recipes.activeUser', user.id);
    localStorage.setItem(cacheKey(user.id), JSON.stringify({ user, stats, at: Date.now() }));
  } catch {}
}

function clearCachedUser() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('recipes.cachedUser.')) localStorage.removeItem(key);
    }
  } catch {}
}

// 取出启动时那一趟菜谱请求的结果；只给第一次用，之后照常走 fetchRecipes。
export function takePreloaded() {
  const pending = preloadRecipes;
  preloadRecipes = null;
  return pending;
}

export function takePreloadedSiteConfig() {
  const pending = preloadSiteConfig;
  preloadSiteConfig = null;
  return pending;
}

export function takePreloadedUnread() {
  const pending = preloadUnread;
  preloadUnread = null;
  return pending;
}

export async function signIn({ username, password }) {
  const data = await apiLogin({ username, password });
  commit({ ready: true, user: data.user, stats: null, error: '' });
  refresh();
  return data.user;
}

// 注册不立刻进 App：先把恢复码亮给用户看。token 已经写进本地了，
// 就算这时候关掉再打开，下次也会自动登录。
export async function signUp({ username, password, nick, code }) {
  // 邀请码必须一路带到接口上，否则开了「邀请码」模式就永远注册不进来。
  return apiRegister({ username, password, nick, code });
}

// 用户看完成恢复码、点「进菜谱库」之后才正式进入。
export function adoptSession(data) {
  commit({ ready: true, user: (data && data.user) || null, stats: null, error: '' });
  refresh();
}

export async function signOut() {
  await apiLogout();
  commit({ ready: true, user: null, stats: null, error: '' });
}

// 改昵称 / 换头像：存完直接更新本地这份，界面马上变。
export async function saveProfile(payload) {
  const data = await apiUpdateProfile(payload);
  commit({ ...state, ready: true, user: data.user });
  return data.user;
}

export async function refresh() {
  if (!state.user) return;
  try {
    const data = await apiMe();
    writeCachedUser(data.user, data.stats);
    commit({ ready: true, user: data.user, stats: data.stats, degraded: false });
  } catch (error) {
    if (error && error.status === 401) {
      setToken('');
      clearCachedUser();
      commit({ ready: true, user: null, stats: null, error: '' });
    } else {
      // 网络错误：保留 user，标记降级
      commit({ ...state, degraded: true, error: '网络不稳，已离线可用' });
    }
  }
}

export function useAuth() {
  const [value, setValue] = useState(state);
  useEffect(() => {
    listeners.add(setValue);
    setValue(state);
    if (!state.ready) bootstrap();
    return () => listeners.delete(setValue);
  }, []);
  return value;
}
