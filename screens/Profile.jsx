import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import { haptic } from '../lib/haptic.js';

const REASON = {
  register: '注册奖励',
  recipe: '加了一道菜谱',
  rich: '菜谱写得很细',
  daily: '今天来看了看',
};

const timeAgo = (at) => {
  const diff = Date.now() - (at || 0);
  const day = 86400000;
  if (diff < 3600000) return '刚刚';
  if (diff < day) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(at).toLocaleDateString('zh-CN');
};

// 「我的」：账号信息、积分、等级，加上设置入口。
// 原来底部第四个 tab 是设置，现在换成这里，设置收在这一页里。
export default function Profile({ user, stats, recipes, onOpen, onEditProfile, onAdmin, onSettings, onShare, onSignOut, onPoints, onBack, onRefresh, refreshing, unread = 0, onNotifications }) {
  if (!user) return null;

  const mine = (recipes || []).filter((item) => item.authorId === user.id);

  return (
    <div className="profile">
      <div className="prof-top">
        <span>主页</span>
        <button type="button" className="prof-close" onClick={() => (onBack ? onBack() : window.history.back())} aria-label="关闭">
          <Icon name="close" size={16} width={2.2} />
        </button>
      </div>

      <div className="prof-hero">
        <button type="button" className="prof-avatar" onClick={onEditProfile} aria-label="修改头像和昵称">
          {user.avatar ? (
            <img src={user.avatar} alt="" />
          ) : (
            <span className="prof-avatar-letter">
              {(user.nick || user.username || '?').slice(0, 1)}
            </span>
          )}
        </button>
        <div className="prof-id">
          <strong>{user.nick || user.username}</strong>
          <span>
            @{user.username} · {user.levelName}
            {user.title ? <em className="prof-title">{user.title}</em> : null}
          </span>
        </div>
      </div>

      <div className="prof-stats">
        <div>
          <b>{mine.length}</b>
          <span>我加的</span>
        </div>
        <div>
          <b>{(stats && stats.total) || (recipes || []).length}</b>
          <span>库里的菜</span>
        </div>
        <button type="button" className="prof-points-cell" onClick={onPoints}>
          <b>{user.points}</b>
          <span>积分</span>
        </button>
      </div>

      <section className="prof-sec">
        <div className="set-panel">
          <button type="button" className="set-row prof-row" onClick={onPoints}>
            <span className="row-ic"><Icon name="star" size={16} /></span>
            <span className="set-label">积分明细</span>
            <span className="prof-row-note">
              {user.nextAt ? `还差 ${Math.max(0, user.nextAt - user.points)} 分到${user.nextName}` : '已经到顶了'}
            </span>
          </button>
          <button type="button" className="set-row prof-row" onClick={onNotifications}>
            <span className="row-ic"><Icon name="bell" size={16} /></span>
            <span className="set-label">通知</span>
            <span className="prof-row-right">
              {unread > 0 ? <em className="prof-badge">{unread > 99 ? '99+' : unread}</em> : null}
              <span className="prof-row-chev">
                <Icon name="chevron" size={15} />
              </span>
            </span>
          </button>
        </div>
      </section>

      <section className="prof-sec">
        <div className="set-panel">
          <button type="button" className="set-row prof-row" onClick={onEditProfile}>
            <span className="row-ic"><Icon name="user" size={16} /></span>
            <span className="set-label">个人资料</span>
            <span className="prof-row-chev">
              <Icon name="chevron" size={15} />
            </span>
          </button>
          {user.admin ? (
            <button type="button" className="set-row prof-row" onClick={onAdmin}>
              <span className="row-ic"><Icon name="lock" size={16} /></span>
            <span className="set-label">管理员设置</span>
              <span className="prof-row-chev">
                <Icon name="chevron" size={15} />
              </span>
            </button>
          ) : null}
          <button type="button" className="set-row prof-row" onClick={onSettings}>
            <span className="row-ic"><Icon name="settings" size={16} /></span>
            <span className="set-label">设置</span>
            <span className="prof-row-chev">
              <Icon name="chevron" size={15} />
            </span>
          </button>
          <button type="button" className="set-row prof-row" onClick={onShare}>
            <span className="row-ic"><Icon name="share" size={16} /></span>
            <span className="set-label">分享给朋友</span>
            <span className="prof-row-chev">
              <Icon name="chevron" size={15} />
            </span>
          </button>
        </div>
      </section>

      <section className="prof-sec">
        <div className="set-panel">
          <button
            type="button"
            className="set-row prof-row"
            onClick={onRefresh}
            disabled={refreshing}
          >
            <span className="row-ic"><Icon name="reset" size={16} /></span>
            <span className="set-label">{refreshing ? '正在刷新…' : '刷新数据'}</span>
            <span className="prof-row-chev">
              <Icon name="chevron" size={15} />
            </span>
          </button>
        </div>
      </section>

      <section className="prof-sec">
        <div className="set-panel">
          <button
            type="button"
            className="set-row prof-row danger"
            onClick={() => {
              haptic('warning');
              onSignOut();
            }}
          >
            <span className="row-ic danger"><Icon name="logout" size={16} /></span>
            <span className="set-label">退出登录</span>
          </button>
        </div>
      </section>

    </div>
  );
}
