// 触感反馈：iOS Safari 没有 Vibration API，网页版拿不到震动；
// 有能力的宿主（Mini App 壳 / Android 浏览器）会走 navigator.vibrate，没有就静默降级。
// 调用点只用在高频、有确认意义的小动作上，别到处震。

import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

// 三档：轻（切页、开关）、中（保存成功）、重（删除这类不可逆操作）。
// warning 是两段短震，用来区分「需要留意」的提示。
const LEVELS = {
  light: 10,
  medium: 18,
  heavy: 30,
  strong: 30, // 旧调用点沿用这个写法
  warning: [14, 40, 14],
};

// 连点的时候只震第一下：40ms 内的重复调用直接吞掉，避免震成一串。
const GAP_MS = 40;
let lastAt = 0;

export function haptic(kind = 'light') {
  try {
    const now = Date.now();
    if (now - lastAt < GAP_MS) return false;
    lastAt = now;
    if (Capacitor.isNativePlatform()) {
      if (kind === 'warning') {
        Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      } else if (kind === 'medium') {
        Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
      } else if (kind === 'heavy' || kind === 'strong') {
        Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
      } else {
        Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      }
      return true;
    }
    const api = typeof navigator !== 'undefined' ? navigator.vibrate : undefined;
    if (typeof api !== 'function') return false;
    const ms = LEVELS[kind] || LEVELS.light;
    return api.call(navigator, ms) !== false;
  } catch {
    return false;
  }
}

export function canHaptic() {
  try {
    if (Capacitor.isNativePlatform()) return true;
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  } catch {
    return false;
  }
}
