// ──────────────────────────────────────────────
// 灼记手势模块：边缘右滑返回、长按、双击缩放兜底
// 只负责事件逻辑与阈值，不渲染 DOM，不碰全局样式。
// 样式在 gestures.css 里，由 nemotron-3-ultra 接入 App.jsx。
// ──────────────────────────────────────────────

import { useRef, useState, useCallback } from 'react';
import { haptic } from './haptic.js';

// 阈值
export const SWIPE_BACK_EDGE = 44;        // 左侧触发区宽度（px）
export const SWIPE_BACK_THRESHOLD = 88;   // 触发返回的最小位移（px）
export const LONG_PRESS_MS = 480;         // 长按判定时间（ms）
export const DOUBLE_TAP_GAP = 300;        // 双击缩放兜底间隔（ms）

// 允许边缘右滑返回的页面名单（与 App.jsx 现有逻辑保持一致）
export const SWIPABLE_VIEWS = new Set([
  'detail', 'settings', 'scan', 'editor', 'profile-edit', 'admin', 'points', 'notifications',
]);

/**
 * 边缘右滑返回 Hook。
 *
 * 参数：
 *   enabled  - 是否开启手势（Boolean）
 *   viewName - 当前页面名，用于判断是否可滑返回
 *   onBack   - 触发返回的回调
 *   onDrag   - 拖拽过程中的位移回调 (dx: number) => void，用于驱动视觉反馈
 *
 * 返回：
 *   { handlers, dragX, isDragging }
 *   handlers 可直接展开到容器元素：<div {...handlers}>
 *   dragX    当前拖拽位移（px），配合 inline transform 使用
 *   isDragging 是否正在拖拽（Boolean），用于加 will-change 等
 */
export function useEdgeSwipeBack({ enabled = true, viewName, onBack, onDrag }) {
  const swipe = useRef(null);   // { x, y, dx, active }
  const [dragX, setDragX] = useState(0);

  const cancel = useCallback(() => {
    swipe.current = null;
    setDragX(0);
  }, []);

  const canSwipe = useCallback(() => {
    return enabled && viewName && SWIPABLE_VIEWS.has(viewName);
  }, [enabled, viewName]);

  const handlers = {
    onTouchStart: (event) => {
      if (!canSwipe()) return;
      const touch = event.touches[0];
      swipe.current = {
        x: touch.clientX,
        y: touch.clientY,
        dx: 0,
        active: touch.clientX <= SWIPE_BACK_EDGE,
      };
    },

    onTouchMove: (event) => {
      const state = swipe.current;
      if (!state || !state.active) return;

      const touch = event.touches[0];
      const dx = touch.clientX - state.x;
      const dy = touch.clientY - state.y;

      // 纵向滚动优先：一旦明显在上下滑，放弃手势，不抢页面滚动
      if (dy > 36 && Math.abs(dy) > Math.abs(dx)) {
        cancel();
        return;
      }

      // 只认向右拖拽，且横向位移为主
      if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        state.dx = dx;
        setDragX(dx);
        if (event.cancelable) event.preventDefault();
        if (onDrag) onDrag(dx);
      }
    },

    onTouchEnd: () => {
      const state = swipe.current;
      cancel();
      if (!state || !state.active) return;

      const dx = state.dx;
      if (dx > SWIPE_BACK_THRESHOLD) {
        haptic('light');
        if (onBack) onBack();
      }
    },

    onTouchCancel: cancel,
  };

  return { handlers, dragX, isDragging: Boolean(swipe.current?.active) };
}

/**
 * 长按 Hook（供长按文案、卡片等使用）。
 * 与 components/longPress.js 互补，这里只暴露事件对象，方便在 gestures 统一维护。
 */
export function useLongPress(handler, ms = LONG_PRESS_MS) {
  const timerRef = useRef(null);
  const firedRef = useRef(false);

  const cancel = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  return {
    onTouchStart: () => {
      firedRef.current = false;
      cancel();
      timerRef.current = setTimeout(() => {
        firedRef.current = true;
        handler();
      }, ms);
    },
    onTouchEnd: cancel,
    onTouchMove: cancel,
    onTouchCancel: cancel,
    onContextMenu: (event) => {
      event.preventDefault();
      cancel();
      if (!firedRef.current) {
        firedRef.current = true;
        handler();
      }
    },
    onClickCapture: (event) => {
      if (firedRef.current) {
        event.preventDefault();
        event.stopPropagation();
        firedRef.current = false;
      }
    },
  };
}

/**
 * 双击缩放兜底 Hook。
 * 配合 CSS `touch-action: manipulation` 使用；JS 层再拦一次连续两次 touchend
 * 间隔小于 DOUBLE_TAP_GAP ms 的情况，防止 iOS Safari 双击放大。
 */
export function useDoubleTapGuard({ enabled = true, onGuard }) {
  const lastTap = useRef(0);

  const onTouchEnd = useCallback((event) => {
    if (!enabled) return;
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_GAP) {
      event.preventDefault();
      if (onGuard) onGuard();
    }
    lastTap.current = now;
  }, [enabled, onGuard]);

  return { onTouchEnd };
}