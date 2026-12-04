import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App.jsx';

// 当成 App 用，不能像网页那样放大缩小。
// iOS Safari 不认 user-scalable=no，还得把缩放事件拦掉：
//   * gesturestart / gesturechange 是 iOS 独有的事件，双指捏合靠它缩放；
//   * 双击会放大，靠拦第二次 tap 解决；
//   * 有些机型（尤其 WebView）会在多指触摸时缩放，dblclick + touchmove 也一起管住。
// 只影响缩放，滚动和点击都照常，输入框里的双击选词也不受影响。
(function lockZoom() {
  const block = (event) => {
    if (event.cancelable) event.preventDefault();
  };
  document.addEventListener('gesturestart', block, { passive: false });
  document.addEventListener('gesturechange', block, { passive: false });
  document.addEventListener('gestureend', block, { passive: false });

  // 只拦「可编辑区域以外」的双击缩放；输入框里双击选词要留着。
  const editable = (target) =>
    target && (target.closest('input, textarea, [contenteditable="true"]') !== null);
  document.addEventListener(
    'dblclick',
    (event) => {
      if (editable(event.target)) return;
      block(event);
    },
    { passive: false },
  );

  // 极少数 WebView 不给 preventDefault 的机会，缩放倍数已经变了就手动拉回来。
  const reset = () => {
    const viewport = document.querySelector('meta[name="viewport"]');
    if (!viewport) return;
    viewport.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1, minimum-scale=1, user-scalable=no, viewport-fit=cover',
    );
  };
  document.addEventListener('gestureend', reset);
  window.addEventListener('resize', () => {
    if (window.visualViewport && window.visualViewport.scale > 1.01) reset();
  });
})();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
