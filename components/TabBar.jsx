import Icon from './Icons.jsx';

// 四个目的地一直在底部：我的菜谱、菜谱广场、清单、我的。
// 「新建」「识别」都是动作，不占 tab 位——放在我的菜谱页右上角。
// 设置收进「我的」，不再单独占一格。
// active 由 App 根据当前页面算出来，所以在哪一页都能直接切走，不用先点左上角返回。
const TABS = [
  { id: 'library', label: '菜谱', icon: 'bowl' },
  { id: 'square', label: '广场', icon: 'grid' },
  { id: 'list', label: '清单', icon: 'basket' },
  { id: 'me', label: '我的', icon: 'user' },
];

export default function TabBar({ active = 'library', onSelect }) {
  return (
    <nav className="wx-tabbar" aria-label="主导航">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className={`wx-tab${active === tab.id ? ' on' : ''}`}
          onClick={() => onSelect && onSelect(tab.id)}
          aria-current={active === tab.id ? 'page' : undefined}
        >
          {tab.primary ? (
            <span className="wx-tab-plus">
              <Icon name={tab.icon} size={20} width={2.2} />
            </span>
          ) : (
            <Icon name={tab.icon} size={22} width={1.7} />
          )}
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
