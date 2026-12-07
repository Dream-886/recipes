// 下拉刷新：页面滚到顶再往下拖，出现一个跟手的小转圈，松手去拉数据。
//
// 几处刻意的选择：
//   * 用 touch 事件自己算，不依赖浏览器原生的 overscroll（WebView 里时好时坏）；
//   * 位移做了平方衰减，拖得越远越沉，松手前不会一下子甩出去；
//   * 只在页面确实在顶部时才接管，否则正常滚动不受影响；
//   * 刷新失败也把圈收回去，不把用户卡在「正在刷新」上。

import { useCallback, useEffect, useRef, useState } from 'react';

const TRIGGER = 68; // 拉过这个距离松手才刷新
const MAX = 110; // 最多能拉这么远
const DAMP = 0.55;

export default function PullToRefresh({ onRefresh, children, disabled }) {
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState('idle'); // idle | pulling | ready | loading | done
  const startY = useRef(0);
  const active = useRef(false);
  const offsetRef = useRef(0);
  const alive = useRef(true);
  const resetTimer = useRef(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const setPull = useCallback((value) => {
    offsetRef.current = value;
    setOffset(value);
  }, []);

  const settle = useCallback((nextState, hold) => {
    setState(nextState);
    setPull(hold);
  }, [setPull]);

  useEffect(() => {
    if (disabled) return undefined;

    // 页面本身滚的是 documentElement，iOS WebView 里 window.scrollY 有时滞后，
    // 三个都看一遍，任一没到顶就不接管。
    const atTop = () => {
      const positions = [
        window.scrollY,
        document.documentElement ? document.documentElement.scrollTop : 0,
        document.body ? document.body.scrollTop : 0,
      ];
      return Math.max(...positions) <= 0;
    };

    const onStart = (event) => {
      if (state === 'loading') return;
      if (!atTop()) return;
      if (event.touches.length !== 1) return;
      active.current = true;
      startY.current = event.touches[0].clientY;
    };

    const onMove = (event) => {
      if (!active.current) return;
      if (state === 'loading') return;
      if (!atTop()) {
        active.current = false;
        setState('idle');
        setPull(0);
        return;
      }
      const delta = event.touches[0].clientY - startY.current;
      if (delta <= 0) {
        // 往上推：立刻还回去，不跟手，免得页面像粘住一样。
        if (offsetRef.current !== 0) setPull(0);
        setState('idle');
        return;
      }
      // 平方衰减：前段轻快，后段越来越沉。
      const eased = Math.min(MAX, delta * DAMP * (1 - Math.min(delta, 400) / 1200));
      setPull(eased);
      setState(eased >= TRIGGER ? 'ready' : 'pulling');
    };

    const onEnd = () => {
      if (!active.current) return;
      active.current = false;
      if (state === 'loading') return;
      if (offsetRef.current < TRIGGER) {
        setState('idle');
        setPull(0);
        return;
      }
      settle('loading', TRIGGER);
      Promise.resolve()
        .then(() => onRefresh && onRefresh())
        .catch(() => {})
        .then(() => {
          if (!alive.current) return;
          settle('done', TRIGGER);
          resetTimer.current = setTimeout(() => {
            if (!alive.current) return;
            settle('idle', 0);
          }, 700);
        });
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [disabled, onRefresh, setPull, settle, state]);

  const pulling = state !== 'idle';
  const label =
    state === 'ready' ? '松手刷新' :
    state === 'loading' ? '正在刷新…' :
    state === 'done' ? '已更新' :
    state === 'pulling' ? (offset >= TRIGGER * 0.45 ? '继续下拉' : '下拉刷新') : '';

  // 字距跟手张开：拉得越远字越开（0.14em → 0.2em），过阈值后由 CSS 接管定住。
  const spread = Math.min(1, offset / TRIGGER);
  const letterSpacing = state === 'pulling' ? `${(0.14 + spread * 0.06).toFixed(3)}em` : undefined;

  return (
    <>
      <div
        className={`ptr${pulling ? ' on' : ''}${state === 'ready' ? ' ready' : ''}${state === 'loading' ? ' loading' : ''}${state === 'done' ? ' done' : ''}`}
        style={{ height: offset, opacity: Math.min(1, offset / (TRIGGER * 0.7)) }}
        aria-hidden={!pulling}
      >
        <span className="ptr-text" style={letterSpacing ? { letterSpacing } : undefined}>{label}</span>
        <span className="ptr-bars" aria-hidden="true"><i /><i /><i /></span>
      </div>
      <div
        className="ptr-body"
        style={pulling ? { transform: `translate3d(0, ${offset}px, 0)`, transition: active.current ? 'none' : 'transform .52s cubic-bezier(.22,.68,.24,1)' } : undefined}
      >
        {children}
      </div>
    </>
  );
}
