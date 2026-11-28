import { useEffect, useState } from 'react';
import Icon from './Icons.jsx';
import { getFavorite, toggleFavorite, useLibrary } from '../lib/library.js';

// 收藏按钮：详情页导航条右侧的星标。空心=未收藏，实心=已收藏。
// 数据在 lib/library.js（localStorage），编辑菜谱不影响收藏。
export default function FavoriteButton({ id }) {
  const library = useLibrary();
  const [bump, setBump] = useState(false);
  const on = id ? library.favorites.some((item) => item.id === id) : false;

  // 切换时轻轻弹一下，给手指一个回应。
  useEffect(() => {
    setBump(true);
    const handle = setTimeout(() => setBump(false), 220);
    return () => clearTimeout(handle);
  }, [on]);

  return (
    <button
      className={`round plain fav-btn${on ? ' on' : ''}${bump ? ' bump' : ''}`}
      onClick={() => toggleFavorite(id)}
      aria-label={on ? '取消收藏' : '收藏'}
      aria-pressed={on}
    >
      <Icon name="star" size={19} filled={on} />
    </button>
  );
}
