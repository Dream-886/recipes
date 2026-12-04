import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App.jsx';

// 当成 App 用，不能像网页那样放大缩小。
//
// 浏览器标签页里 viewport 的 user-scalable=no 基本够用，但「添加到主屏幕」
// 后跑的是独立 WebView，那套限制会被忽略，双指一捏照样能缩。所以这里分三路堵：
//   1. gesturestart/change/end —— iOS 独有事件，双指捏合走的就是它；
//   2. 多指 touchmove —— 有的 WebView 不走 gesture，直接按触摸算缩放；
//   3. visualViewport 轮询 —— 前面都没拦住、倍数已经变了，就立刻拉回来。
// 只碰缩放，滚动、点击、长按全部照常，输入框里双击选词也不受影响。
(function lockZoom() {
  const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover';

  const block = (event) => {
    if (event.cancelable) event.preventDefault();
  };

  // 1. iOS 捏合手势
  document.addEventListener('gesturestart', block, { passive: false });
  document.addEventListener('gesturechange', block, { passive: false });
  document.addEventListener('gestureend', block, { passive: false });

  // 2. 多指触摸：两指以上就不给滚，缩放也就没了入口。
  //    只在高倍率下拦，单指滚动完全不受影响。
  document.addEventListener(
    'touchmove',
    (event) => {
      if (event.touches && event.touches.length > 1) block(event);
    },
    { passive: false },
  );

  // 双击放大：可编辑区域的双击选词要留着。
  const editable = (target) =>
    target && target.closest && target.closest('input, textarea, [contenteditable="true"]') !== null;
  document.addEventListener(
    'dblclick',
    (event) => {
      if (editable(event.target)) return;
      block(event);
    },
    { passive: false },
  );

  // 3. 兜底：倍数一旦不等于 1 就把 viewport 重设一遍。
  const forceReset = () => {
    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) viewport.setAttribute('content', VIEWPORT);
  };

  const guard = () => {
    const vv = window.visualViewport;
    if (vv && Math.abs(vv.scale - 1) > 0.01) forceReset();
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', guard);
    window.visualViewport.addEventListener('scroll', guard);
  }
  document.addEventListener('gestureend', forceReset);
  window.addEventListener('resize', guard);
  window.addEventListener('orientationchange', () => setTimeout(forceReset, 120));

  // 独立 WebView 从后台切回来时也可能带着上次的缩放，回来就校一次。
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) setTimeout(guard, 60);
  });
})();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
