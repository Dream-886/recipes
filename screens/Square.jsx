import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import { toneFor } from '../lib/format.js';

const ingredientCount = (recipe) => (recipe.ingredients || []).filter((item) => item && item.name).length;

// 广场里的一行：和别人家菜谱的区别就是把作者放在副标题最前面。
function Row({ recipe, mine, onOpen }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const stepCount = (recipe.steps || []).length;
  const meta = [recipe.servings, recipe.time].filter(Boolean).join(' · ');
  const tail = stepCount ? `${stepCount} 步` : `${ingredientCount(recipe)} 种食材`;
  const who = mine ? '我的' : recipe.authorName ? `@${recipe.authorName}` : '未署名';
  const sub = [who, meta, tail].filter(Boolean).join(' · ');
  return (
    <button className="wx-row" onClick={() => onOpen(recipe.id)} style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}>
      <span className="wx-avatar">
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : <b>{String(recipe.title || '菜').slice(0, 1)}</b>}
      </span>
      <span className="wx-row-main">
        <span className="wx-row-title">{recipe.title || '未命名菜谱'}</span>
        <span className="wx-row-sub">{sub}</span>
      </span>
      <span className="wx-chev" aria-hidden="true">›</span>
    </button>
  );
}

// 菜谱广场：别人加的菜。点进去看，再决定要不要收进自己库里。
export default function Square({ recipes, myId, onOpen, user, onProfile }) {
  const nick = (user && user.nick) || '';
  const initial = (nick || (user && user.username) || '我').trim().slice(0, 1);
  return (
    <div className="library square-screen">
      <header className="lib-head">
        <div>
          <h1>菜谱广场</h1>
          <p className="lib-sub">
            {recipes.length ? `大家一共做了 ${recipes.length} 道菜` : '等有人加了菜，这里就会热闹起来'}
          </p>
        </div>
        {onProfile ? (
          <button className="round avatar-btn" onClick={onProfile} aria-label="我的">
            {user && user.avatar ? <img src={user.avatar} alt="" /> : <b>{initial}</b>}
          </button>
        ) : null}
      </header>

      {recipes.length ? (
        <div className="wx-list">
          {recipes.map((recipe) => (
            <Row key={recipe.id} recipe={recipe} mine={recipe.authorId === myId} onOpen={(id) => onOpen && onOpen(id)} />
          ))}
        </div>
      ) : (
        <div className="empty small">
          <span className="empty-mark">
            <Icon name="grid" size={40} width={1.6} />
          </span>
          <h2>广场还空着</h2>
          <p>这里放别人加的菜谱。你去加一道，别人也能在这儿看到。</p>
        </div>
      )}
    </div>
  );
}
