// 登录态：一个模块级的小 store，App 用它决定显示登录页还是菜谱库。
//
// 为什么不用 context：只有 App 根部和一个「我的」页关心登录态，
// 一个订阅式 store 比层层穿 props 简单。刷新页面时先看本地 token，
// 有效就静默续上，用户根本看不到登录页——这就是「记住密码」的效果。

import { useEffect, useState } from 'react';
import { apiLogin, apiLogout, apiMe, apiRegister, apiUpdateProfile, cloudReady, fetchRecipes, getToken, setToken } from './cloud.js';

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

export async function bootstrap() {
  if (!cloudReady() || !getToken()) {
    commit({ ready: true, user: null, stats: null, error: '' });
    return;
  }
  // 和 apiMe 同时发起，不 await 在它这里；App 那边要用的时候再取。
  preloadRecipes = fetchRecipes().catch(() => null);
  try {
    const data = await apiMe();
    commit({ ready: true, user: data.user, stats: data.stats, error: '' });
  } catch (error) {
    if (error && error.status === 401) {
      setToken('');
      preloadRecipes = null;
    }
    // 401 是正常的「没登录」；其它错误是网络/服务器问题，得告诉用户。
    const note = error && error.status === 401 ? '' : '刚才连不上服务器，请再试一次';
    commit({ ready: true, user: null, stats: null, error: note });
  }
}

// 取出启动时那一趟菜谱请求的结果；只给第一次用，之后照常走 fetchRecipes。
export function takePreloaded() {
  const pending = preloadRecipes;
  preloadRecipes = null;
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
    commit({ ready: true, user: data.user, stats: data.stats });
  } catch (error) {
    if (error && error.status === 401) {
      setToken('');
      commit({ ready: true, user: null, stats: null, error: '' });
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
