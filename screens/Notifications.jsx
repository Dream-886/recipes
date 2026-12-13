import { useEffect, useState } from 'react';
import Icon from '../components/Icons.jsx';
import PullToRefresh from '../components/PullToRefresh.jsx';
import { listNotifications, readAllNotifications, readNotification } from '../lib/cloud.js';

// 三类消息：公告（管理员发）、账号（审核结果、停用、密码被重置）、系统。
// 图标只用来区分类型，不做彩色标签，和整站的克制风格一致。
const KIND = {
  notice: { icon: 'info', label: '公告' },
  // 公告的「每次打开都显示」版本，收件箱里同样归到公告。
  notice_repeat: { icon: 'info', label: '公告' },
  account: { icon: 'user', label: '账号' },
  system: { icon: 'settings', label: '系统' },
};

const when = (at) => {
  const diff = Date.now() - (at || 0);
  const day = 86400000;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(at).toLocaleDateString('zh-CN');
};

// 通知收件箱：从「我的 → 通知」进来。
export default function Notifications({ onBack, onUnread }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () =>
    listNotifications()
      .then((value) => {
        const next = value && Array.isArray(value.list) ? value : { list: [], unread: 0 };
        setData(next);
        if (onUnread) onUnread(next.unread || 0);
        setError('');
      })
      .catch((err) => setError((err && err.message) || '拿不到通知'));

  useEffect(() => {
    load();
  }, []);

  const list = (data && data.list) || [];
  const unread = (data && data.unread) || 0;

  const openItem = async (item) => {
    setExpanded((current) => (current === item.id ? '' : item.id));
    if (item.seen) return;
    try {
      const res = await readNotification(item.id);
      const nextUnread = res && typeof res.unread === 'number' ? res.unread : Math.max(0, unread - 1);
      setData((current) => ({
        ...current,
        unread: nextUnread,
        list: (current.list || []).map((one) => (one.id === item.id ? { ...one, seen: 1 } : one)),
      }));
      if (onUnread) onUnread(nextUnread);
    } catch {
      // 标已读失败不影响看内容，下次进来再算。
    }
  };

  const markAll = async () => {
    if (busy || !unread) return;
    setBusy(true);
    try {
      await readAllNotifications();
      setData((current) => ({
        ...current,
        unread: 0,
        list: (current.list || []).map((one) => ({ ...one, seen: 1 })),
      }));
      if (onUnread) onUnread(0);
    } catch {
      // 交给下拉刷新再试。
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>通知</strong>
        {unread ? (
          <button type="button" className="text-btn strong" onClick={markAll} disabled={busy}>
            全部已读
          </button>
        ) : (
          <span className="bar-spacer" />
        )}
      </header>

      <PullToRefresh onRefresh={load}>
        {error ? <p className="auth-error admin-error">{error}</p> : null}

        {list.length ? (
          <div className="notif-list">
            {list.map((item) => {
              const kind = KIND[item.kind] || KIND.system;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`notif-card${item.seen ? '' : ' unread'}${expanded === item.id ? ' open' : ''}`}
                  onClick={() => openItem(item)}
                >
                  <span className="notif-head">
                    <span className="notif-mark">
                      <Icon name={kind.icon} size={14} width={2} />
                    </span>
                    <span className="notif-title">{item.title || kind.label}</span>
                    {item.seen ? null : <i className="notif-dot" aria-label="未读" />}
                    <span className="notif-time">{when(item.created_at)}</span>
                  </span>
                  <span className="notif-body">{item.body}</span>
                </button>
              );
            })}
          </div>
        ) : !error && data ? (
          <div className="empty small">
            <span className="empty-mark">
              <Icon name="bell" size={38} width={1.6} />
            </span>
            <h2>还没有通知</h2>
            <p>管理员发公告、账号有变化，都会出现在这里。</p>
          </div>
        ) : null}
      </PullToRefresh>
    </div>
  );
}
