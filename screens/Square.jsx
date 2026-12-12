import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import { toneFor } from '../lib/format.js';

const SORT_OPTIONS = [
  { id: 'updated', label: '最近更新' },
  { id: 'created', label: '最早创建' },
  { id: 'name', label: '按名称' },
  { id: 'time', label: '按耗时' },
];

const ingredientCount = (recipe) => (recipe.ingredients || []).filter((item) => item && item.name).length;
const firstLetter = (recipe) => String(recipe.title || '菜').slice(0, 1);
const authorOf = (recipe, mine) => (mine ? '我的' : recipe.authorName ? `@${recipe.authorName}` : '未署名');
const parseTimeMin = (text) => {
  if (!text) return 9999;
  const m = String(text).match(/(\d+)\s*分/);
  return m ? Number(m[1]) : 9999;
};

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

  // 排序：广场和「我的」分开记忆，localStorage 持久化。
  const sortKey = `recipes.squareSort.${layout}`;
  const [sort, setSort] = useState(() => {
    try { return localStorage.getItem(sortKey) || 'updated'; } catch { return 'updated'; }
  });
  useEffect(() => {
    try { localStorage.setItem(sortKey, sort); } catch {}
  }, [sort, sortKey]);

  const sortedRecipes = useMemo(() => {
    const list = [...recipes];
    switch (sort) {
      case 'created':
        return list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      case 'name':
        return list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh-Hans-CN'));
      case 'time':
        return list.sort((a, b) => parseTimeMin(a.time) - parseTimeMin(b.time));
      default:
        return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }
  }, [recipes, sort]);

  const sortLabel = SORT_OPTIONS.find((o) => o.id === sort)?.label || '最近更新';

  return (
    <div className="library square-screen">
      <header className="lib-head">
        <div>
          <h1>菜谱广场</h1>
          <p className="lib-sub">
            {recipes.length ? `大家一共做了 ${recipes.length} 道菜` : '等有人加了菜，这里就会热闹起来'}
          </p>
        </div>
        <div className="lib-head-actions">
          <button type="button" className="round plain sort-trigger" onClick={() => {
            const next = SORT_OPTIONS.find((o) => o.id === sort) ? SORT_OPTIONS[SORT_OPTIONS.findIndex((o) => o.id === sort) + 1]?.id || 'updated' : 'updated';
            setSort(next);
          }} aria-label="排序">
            <span>{sortLabel}</span>
            <Icon name="chevron" size={15} width={1.8} />
          </button>
          {onProfile ? (
            <button className="round avatar-btn" onClick={onProfile} aria-label="我的">
              {user && user.avatar ? <img src={user.avatar} alt="" /> : <b>{initial}</b>}
            </button>
          ) : null}
        </div>
      </header>

      {recipes.length ? (
        layout === 'grid' ? (
          <div className="grid">
            {sortedRecipes.map((recipe) => (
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
            {sortedRecipes.map((recipe) => (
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