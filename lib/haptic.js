// 触感反馈：iOS Safari 没有 Vibration API，网页版拿不到震动；
// 有能力的宿主（Mini App 壳 / Android 浏览器）会走 navigator.vibrate，没有就静默降级。
// 调用点只用在高频、有确认意义的小动作上，别到处震。

export function haptic(kind = 'light') {
  try {
    const api = typeof navigator !== 'undefined' ? navigator.vibrate : undefined;
    if (typeof api !== 'function') return false;
    const ms = kind === 'strong' ? 24 : kind === 'warning' ? [14, 40, 14] : 10;
    return api.call(navigator, ms) !== false;
  } catch {
    return false;
  }
}

export function canHaptic() {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  } catch {
    return false;
  }
}
