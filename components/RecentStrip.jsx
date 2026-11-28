import Icon from './Icons.jsx';
import Photo from './Photo.jsx';
import { initialOf, toneFor } from '../lib/format.js';
import { listFavorites, listRecentlyCooked, useLibrary } from '../lib/library.js';

// 首页横条：收藏 + 最近做过，两段并列横向滚动。
// 两边都空的时候整条不出现（A5）。
function StripCard({ recipe, extra, onOpen }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  return (
    <button className="strip-card" onClick={() => onOpen(recipe.id)}>
      <span className="strip-thumb" style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}>
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : <b>{initialOf(recipe.title)}</b>}
      </span>
      <span className="strip-name">{recipe.title || '未命名菜谱'}</span>
      {extra ? <span className="strip-sub">{extra}</span> : null}
    </button>
  );
}

export default function RecentStrip({ recipes, onOpen }) {
  const library = useLibrary();

  const favorites = listFavorites()
    .map((item) => recipes.find((recipe) => recipe.id === item.id))
    .filter(Boolean);
  const cooked = listRecentlyCooked(12)
    .map((item) => {
      const recipe = recipes.find((entry) => entry.id === item.id);
      return recipe ? { recipe, count: item.count } : null;
    })
    .filter(Boolean);

  if (!favorites.length && !cooked.length) return null;

  return (
    <div className="strip">
      {favorites.length ? (
        <section className="strip-sec">
          <h3 className="strip-head">
            <Icon name="star" size={12} filled />
            收藏
          </h3>
          <div className="strip-row">
            {favorites.map((recipe) => (
              <StripCard key={`fav-${recipe.id}`} recipe={recipe} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ) : null}

      {cooked.length ? (
        <section className="strip-sec">
          <h3 className="strip-head">
            <Icon name="flame" size={12} />
            最近做过
          </h3>
          <div className="strip-row">
            {cooked.map(({ recipe, count }) => (
              <StripCard key={`cook-${recipe.id}`} recipe={recipe} extra={`做过 ${count} 次`} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
