import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import { toneFor } from '../lib/format.js';

const ingredientCount = (recipe) => (recipe.ingredients || []).filter((item) => item && item.name).length;
const firstLetter = (recipe) => String(recipe.title || '菜').slice(0, 1);
const authorOf = (recipe, mine) => (mine ? '我的' : recipe.authorName ? `@${recipe.authorName}` : '未署名');

// 广场里的一行：和别人家菜谱的区别就是把作者放在副标题最前面。
function Row({ recipe, mine, added, onOpen, onAdd }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const stepCount = (recipe.steps || []).length;
  return (
    <button className="wx-row" onClick={() => onOpen(recipe.id)} style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}>
      <span className="wx-avatar">
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : <b>{firstLetter(recipe)}</b>}
      </span>
      <span className="wx-row-main">
        <span className="wx-row-title">{recipe.title || '未命名菜谱'}</span>
        {/* 作者、份量、耗时、步数拆成独立片段：耗时单独上色，
            分隔点由 CSS 生成，和「我的菜谱」保持一致。 */}
        <span className="wx-row-sub">
          <span>{authorOf(recipe, mine)}</span>
          {recipe.servings ? <span>{recipe.servings}</span> : null}
          {recipe.time ? (
            <span className="meta-strong">
              <Icon name="clock" size={11} width={1.9} />
              {recipe.time}
            </span>
          ) : null}
          <span>{stepCount ? `${stepCount} 步` : `${ingredientCount(recipe)} 种食材`}</span>
        </span>
      </span>
      {mine ? (
        <span className="wx-chev" aria-hidden="true">›</span>
      ) : (
        <span
          className={`wx-add${added ? ' added' : ''}`}
          role="button"
          tabIndex={0}
          aria-label={added ? '已在库里' : '收进我的菜谱'}
          onClick={(event) => {
            event.stopPropagation();
            if (!added && onAdd) onAdd(recipe);
          }}
        >
          {added ? (
            <Icon name="check" size={16} width={2.2} />
          ) : (
            <Icon name="plus" size={16} width={2.2} />
          )}
        </span>
      )}
    </button>
  );
}

// 图文模式下的广场卡片：和「我的菜谱」用同一套卡片，
// 区别只在右上是「收进我的菜谱」，副标题换成作者。
// 外层用 div 而不是 button，因为里面还要放一个真正可点的「＋」。
function Card({ recipe, mine, added, onOpen, onAdd }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const stepCount = (recipe.steps || []).length;
  const open = () => onOpen && onOpen(recipe.id);
  return (
    <div
      className="card sq-card"
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      }}
      style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}
    >
      <span className="card-cover">
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : null}
        {!cover ? <span className="card-letter">{firstLetter(recipe)}</span> : null}
        {stepCount ? <span className="card-steps">{stepCount} 步</span> : null}
        {mine ? (
          <span className="card-flag">我的</span>
        ) : (
          <span
            className={`card-add${added ? ' added' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={added ? '已在库里' : '收进我的菜谱'}
            onClick={(event) => {
              event.stopPropagation();
              if (!added && onAdd) onAdd(recipe);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                if (!added && onAdd) onAdd(recipe);
              }
            }}
          >
            {added ? <Icon name="check" size={16} width={2.2} /> : <Icon name="plus" size={16} width={2.2} />}
          </span>
        )}
      </span>
      <span className="card-body">
        <span className="card-title">{recipe.title || '未命名菜谱'}</span>
        <span className="card-meta">
          {/* 自己做的那张，封面上已经有「我的」标签，这里就不再重复作者。 */}
          {mine ? null : <span className="sq-who">{authorOf(recipe, mine)}</span>}
          {recipe.time ? (
            <span className="meta-strong">
              <Icon name="clock" size={11} width={1.9} />
              {recipe.time}
            </span>
          ) : null}
        </span>
      </span>
    </div>
  );
}

// 菜谱广场：别人加的菜。点进去看，再决定要不要收进自己库里。
export default function Square({ recipes, myId, onOpen, user, onProfile, addedFrom, onAdd, layout = 'list' }) {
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
        layout === 'grid' ? (
          <div className="grid">
            {recipes.map((recipe) => (
              <Card
                key={recipe.id}
                recipe={recipe}
                mine={recipe.authorId === myId}
                added={Boolean(addedFrom && addedFrom.has(recipe.id))}
                onOpen={(id) => onOpen && onOpen(id)}
                onAdd={onAdd}
              />
            ))}
          </div>
        ) : (
          <div className="wx-list">
            {recipes.map((recipe) => (
              <Row
                key={recipe.id}
                recipe={recipe}
                mine={recipe.authorId === myId}
                added={Boolean(addedFrom && addedFrom.has(recipe.id))}
                onOpen={(id) => onOpen && onOpen(id)}
                onAdd={onAdd}
              />
            ))}
          </div>
        )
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
