// 烹饪模式：做菜时手上沾油，字要大、屏幕不能灭、步骤能左右翻。
//
// 常亮屏（Wake Lock）的真实约束（本机 iOS 18.7 WebView 实测，别按理想情况设计）：
//   · navigator.wakeLock 存在，页面可见时 request('screen') 能拿到锁；
//   · 页面不可见时 request() 直接 reject，错误信息 "Document is hidden"；
//   · 页面切到后台时已有的锁被系统释放（触发 release 事件）；
//   · 所以必须在「用户点进烹饪模式」这个手势里申请，可见时补申请。
//
// 拿不到锁时的降级（实测结论）：
//   · 静音视频兜底不可靠 —— 这个 WebView 里 video 元素对任何格式都报
//     error.code 4（无法解码），哪怕 canPlayType 说支持；
//   · 静音音频兜底也不可靠 —— 本机没有音频设备时 AudioContext 永远停在
//     suspended，时钟不推进；
//   · 所以三级降级：Wake Lock → 视频 → 都不行就明确告知用户
//     「屏幕会自动熄灭」，并在他切回前台时补申请。诚实告知比假装能用强。

import { useEffect, useState } from 'react';

let sentinel = null;
let keepAliveVideo = null;
const listeners = new Set();
let current = { active: false, wakeLock: false, video: false };

function notify() {
  listeners.forEach((listener) => listener({ ...current }));
}

function setState(patch) {
  current = { ...current, ...patch };
  notify();
}

function clearVideo() {
  if (!keepAliveVideo) return;
  try {
    keepAliveVideo.pause();
    keepAliveVideo.removeAttribute('src');
    keepAliveVideo.load();
    keepAliveVideo.remove();
  } catch {}
  keepAliveVideo = null;
}

function clearSentinel() {
  if (!sentinel) return;
  try {
    sentinel.release();
  } catch {}
  sentinel = null;
}

/// 释放所有常亮资源。退出烹饪模式时必须调用，否则锁会泄漏到别的页面。
export function releaseWakeLock() {
  clearSentinel();
  clearVideo();
  setState({ wakeLock: false, video: false });
}

/// 用一段静音循环视频兜底，让 WebKit 认为在播媒体、屏幕不熄灭。
/// 返回 true 表示这段视频**确实在播**；播不起来就清掉并返回 false。
function startVideoFallback() {
  let video = null;
  try {
    video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.setAttribute('aria-hidden', 'true');
    // 一段 1x1 的极小视频，占位用；只要它在播，屏幕就不会自动熄灭。
    video.src =
      'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAAht1YXRlAAA=';
    video.style.cssText =
      'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px;';
    document.body.appendChild(video);
  } catch {
    return false;
  }

  const fail = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    } catch {}
    if (keepAliveVideo === video) {
      keepAliveVideo = null;
      setState({ video: false });
    }
    return false;
  };

  // 解码失败（error 事件）时立刻撤掉。
  video.addEventListener('error', fail);

  let playing = false;
  try {
    const played = video.play();
    if (played === undefined || played === null) {
      playing = true;
    } else if (typeof played.then === 'function') {
      // play() 返回 Promise：等它 resolve 才算真的在播。
      played.then(
        () => {
          playing = true;
          if (keepAliveVideo !== video) {
            // 已经放弃了（比如用户提前退出），别再把它挂回状态里。
            return;
          }
          setState({ video: true });
        },
        () => {
          fail();
        },
      );
    } else {
      playing = true;
    }
  } catch {
    return fail();
  }

  if (!playing) {
    // 同步就失败了（比如没有媒体支持），立刻撤掉。
    fail();
    return false;
  }

  keepAliveVideo = video;
  // 解码失败是异步的，等一小会儿再确认它还在。
  setTimeout(() => {
    if (keepAliveVideo !== video) return;
    if (video.error || video.paused) {
      fail();
      return;
    }
    setState({ video: true });
  }, 300);

  return true;
}

/// 申请常亮。必须在用户手势里调用。
/// 返回实际用上的方案：'wakeLock' | 'video' | 'none'
export async function requestWakeLock() {
  clearSentinel();
  clearVideo();
  setState({ wakeLock: false, video: false });

  // 首选 Wake Lock。
  if (typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
    try {
      sentinel = await navigator.wakeLock.request('screen');
      setState({ wakeLock: true, video: false, active: true });
      // 页面切到后台时锁会被释放，回来要自己补上。
      sentinel.addEventListener('release', () => {
        sentinel = null;
        setState({ wakeLock: false });
      });
      return 'wakeLock';
    } catch {
      sentinel = null;
    }
  }

  // 次选：静音视频。等一小会儿确认它真的在播，算不上的话就不算。
  if (startVideoFallback()) {
    setState({ video: true, active: true });
    return 'video';
  }

  // 都拿不到：仍然算「已进入烹饪模式」，这样回来时还会再试一次。
  setState({ wakeLock: false, video: false, active: true });
  return 'none';
}

/// 页面重新可见时补申请（锁在后台被系统释放了）。
/// 组件只要在进入烹饪模式时调一次 requestWakeLock()，
/// 再把本函数挂到 visibilitychange 上就行。
export function reattachWakeLock() {
  if (!current.active) return;
  if (current.wakeLock) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  requestWakeLock().catch(() => {});
}

/// 挂上「页面回来就补锁」的监听，返回解绑函数。
/// 组件卸载时调用它，避免监听泄漏。
export function watchVisibility() {
  if (typeof document === 'undefined') return () => {};
  const onChange = () => {
    if (document.visibilityState === 'visible') reattachWakeLock();
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

/// 组件里用这个：知道当前常亮用的是什么方案。
export function useWakeLockState() {
  const [value, setValue] = useState({ ...current });
  useEffect(() => {
    listeners.add(setValue);
    setValue({ ...current });
    return () => listeners.delete(setValue);
  }, []);
  return value;
}

// ── 左右滑的边界 ────────────────────────────────────────

const SWIPE_MIN = 48; // 横向位移超过这么多像素才算「滑」
const SWIPE_MAX_VY = 60; // 纵向位移比横向大，就不当作横向滑动

/// 判断一次手势是「滑到上一步」「滑到下一步」还是不触发。
/// 返回 'prev' | 'next' | null
export function swipeDirection({ dx, dy }) {
  const horizontal = Math.abs(dx || 0);
  const vertical = Math.abs(dy || 0);
  if (horizontal < SWIPE_MIN) return null;
  // 纵向位移更大 → 用户在上下翻，不该被劫持成左右滑。
  if (vertical > horizontal) return null;
  if (vertical > SWIPE_MAX_VY) return null;
  return dx < 0 ? 'next' : 'prev';
}

/// 步骤在整道菜里的位置（1 起），给「第 3 / 5 步」用。
export function stepPosition(index, total) {
  if (!Number.isFinite(index) || !total) return { current: 0, total: 0 };
  return { current: index + 1, total };
}

/// 步骤文字按字号分档：大字模式下长句要降一档，否则一屏放不下。
/// 返回 CSS 的 font-size 值。
export function stepFontSize(length) {
  if (length <= 30) return '30px';
  if (length <= 60) return '26px';
  if (length <= 100) return '23px';
  return '21px';
}
