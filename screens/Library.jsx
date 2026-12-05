import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Portal from '../components/Portal.jsx';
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
          {recipe.time ? (
            <span className="meta-strong">
              <Icon name="clock" size={11} width={1.9} />
              {recipe.time}
            </span>
          ) : null}
          {!recipe.time && !recipe.servings ? `${count} 种食材` : null}
          {recipe.servings ? <span>{recipe.servings}</span> : null}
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
        <span className="wx-row-sub">
          {recipe.servings ? <span>{recipe.servings}</span> : null}
          {/* 做饭时最先想知道「要多久」，所以只给耗时配图标和主色，
              其余信息保持灰，扫一眼就能抓住重点。 */}
          {recipe.time ? (
            <span className="meta-strong">
              <Icon name="clock" size={11} width={1.9} />
              {recipe.time}
            </span>
          ) : null}
          <span>{stepCount ? `${stepCount} 步` : `${ingredientCount(recipe)} 种食材`}</span>
        </span>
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

export default function Library({ recipes, query, onQuery, tag, onTag, onOpen, onCreate, onScan, onSettings, offline, layout = 'list', onLongPress, user, onProfile, searchOpen = false, onCloseSearch }) {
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

  // 搜索面板打开就把光标放进输入框；关掉时把词清干净，下次是空的。
  useEffect(() => {
    if (!searchOpen) return undefined;
    const timer = setTimeout(() => {
      const el = searchRef.current;
      if (el) el.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [searchOpen]);

  const closeSearch = () => {
    onQuery('');
    if (onCloseSearch) onCloseSearch();
  };

  // 从搜索结果点进去：先收面板，再开详情。
  const pick = (id) => {
    onQuery('');
    if (onCloseSearch) onCloseSearch();
    if (onOpen) onOpen(id);
  };

  // 大标题滚出去以后，顶部才浮出一条小标题栏。
  // 大标题本身跟着内容一起滚走，不再原地缩小——这样右上角的相机、新建、头像
  // 始终待在自己那一行，往下滑不会被换成另一套按钮、看着跳一下。
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const onScroll = () => setCollapsed(window.scrollY > 56);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const actions = (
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
  );

  return (
    <div className="library screen-enter">
      {/* 滚动后才出现的小标题栏：贴在顶上，靠 margin-bottom 负值不占位，
          所以页面顶部看起来还是原来那个大标题，一点没变。 */}
      <div className={`lib-bar${collapsed ? ' on' : ''}`} aria-hidden={!collapsed}>
        <span className="lib-bar-title">灼记</span>
        {actions}
      </div>

      <header className="lib-head">
        <div>
          <h1>我的菜谱</h1>
          <p className="lib-sub">
            {recipes.length ? `已收好 ${recipes.length} 道配方` : '把配方一张张收进来'}
          </p>
        </div>
        {actions}
      </header>

      {recipes.length ? (
        <div className="chips" role="tablist" aria-label="按分类筛选">
          {tags.map((name) => (
            <button key={name} className={`chip${tag === name ? ' on' : ''}`} onClick={() => onTag(tag === name ? '' : name)} role="tab" aria-selected={tag === name}>
              {name}
            </button>
          ))}
        </div>
      ) : null}

      <RecentStrip recipes={recipes} onOpen={onOpen} />

      {offline ? (
        <div className="notice">
          <Icon name="clock" size={16} />
          <span>本地存储暂时打不开，这次的改动可能存不上。</span>
        </div>
      ) : null}

      {results.length ? (
        layout === 'grid' ? (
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


      {searchOpen ? (
        <Portal>
        <div className="search-panel" role="dialog" aria-label="搜索菜谱">
          <div className="search-top">
            <div className="search-field">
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
            <button className="search-cancel" onClick={closeSearch}>取消</button>
          </div>

          <div className="search-body">
            {searching ? (
              <>
                <p className="result-count">找到 <b>{results.length}</b> 道菜谱</p>
                {results.length ? (
                  <div className="wx-list search-list">
                    {results.map(({ recipe, hint }) => (
                      <WxRow
                        key={recipe.id}
                        recipe={recipe}
                        hint={hint}
                        tokens={tokens}
                        onOpen={pick}
                        onLongPress={onLongPress}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty small">
                    <h2>没有搜到「{query}」</h2>
                    <p>换个词试试，菜名、食材、做法都能搜。</p>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="search-hint">菜名、食材、做法都能搜</p>
                {tags.length ? (
                  <>
                    <p className="search-sub">试试搜这些</p>
                    <div className="chips search-chips">
                      {tags.slice(0, 8).map((name) => (
                        <button key={name} className="chip" onClick={() => onQuery(name)}>
                          {name}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                <p className="search-count">
                  {recipes.length ? `库里现在有 ${recipes.length} 道菜谱` : '库还是空的，先去加一道'}
                </p>
              </>
            )}
          </div>
        </div>
        </Portal>
      ) : null}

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
