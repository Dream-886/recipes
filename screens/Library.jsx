import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import RecentStrip from '../components/RecentStrip.jsx';
import { useLongPress } from '../components/longPress.js';
import { ingredientCount, toneFor } from '../lib/format.js';
import { searchRecipes, tokensOf } from '../lib/search.js';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function Highlight({ text, tokens }) {
  const value = String(text || '');
  if (!tokens.length) return value;
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
  const parts = value.split(pattern);
  return (
    <>
      {parts.map((part, index) =>
        part && tokens.some((token) => token.toLowerCase() === part.toLowerCase()) ? <mark key={index}>{part}</mark> : part,
      )}
    </>
  );
}

function Card({ recipe, hint, tokens, onOpen, onLongPress }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const count = ingredientCount(recipe);
  const longPress = useLongPress(() => onLongPress && onLongPress(recipe));
  return (
    <button
      className="card"
      onClick={() => onOpen(recipe.id)}
      style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}
      {...longPress}
    >
      <span className="card-cover">
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : null}
        {!cover ? <span className="card-letter">{String(recipe.title || '菜').slice(0, 1)}</span> : null}
        {(recipe.steps || []).length ? <span className="card-steps">{recipe.steps.length} 步</span> : null}
      </span>
      <span className="card-body">
        <span className="card-title">
          <Highlight text={recipe.title || '未命名菜谱'} tokens={tokens} />
        </span>
        <span className="card-meta">
          {[recipe.servings, recipe.time].filter(Boolean).join(' · ') || `${count} 种食材`}
        </span>
        {hint ? (
          <span className="card-hint">
            <Highlight text={hint} tokens={tokens} />
          </span>
        ) : null}
      </span>
    </button>
  );
}

function WxRow({ recipe, hint, tokens, onOpen, onLongPress }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const stepCount = (recipe.steps || []).length;
  const meta = [recipe.servings, recipe.time].filter(Boolean).join(' · ');
  const sub = [meta, stepCount ? `${stepCount} 步` : `${ingredientCount(recipe)} 种食材`].filter(Boolean).join(' · ');
  const longPress = useLongPress(() => onLongPress && onLongPress(recipe));
  return (
    <button
      className="wx-row"
      onClick={() => onOpen(recipe.id)}
      style={{ '--tone-a': tone[0], '--tone-b': tone[1] }}
      {...longPress}
    >
      <span className="wx-avatar">
        {cover ? <Photo id={cover} kind="thumb" title={recipe.title} /> : <b>{String(recipe.title || '菜').slice(0, 1)}</b>}
      </span>
      <span className="wx-row-main">
        <span className="wx-row-title">
          <Highlight text={recipe.title || '未命名菜谱'} tokens={tokens} />
        </span>
        <span className="wx-row-sub">{sub}</span>
        {hint ? (
          <span className="wx-row-hint">
            <Highlight text={hint} tokens={tokens} />
          </span>
        ) : null}
      </span>
      <span className="wx-chev" aria-hidden="true">›</span>
    </button>
  );
}

