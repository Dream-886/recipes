// 浮层统一挂到 body 上。
// 各页面的容器（.settings / .detail 等）都带 z-index:1，会形成层叠上下文，
// 里面的 .sheet 再大的 z-index 也压不过底部 tab 栏，底部按钮就会被 tab 栏盖掉一半。
// 挂到 body 才能保证浮层始终在最上层。

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export default function Portal({ children }) {
  const [host] = useState(() => {
    const node = document.createElement('div');
    node.className = 'portal-layer';
    return node;
  });

  useEffect(() => {
    document.body.appendChild(host);
    return () => {
      if (host.parentNode) host.parentNode.removeChild(host);
    };
  }, [host]);

  return createPortal(children, host);
}
