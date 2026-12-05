import { useEffect, useState } from 'react';
import Icon from './Icons.jsx';

// 启动屏：只在「还没登录态」或「菜谱还没拉回来」时出现，正常一闪而过。
// 超过 3 秒补一句慢网络提示，失败了给重试——别让人对着一行字干等。
//
// 版式是竖排的：名字一个字一行，右边一条细竖线，再右边是竖着写的小字。
// 不用 CSS 的 writing-mode——它在部分 WebView 的 flex 容器里会把整块算成
// 一个巨大的方块，字直接跑出屏幕，所以这里每一竖列都拆成独立的字来排。
export default function Splash({ failed = false, message = '', onRetry }) {
  const [slow, setSlow] = useState(false);
  // 等太久就干脆把「重试」摆出来：网络差的时候让人一直盯着转圈，
  // 心里没底，也不方便自救。失败态本来就带按钮，这里只管正常加载的情况。
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    setSlow(false);
    setStuck(false);
    const slowTimer = setTimeout(() => setSlow(true), 3000);
    const stuckTimer = setTimeout(() => setStuck(true), 9000);
    return () => {
      clearTimeout(slowTimer);
      clearTimeout(stuckTimer);
    };
  }, [message]);

  return (
    <div className="splash">
      <div className="splash-stack" aria-label="灼记">
        <div className="splash-v" aria-hidden="true">
          {'灼记'.split('').map((char) => (
            <span key={char}>{char}</span>
          ))}
        </div>
        <div className="splash-rule" aria-hidden="true" />
        <div className="splash-sub-v" aria-hidden="true">
          {'手记本味'.split('').map((char) => (
            <span key={char}>{char}</span>
          ))}
        </div>
      </div>

      {failed ? (
        <div className="splash-foot">
          <p>{message || '连不上服务器'}</p>
          <button type="button" className="btn ghost splash-retry" onClick={onRetry}>
            <Icon name="sparkle" size={15} />
            重试
          </button>
        </div>
      ) : (
        <div className="splash-foot">
          {stuck ? (
            <button type="button" className="btn ghost splash-retry" onClick={onRetry}>
              <Icon name="reset" size={15} />
              重新加载
            </button>
          ) : slow ? (
            <small className="splash-hint">网络有点慢，再等一下</small>
          ) : null}
        </div>
      )}

      <span className="splash-latin" aria-hidden="true">ZHUO JI</span>
    </div>
  );
}
