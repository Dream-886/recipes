import Icon from './Icons.jsx';

// 五个标签一直在底部：菜谱、识别、新建、清单、设置。
// active 由 App 根据当前页面算出来，所以在哪一页都能直接切走，不用先点左上角返回。
const TABS = [
  { id: 'library', label: '菜谱', icon: 'bowl' },
  { id: 'scan', label: '识别', icon: 'camera' },
  { id: 'new', label: '新建', icon: 'plus', primary: true },
  { id: 'list', label: '清单', icon: 'basket' },
  { id: 'settings', label: '设置', icon: 'settings' },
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
