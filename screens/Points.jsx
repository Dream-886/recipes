import { useEffect, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { apiPoints } from '../lib/cloud.js';

const REASON = {
  register: '注册奖励',
  recipe: '加了一道菜谱',
  rich: '菜谱写得很细',
  daily: '今天来看了看',
};

const when = (at) => {
  const diff = Date.now() - (at || 0);
  const day = 86400000;
  if (diff < 3600000) return '刚刚';
  if (diff < day) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < day * 30) return `${Math.floor(diff / day)} 天前`;
  return new Date(at).toLocaleDateString('zh-CN');
};

// 积分明细：主页点「积分」进来。
export default function Points({ onBack }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    apiPoints()
      .then((value) => {
        if (alive) setData(value || { points: 0, list: [] });
      })
      .catch((err) => {
        if (alive) setError((err && err.message) || '拿不到积分记录');
      });
    return () => {
      alive = false;
    };
  }, []);

  const list = (data && data.list) || [];

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>积分明细</strong>
      </header>

      <div className="set-panel points-total">
        <b>{data ? data.points : '—'}</b>
        <span>当前积分</span>
      </div>

      {error ? <p className="auth-error admin-error">{error}</p> : null}

      <section className="set-sec">
        <div className="set-panel">
          {list.map((item) => (
            <div className="set-row" key={`${item.created_at}-${item.ref_id}-${item.delta}`}>
              <span className="set-label">{REASON[item.reason] || item.reason}</span>
              <span className="prof-log-right">
                <b>{item.delta > 0 ? `+${item.delta}` : item.delta}</b>
                <em>{when(item.created_at)}</em>
              </span>
            </div>
          ))}
          {!list.length && !error ? <p className="set-note">还没有积分记录。</p> : null}
        </div>
      </section>
    </div>
  );
}
