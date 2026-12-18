// 原生 App（Capacitor iOS / Android）适配：
//   · 状态栏样式跟随深浅色 / 皮肤
//   · 系统分享面板（链接 / 图片文件）
//   · 安卓物理返回键交给 App 处理
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';

const ZhuojiSafeArea = registerPlugin('ZhuojiSafeArea');

export function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform() {
  try {
    return Capacitor.getPlatform();
  } catch {
    return 'web';
  }
}

export function syncStatusBar() {
  if (!isNative()) return;
  try {
    const root = document.documentElement;
    const dark = root.dataset.dark === '1';
    const skin = root.dataset.skin || 'paper';
    StatusBar.setStyle({ style: dark ? Style.Light : Style.Dark }).catch(() => {});
    if (nativePlatform() === 'android') {
      const bg = dark ? '#141110' : skin === 'pocket' ? '#fbf9fa' : skin === 'glass' ? '#fffaf6' : '#faf5ec';
      StatusBar.setBackgroundColor({ color: bg }).catch(() => {});
    }
  } catch {}
}

// iOS WKWebView 里 env(safe-area-inset-*) 有时一直是 0，改为向原生读取安全区，
// 写进 CSS 变量 --app-safe-*，页面样式里用 var(--app-safe-*, env(...)) 优先取它。
export async function applyNativeSafeArea() {
  if (!isNative() || nativePlatform() !== 'ios') return;
  try {
    const insets = await ZhuojiSafeArea.getInsets();
    const root = document.documentElement;
    const top = Number(insets && insets.top) || 0;
    const bottom = Number(insets && insets.bottom) || 0;
    const left = Number(insets && insets.left) || 0;
    const right = Number(insets && insets.right) || 0;
    if (top > 0) root.style.setProperty('--app-safe-top', `${top}px`);
    if (bottom > 0) root.style.setProperty('--app-safe-bottom', `${bottom}px`);
    if (left > 0) root.style.setProperty('--app-safe-left', `${left}px`);
    if (right > 0) root.style.setProperty('--app-safe-right', `${right}px`);
  } catch {}
}

export function initNative() {
  if (!isNative()) return () => {};
  syncStatusBar();
  applyNativeSafeArea();
  const timers = [setTimeout(applyNativeSafeArea, 300), setTimeout(applyNativeSafeArea, 1200)];
  const onResize = () => setTimeout(applyNativeSafeArea, 60);
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  let observer = null;
  let mq = null;
  try {
    observer = new MutationObserver(syncStatusBar);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-dark', 'data-skin'] });
    mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', syncStatusBar);
  } catch {}
  return () => {
    try {
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      observer?.disconnect();
      mq?.removeEventListener?.('change', syncStatusBar);
    } catch {}
  };
}

export async function onNativeBack(handler) {
  if (!isNative()) return () => {};
  try {
    const sub = await CapApp.addListener('backButton', () => handler());
    return () => {
      try {
        sub.remove();
      } catch {}
    };
  } catch {
    return () => {};
  }
}

export async function exitNativeApp() {
  if (!isNative()) return;
  try {
    await CapApp.exitApp();
  } catch {}
}

function isCancel(error) {
  const message = String((error && (error.message || error.name)) || error || '');
  return /cancel|abort|dismiss/i.test(message) || (error && error.message === 'Share canceled');
}

export async function shareUrl({ title, text, url }) {
  if (isNative()) {
    try {
      await Share.share({ title, text, url, dialogTitle: title });
      return 'shared';
    } catch (error) {
      return isCancel(error) ? 'cancelled' : 'failed';
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (error) {
      return isCancel(error) ? 'cancelled' : 'failed';
    }
  }
  return 'failed';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

// 把图片写进缓存目录，再调系统分享面板（可发给朋友，也可在 iOS 里“存储图像”）。
export async function shareFileNative(blob, title, fileName = 'zhuoji.png') {
  if (!isNative()) return 'failed';
  try {
    const base64 = await blobToBase64(blob);
    const safe = String(fileName).replace(/[^\w.-]/g, '_') || 'zhuoji.png';
    const path = `zhuoji-${Date.now()}-${safe}`;
    const saved = await Filesystem.writeFile({ path, data: base64, directory: Directory.Cache });
    await Share.share({ title, files: [saved.uri], dialogTitle: title });
    return 'shared';
  } catch (error) {
    return isCancel(error) ? 'cancelled' : 'failed';
  }
}
