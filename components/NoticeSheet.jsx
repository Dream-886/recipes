import { useEffect, useState } from 'react';
import Icon from './Icons.jsx';
import Portal from './Portal.jsx';
import { fetchNotice, markNoticeSeen } from '../lib/cloud.js';

// 全站公告：管理员发一条，所有人下次打开时弹一次。
// 点「知道了」记在服务端，换设备也不会再弹；只有发了新公告才会再弹。
export default function NoticeSheet({ enabled, onSeen }) {
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setNotice(null);
      return undefined;
    }
    let alive = true;
    fetchNotice()
      .then((data) => {
        if (alive && data && data.notice) setNotice(data.notice);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled]);

  if (!notice) return null;

  const dismiss = () => {
    const id = notice.id;
    setNotice(null);
    // 看过就等于读过了，顺手让「我的」那边的未读红点跟着减一。
    markNoticeSeen(id)
      .catch(() => {})
      .finally(() => {
        if (onSeen) onSeen();
      });
  };

  return (
    <Portal>
      <div className="notice-mask" aria-hidden="true" />
      <div className="notice-card" role="dialog" aria-modal="true" aria-label="公告">
        <span className="notice-mark">
          <Icon name="info" size={22} width={2} />
        </span>
        <p className="notice-kicker">公告</p>
        {notice.title ? <h2 className="notice-title">{notice.title}</h2> : null}
        <p className="notice-body">{notice.body}</p>
        <button type="button" className="notice-ok" onClick={dismiss}>
          知道了
        </button>
      </div>
    </Portal>
  );
}