export default function Library({ recipes, query, onQuery, tag, onTag, onOpen, onCreate, onScan, onSettings, offline, uiStyle = 'wechat', onLongPress, user, onProfile }) {
  const searchRef = useRef(null);
  const nick = (user && user.nick) || '';
  const initial = (nick || (user && user.username) || '我').trim().slice(0, 1);
  const tokens = useMemo(() => tokensOf(query), [query]);

  const tags = useMemo(() => {
    const counts = new Map();
    for (const recipe of recipes) {
      for (const name of recipe.tags || []) {
        if (!name) continue;
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
      .slice(0, 12)
      .map(([name]) => name);
  }, [recipes]);

  const results = useMemo(() => {
    const pool = tag ? recipes.filter((recipe) => (recipe.tags || []).includes(tag)) : recipes;
    return searchRecipes(pool, query);
  }, [recipes, query, tag]);

  const searching = tokens.length > 0;

  // 底部玻璃搜索钮点一下，回到这里并聚焦搜索框。
  useEffect(() => {
    const focus = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const el = searchRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.select();
      }
    };
    window.addEventListener('recipe:focus-search', focus);
    return () => window.removeEventListener('recipe:focus-search', focus);
  }, []);

  // 大标题随滚动收成小标题条：只改一个 class，动效交给 CSS。
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const onScroll = () => setCollapsed(window.scrollY > 16);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="library screen-enter">
      <header className={`lib-head${collapsed ? ' collapsed' : ''}`}>
        <div>
          {collapsed ? (
            <span className="lib-title-small">菜谱库</span>
          ) : (
            <>
              <h1>我的菜谱</h1>
              <p className="lib-sub">
                {recipes.length ? `已收好 ${recipes.length} 道配方` : '把配方一张张收进来'}
              </p>
            </>
          )}
        </div>
        <div className="lib-head-actions">
          <button className="round plain" onClick={onScan} aria-label="识别配方">
            <Icon name="camera" size={20} />
          </button>
          <button className="round plain" onClick={onCreate} aria-label="新建菜谱">
            <Icon name="plus" size={20} width={2.1} />
          </button>
          {onProfile ? (
            <button className="round avatar-btn" onClick={onProfile} aria-label="我的">
              {user && user.avatar ? <img src={user.avatar} alt="" /> : <b>{initial}</b>}
            </button>
          ) : onSettings ? (
            <button className="round plain" onClick={onSettings} aria-label="设置">
              <Icon name="settings" size={21} />
            </button>
          ) : null}
        </div>
      </header>

      <div className={`search${searching ? ' active' : ''}`}>
        <Icon name="search" size={18} width={2} />
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="搜菜名、食材、做法"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
        />
        {query ? (
          <button className="search-clear" onClick={() => onQuery('')} aria-label="清空搜索">
            <Icon name="close" size={14} width={2.4} />
          </button>
        ) : null}
      </div>

      {recipes.length ? (
        <div className="chips" role="tablist" aria-label="按分类筛选">
          {tags.map((name) => (
            <button key={name} className={`chip${tag === name ? ' on' : ''}`} onClick={() => onTag(tag === name ? '' : name)} role="tab" aria-selected={tag === name}>
              {name}
            </button>
          ))}
        </div>
      ) : null}

      {searching ? (
        <p className="result-count">
          找到 <b>{results.length}</b> 道{tag ? `「${tag}」` : ''}菜谱
        </p>
      ) : null}

      <RecentStrip recipes={recipes} onOpen={onOpen} />

      {offline ? (
        <div className="notice">
          <Icon name="clock" size={16} />
          <span>本地存储暂时打不开，这次的改动可能存不上。</span>
        </div>
      ) : null}

      {results.length ? (
        uiStyle === 'wechat-grid' ? (
          <div className="grid">
            {results.map(({ recipe, hint }) => (
              <Card key={recipe.id} recipe={recipe} hint={hint} tokens={tokens} onOpen={onOpen} onLongPress={onLongPress} />
            ))}
          </div>
        ) : (
          <div className="wx-list">
            {results.map(({ recipe, hint }) => (
              <WxRow key={recipe.id} recipe={recipe} hint={hint} tokens={tokens} onOpen={onOpen} onLongPress={onLongPress} />
            ))}
          </div>
        )
      ) : recipes.length === 0 ? (
        <div className="empty">
          <span className="empty-mark">
            <Icon name="bowl" size={44} width={1.6} />
          </span>
          <h2>你还没有加过菜谱</h2>
          <p>拍一张配方照片，我会把菜名、食材和步骤整理好存进来；也可以手动写一条。</p>
          <div className="empty-actions">
            <button className="btn primary" onClick={onScan}>
              <Icon name="sparkle" size={18} />
              识别一张配方
            </button>
            <button className="btn ghost" onClick={onCreate}>
              手动新建
            </button>
          </div>
        </div>
      ) : (
        <div className="empty small">
          <h2>没有找到{query ? `「${query}」` : '这个分类'}的菜谱</h2>
          <p>换个词试试，菜名、食材、做法都能搜。</p>
          <div className="empty-actions">
            <button className="btn ghost" onClick={() => { onQuery(''); onTag(''); }}>
              看全部菜谱
            </button>
          </div>
        </div>
      )}


      <div className="dock">
        <button className="dock-btn dock-scan" onClick={onScan} aria-label="识别配方照片">
          <Icon name="sparkle" size={19} />
          识别
        </button>
        <button className="dock-btn dock-new" onClick={onCreate}>
          <Icon name="plus" size={19} width={2.2} />
          新建
        </button>
      </div>
    </div>
  );
}
