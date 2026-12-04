import Icon from './Icons.jsx';

// 底部只留两个目的地：菜谱、广场。
// 搜索单独一颗圆钮；「我的」搬到右上角头像，不再占底部一格。
const TABS = [
  { id: 'library', label: '菜谱', icon: 'books' },
  { id: 'square', label: '广场', icon: 'gridSolid' },
];

export default function TabBar({ active = 'library', onSelect, onSearch }) {
  const index = Math.max(0, TABS.findIndex((tab) => tab.id === active));

  return (
    <nav className="wx-dock" aria-label="主导航">
      <div className="wx-pill wx-glass">
        <span
          className="wx-pill-liquid"
          style={{ transform: `translateX(${index * 89.9}px)` }}
          aria-hidden="true"
        />
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`wx-tab${active === tab.id ? ' on' : ''}`}
            onClick={() => onSelect && onSelect(tab.id)}
            aria-current={active === tab.id ? 'page' : undefined}
          >
            <Icon name={tab.icon} size={tab.icon === 'books' ? 28 : 23} width={0.8} filled />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <button type="button" className="wx-fab wx-glass" onClick={() => onSearch && onSearch()} aria-label="搜索菜谱">
        <Icon name="searchBig" size={27} width={2.4} />
      </button>
    </nav>
  );
}
