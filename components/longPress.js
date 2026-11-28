import { useRef } from 'react';

// 长按检测：手机上 touchstart 起计时 480ms，桌面上靠 contextmenu。
// 长按触发后，紧跟着的 click 会被拦掉，免得又把详情页打开。
export function useLongPress(handler, ms = 480) {
  const timerRef = useRef(null);
  const firedRef = useRef(false);

  const cancel = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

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
