import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { adminDeleteUser, adminFlagRecipe, adminPatchUser, adminRecipes, adminUsers } from '../lib/cloud.js';
import { haptic } from '../lib/haptic.js';

const when = (at) => {
  if (!at) return '还没登录过';
  const diff = Date.now() - at;
  const day = 86400000;
  if (diff < 3600000) return '刚刚';
  if (diff < day) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(at).toLocaleDateString('zh-CN');
};

// 管理面板：用户和菜谱两张表，只做「禁用/启用、提升管理员、删除、删菜谱/恢复」。
// 服务端每次请求都会再验一遍 role，前端藏起来只是别让普通用户看见入口。
export default function Admin({ user, onBack }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [stats, setStats] = useState({ users: 0, recipes: 0, photos: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const data = tab === 'users' ? await adminUsers() : await adminRecipes();
      if (data && data.users) setUsers(data.users);
      if (data && data.recipes) setRecipes(data.recipes);
      if (data && data.stats) setStats(data.stats);
    } catch (err) {
      setError((err && err.message) || '读不到数据');
    } finally {
      setBusy(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  const flash = (message) => {
    setNote(message);
    setTimeout(() => setNote(''), 2200);
  };

  const act = async (job, message) => {
    setError('');
    try {
      await job();
      haptic('light');
      await load();
      flash(message);
    } catch (err) {
      setError((err && err.message) || '没成功');
    }
  };

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>管理员</strong>
      </header>

      <div className="set-seg admin-seg">
        <button type="button" className={tab === 'users' ? 'on' : ''} onClick={() => setTab('users')}>
          用户 {stats.users}
        </button>
        <button type="button" className={tab === 'recipes' ? 'on' : ''} onClick={() => setTab('recipes')}>
          菜谱 {stats.recipes}
        </button>
      </div>

      <p className="admin-note">照片 {stats.photos} 张 · 你自己：@{user ? user.username : ''}</p>

      {error ? <p className="auth-error admin-error">{error}</p> : null}
      {note ? <p className="admin-toast">{note}</p> : null}

      {tab === 'users' ? (
        <section className="set-sec">
          <div className="set-panel">
            {users.map((item) => {
              const self = user && item.id === user.id;
              return (
                <div className="set-row col admin-row" key={item.id}>
                  <div className="admin-row-top">
                    <span className="admin-name">
                      <b>{item.nick}</b>
                      <em>@{item.username}</em>
                      {item.role === 'admin' ? <span className="admin-tag">管理员</span> : null}
                      {item.status ? null : <span className="admin-tag off">已禁用</span>}
                    </span>
                    <span className="admin-meta">
                      {item.points} 分 · {item.recipe_count} 道菜
                    </span>
                  </div>
                  <div className="admin-row-bottom">
                    <span className="admin-meta">
                      注册 {when(item.created_at)} · 上次 {when(item.last_login_at)}
                    </span>
                    {self ? (
                      <span className="admin-meta">这是你</span>
                    ) : (
                      <span className="admin-actions">
                        <button
                          type="button"
                          className="admin-btn"
                          disabled={busy}
                          onClick={() =>
                            act(
                              () => adminPatchUser(item.id, { status: item.status ? 0 : 1 }),
                              item.status ? '已禁用这个账号' : '已恢复这个账号',
                            )
                          }
                        >
                          {item.status ? '禁用' : '启用'}
                        </button>
                        <button
                          type="button"
                          className="admin-btn"
                          disabled={busy}
                          onClick={() =>
                            act(
                              () => adminPatchUser(item.id, { role: item.role === 'admin' ? 'user' : 'admin' }),
                              item.role === 'admin' ? '已取消管理员' : '已设为管理员',
                            )
                          }
                        >
                          {item.role === 'admin' ? '撤管' : '升管'}
                        </button>
                        <button
                          type="button"
                          className="admin-btn danger"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`删掉 @${item.username}？他加的菜谱会一起隐藏（可以恢复）。`)) {
                              act(() => adminDeleteUser(item.id), '账号已删除');
                            }
                          }}
                        >
                          删除
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {!users.length && !busy ? <p className="set-note">还没有别的账号。</p> : null}
          </div>
        </section>
      ) : (
        <section className="set-sec">
          <div className="set-panel">
            {recipes.map((item) => (
              <div className="set-row col admin-row" key={item.id}>
                <div className="admin-row-top">
                  <span className="admin-name">
                    <b>{item.title}</b>
                    <em>{item.author_name ? `@${item.author_name}` : '未署名'}</em>
                    {item.deleted ? <span className="admin-tag off">已删除</span> : null}
                  </span>
                  <span className="admin-meta">{item.imgs ? `${item.imgs} 张图` : '无图'}</span>
                </div>
                <div className="admin-row-bottom">
                  <span className="admin-meta">{when(item.updated_at)}</span>
                  <span className="admin-actions">
                    <button
                      type="button"
                      className={`admin-btn${item.deleted ? '' : ' danger'}`}
                      disabled={busy}
                      onClick={() =>
                        act(
                          () => adminFlagRecipe(item.id, !item.deleted),
                          item.deleted ? '已恢复这道菜' : '已隐藏这道菜',
                        )
                      }
                    >
                      {item.deleted ? '恢复' : '删除'}
                    </button>
                  </span>
                </div>
              </div>
            ))}
            {!recipes.length && !busy ? <p className="set-note">还没有菜谱。</p> : null}
          </div>
        </section>
      )}
    </div>
  );
}
