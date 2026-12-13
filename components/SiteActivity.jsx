import { useEffect, useState } from 'react';
import Icon from './Icons.jsx';
import Portal from './Portal.jsx';

// 活动弹窗：管理员在后台配的活动，生效期内打开弹。
// 两种行为：默认「知道了」把 activity.id 记进 localStorage，同一条活动不再弹，
// 管理员发新活动（id 变了）才会再弹；管理员选了「每次打开都显示」时（once === false），
// 不比对已读，每次打开应用都会弹一次（同一次会话里关掉就不再弹）。
// 未登录不弹（enabled=false）。
// id 由服务端保存时生成（act-<内容指纹>，只在 Worker 里算），前端只读不生成；没有 id 的旧数据不算活动。

const SEEN_KEY = 'recipes.activitySeen';

// 起止时间窗：0 或空 = 不限；now 落在区间内才算生效。
export function withinWindow(startAt, endAt) {
  const now = Date.now();
  const start = Number(startAt) || 0;
  const end = Number(endAt) || 0;
  if (start && now < start) return false;
  if (end && now > end) return false;
  return true;
}

function activeActivity(siteConfig) {
  const act = siteConfig && siteConfig.activity;
  if (!act || typeof act !== 'object') return null;
  if (!act.enabled || !act.id) return null;
  if (!withinWindow(act.startAt, act.endAt)) return null;
  if (!act.title && !act.text) return null;
  return act;
}

function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) || '';
  } catch {
    return '';
  }
}

export default function SiteActivity({ enabled, siteConfig, onAction }) {
  const [activity, setActivity] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setActivity(null);
      return;
    }
    const act = activeActivity(siteConfig);
    if (!act) {
      setActivity(null);
      return;
    }
    // once === false 是「每次打开都显示」，不看已读记录；别的都按 id 只弹一次。
    if (act.once !== false && readSeen() === String(act.id)) {
      setActivity(null);
      return;
    }
    setActivity(act);
  }, [enabled, siteConfig]);

  if (!activity) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN_KEY, String(activity.id));
    } catch {}
    setActivity(null);
    // 按钮同时是跳转入口（推荐去处由管理员配）；没配就只关掉。
    const type = activity.actionType || 'none';
    const value = String(activity.actionValue || '').trim();
    if (type === 'url' && /^https?:\/\//i.test(value)) {
      window.open(value, '_blank', 'noopener');
    } else if (type === 'recipe' && value && onAction) {
      onAction(activity);
    } else if (type === 'square' && onAction) {
      onAction(activity);
    }
  };

  return (
    <Portal>
      <div className="activity-mask" aria-hidden="true" />
      <div className="activity-card" role="dialog" aria-modal="true" aria-label="活动">
        <span className="notice-mark">
          <Icon name="sparkle" size={20} width={2} />
        </span>
        <p className="notice-kicker">活动</p>
        {activity.title ? <h2 className="notice-title">{activity.title}</h2> : null}
        {activity.text ? <p className="notice-body">{activity.text}</p> : null}
        <button type="button" className="activity-ok" onClick={dismiss}>
          {activity.buttonText || '知道了'}
        </button>
      </div>
    </Portal>
  );
}
