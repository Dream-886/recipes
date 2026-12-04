import { useEffect, useState } from 'react';
import Icon from './Icons.jsx';

// 启动屏：只在「还没登录态」或「菜谱还没拉回来」时出现，正常一闪而过。
// 超过 3 秒补一句慢网络提示，失败了给重试——别让人对着一行字干等。
export default function Splash({ failed = false, message = '', onRetry }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div className="splash">
      <span className="splash-mark">菜</span>
      {failed ? (
        <>
          <p>{message || '连不上服务器'}</p>
          <button type="button" className="btn ghost splash-retry" onClick={onRetry}>
            <Icon name="sparkle" size={15} />
            重试
          </button>
        </>
      ) : (
        <>
          <p>正在打开菜谱库…</p>
          {slow ? <small className="splash-hint">网络有点慢，再等一下</small> : null}
        </>
      )}
    </div>
  );
}
