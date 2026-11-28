// 步骤计时器：模块级单例，切页面、切 App 都还在跑。
//
// 关键点一：剩余时间一律用「截止时间戳 - 现在」算，不做逐秒递减。
// App 切到后台时 setTimeout 会被节流、rAF 会停，递减式计时器回来会少跳或多跳；
// 用时间戳算就不受影响。
//
// 关键点二：到点提醒由模块自己盯着（见文件末尾的看门狗），不挂在任何组件上。
// 组件只负责显示。这样面板一关、切到别的页面，声音照样会响。

import { useEffect, useState } from 'react';

let timer = null;
const listeners = new Set();
let audioContext = null;

function notify() {
  listeners.forEach((listener) => listener(timer));
}

/// 当前计时器状态；没有就是 null。
export function getTimer() {
  if (!timer) return null;
  if (!timer.running) return { ...timer, remainingMs: timer.remainingMs || 0 };
  const remainingMs = Math.max(0, (timer.deadline || 0) - Date.now());
  return { ...timer, remainingMs };
}

function commit(next) {
  timer = next;
  syncWatchdog();
  notify();
}

/// 开始计时（会替换已有的计时器）。
export function startTimer({ recipeId, stepIndex, label, seconds }) {
  const total = Math.max(1, Math.round(Number(seconds) || 0)) * 1000;
  const next = {
    recipeId: recipeId || '',
    stepIndex: Number.isFinite(stepIndex) ? stepIndex : -1,
    label: label || '',
    seconds: Math.round(total / 1000),
    deadline: Date.now() + total,
    remainingMs: total,
    running: true,
  };
  expiredNotified = false;
  commit(next);
  ensureAudio();
  return next;
}

export function pauseTimer() {
  if (!timer || !timer.running) return getTimer();
  const remainingMs = Math.max(0, (timer.deadline || 0) - Date.now());
  commit({ ...timer, running: false, deadline: null, remainingMs });
  return getTimer();
}

export function resumeTimer() {
  if (!timer || timer.running) return getTimer();
  const remainingMs = Math.max(1000, timer.remainingMs || 0);
  expiredNotified = false;
  commit({ ...timer, running: true, deadline: Date.now() + remainingMs });
  ensureAudio();
  return getTimer();
}

/// 回到最初的时长重新倒数。
export function resetTimer() {
  if (!timer) return null;
  const total = (timer.seconds || 0) * 1000;
  expiredNotified = false;
  commit({ ...timer, running: true, deadline: Date.now() + total, remainingMs: total });
  ensureAudio();
  return getTimer();
}

export function stopTimer() {
  if (!timer) return;
  expiredNotified = false;
  commit(null);
}

// ── 到点提醒 ────────────────────────────────────────────

/// 提示音必须在用户手势里把 AudioContext 唤醒，否则 iOS 到点时是静音的。
///
/// resume() 返回的 Promise 可能被拒（设备没有音频输出、音频被系统占用、
/// 自动化 WebView 里没有音频设备等）。这个拒绝如果不接住就会变成
/// 未处理的 Promise 拒绝，把整页带崩，所以必须 catch 掉。
export function ensureAudio() {
  try {
    if (!audioContext) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      audioContext = new Ctor();
    }
    if (audioContext.state === 'suspended' && audioContext.resume) {
      const resuming = audioContext.resume();
      // resume() 既可能返回 Promise 也可能返回 undefined，两种都要接住。
      if (resuming && typeof resuming.catch === 'function') {
        resuming.catch(() => {
          // 音频起不来不算错，计时照走，只是没有提示音。
        });
      }
    }
    return audioContext;
  } catch {
    return null;
  }
}

/// 三短一长。到点时调用。任何一步失败都只是没声音，不该影响别的。
export function playChime() {
  try {
    const context = ensureAudio();
    if (!context) return false;
    const now = context.currentTime;
    const notes = [
      { at: 0, length: 0.14 },
      { at: 0.2, length: 0.14 },
      { at: 0.4, length: 0.14 },
      { at: 0.72, length: 0.42 },
    ];
    for (const note of notes) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, now + note.at);
      gain.gain.setValueAtTime(0.0001, now + note.at);
      gain.gain.exponentialRampToValueAtTime(0.25, now + note.at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.at + note.length);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + note.at);
      oscillator.stop(now + note.at + note.length + 0.02);
    }
    // 有震动就震一下；iOS Safari 没有这个 API，忽略即可。
    if (navigator.vibrate) {
      try {
        navigator.vibrate([200, 120, 200, 120, 500]);
      } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

// ── 订阅 ────────────────────────────────────────────────

export function onTimerChange(listener) {
  listeners.add(listener);
  listener(getTimer());
  return () => listeners.delete(listener);
}

/// 组件里用这个：状态变化时重渲染。
export function useTimer() {
  const [value, setValue] = useState(getTimer());
  useEffect(() => {
    const listener = (next) => setValue(next);
    listeners.add(listener);
    setValue(getTimer());
    return () => listeners.delete(listener);
  }, []);
  return value;
}

/// 组件里用这个：每 200ms 刷新一次剩余时间，纯粹给界面显示用。
///
/// 注意：这里**不负责响铃**。到点的声音由模块级的看门狗统一负责，
/// 所以面板开着开着关掉、切到别的页面，声音都照样会响；
/// 也不会因为界面和模块各响一次而变成双响。
export function useCountdown(active) {
  const [remainingMs, setRemainingMs] = useState(() => {
    const current = getTimer();
    return current ? current.remainingMs : 0;
  });
  useEffect(() => {
    if (!active) return undefined;
    setRemainingMs(getTimer() ? getTimer().remainingMs : 0);
    const handle = setInterval(() => {
      const current = getTimer();
      setRemainingMs(current ? current.remainingMs : 0);
    }, 200);
    return () => clearInterval(handle);
  }, [active]);
  return remainingMs;
}

// ── 到点看门狗 ──────────────────────────────────────────
//
// 到点必须由模块自己盯着，不能挂在面板上：面板一关（active 变 false），
// 提示音就没人响了——用户切走页面时反而收不到提醒，这不对。
// 看门狗跟计时器走，跟界面在不在没关系。

let watchdog = null;
let expiredNotified = false;

function stopWatchdog() {
  if (watchdog) {
    clearInterval(watchdog);
    watchdog = null;
  }
}

function startWatchdog() {
  if (watchdog) return;
  watchdog = setInterval(() => {
    if (!timer || !timer.running) return;
    if ((timer.deadline || 0) - Date.now() > 0) return;
    fireExpired();
  }, 250);
}

/// 计时器在跑就看着，停了/没了就歇着——省得空转。
function syncWatchdog() {
  if (timer && timer.running) startWatchdog();
  else stopWatchdog();
}

/// 到点：响一次，计时器停住。只可能发生一次。
function fireExpired() {
  if (!timer || expiredNotified) return;
  if (timer.running && (timer.deadline || 0) - Date.now() > 0) return;
  expiredNotified = true;
  playChime();
  commit({ ...timer, running: false, deadline: null, remainingMs: 0 });
}
