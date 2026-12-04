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
export default function Profile({ user, stats, recipes, onOpen, onEditProfile, onAdmin, onSettings, onShare, onSignOut }) {
  if (!user) return null;

  const mine = (recipes || []).filter((item) => item.authorId === user.id);
  const recent = (stats && stats.recent) || [];
  const span = user.nextAt ? user.nextAt - user.levelFloor : 0;
  const progress = user.nextAt ? Math.max(0, Math.min(1, (user.points - user.levelFloor) / span)) : 1;

  return (
    <div className="profile">
      <div className="prof-hero">
        <button type="button" className="prof-avatar" onClick={onEditProfile} aria-label="修改头像和昵称">
          {user.avatar ? (
            <img src={user.avatar} alt="" />
          ) : (
            <span className="prof-avatar-letter" style={{ background: user.tone || '#0a6bd6' }}>
              {(user.nick || user.username || '?').slice(0, 1)}
            </span>
          )}
        </button>
        <div className="prof-id">
          <strong>{user.nick || user.username}</strong>
          <span>@{user.username}</span>
        </div>
        <div className="prof-score">
          <b>{user.points}</b>
          <span>积分</span>
        </div>
      </div>

      <div className="prof-level">
        <div className="prof-level-top">
          <span className="prof-badge">{user.levelName}</span>
          <span className="prof-level-note">
            {user.nextAt ? `还差 ${Math.max(0, user.nextAt - user.points)} 分到「${user.nextName}」` : '已经到顶了'}
          </span>
        </div>
        <div className="prof-bar" aria-hidden="true">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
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
        <div>
          <b>{user.level}</b>
          <span>等级</span>
        </div>
      </div>

      {mine.length ? (
        <section className="prof-sec">
          <h2>我加的菜</h2>
          <div className="prof-dishes">
            {mine.slice(0, 8).map((recipe) => (
              <button key={recipe.id} type="button" className="prof-dish" onClick={() => onOpen(recipe.id)}>
                {(recipe.imageIds || [])[0] ? (
                  <Photo id={recipe.imageIds[0]} kind="thumb" title={recipe.title} />
                ) : (
                  <span className="prof-dish-fill">{recipe.title.slice(0, 1)}</span>
                )}
                <span>{recipe.title}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {recent.length ? (
        <section className="prof-sec">
          <h2>积分明细</h2>
          <div className="set-panel prof-log">
            {recent.slice(0, 5).map((item) => (
              <div className="set-row" key={`${item.created_at}-${item.ref_id}`}>
                <span className="set-label">{REASON[item.reason] || item.reason}</span>
                <span className="prof-log-right">
                  <b>{item.delta > 0 ? `+${item.delta}` : item.delta}</b>
                  <em>{timeAgo(item.created_at)}</em>
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="prof-sec">
        <div className="set-panel">
          <button type="button" className="set-row prof-row" onClick={onEditProfile}>
            <Icon name="user" size={18} />
            <span className="set-label">个人资料</span>
            <Icon name="chevron" size={15} />
          </button>
          {user.admin ? (
            <button type="button" className="set-row prof-row" onClick={onAdmin}>
              <Icon name="lock" size={18} />
              <span className="set-label">管理员管理</span>
              <Icon name="chevron" size={15} />
            </button>
          ) : null}
          <button type="button" className="set-row prof-row" onClick={onSettings}>
            <Icon name="settings" size={18} />
            <span className="set-label">设置</span>
            <Icon name="chevron" size={15} />
          </button>
          <button type="button" className="set-row prof-row" onClick={onShare}>
            <Icon name="copy" size={18} />
            <span className="set-label">分享给朋友</span>
            <Icon name="chevron" size={15} />
          </button>
          <button
            type="button"
            className="set-row prof-row danger"
            onClick={() => {
              haptic('warning');
              onSignOut();
            }}
          >
            <Icon name="logout" size={18} />
            <span className="set-label">退出登录</span>
          </button>
        </div>
      </section>

    </div>
  );
}
