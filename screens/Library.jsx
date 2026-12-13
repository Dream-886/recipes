import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Portal from '../components/Portal.jsx';
import Photo from '../components/Photo.jsx';
import { useLongPress } from '../components/longPress.js';
import { ingredientCount, toneFor } from '../lib/format.js';
import { searchRecipes, tokensOf } from '../lib/search.js';
import { withinWindow } from '../components/SiteActivity.jsx';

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

function WxRow({ recipe, hint, tokens, onOpen, onLongPress, who }) {
  const tone = toneFor(recipe.title || '');
  const cover = (recipe.imageIds || [])[0];
  const stepCount = (recipe.steps || []).length;
  const longPress = useLongPress(() => onLongPress && onLongPress(recipe));
  return (
    <button
      className="wx-row"
      data-rid={recipe.id}
      onClick={() => onOpen(recipe.id, recipe)}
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
          {who ? <span>{who}</span> : null}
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

export default function Library({ recipes, query, onQuery, tag, onTag, onOpen, onCreate, onScan, onSettings, offline, layout = 'list', onLongPress, user, onProfile, searchOpen = false, onCloseSearch, square = [], onOpenSquare, scope = 'mine', onScope, onSearchPick, onSearchSession, restore = null, restoreSeq = 0, onRestored, siteConfig, onGoSquare }) {
  const searchRef = useRef(null);
  const searchBodyRef = useRef(null);
  const nick = (user && user.nick) || '';
  const initial = (nick || (user && user.username) || '我').trim().slice(0, 1);
  const tokens = useMemo(() => tokensOf(query), [query]);
  // 搜索范围：只搜自己的，还是连广场一起搜。由外面存着，返回搜索时才能原样还原。
  const setScope = (next) => {
    if (onScope) onScope(next === 'square' ? 'square' : 'mine');
  };
  const pool = scope === 'square' ? square : recipes;
  const [restoring, setRestoring] = useState(false);
  // 还原只认「新的一次返回」：记下已经还原过的序号，之后正常打开搜索不再跳位置。
  const appliedRestore = useRef(-1);
  const skipFocus = useRef(false);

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

  // 底下那份列表永远只显示「我的菜谱」，搜索范围只影响搜索面板里的结果。
  const mineResultsBase = useMemo(() => {
    const base = tag ? recipes.filter((recipe) => (recipe.tags || []).includes(tag)) : recipes;
    return searchRecipes(base, query).map(r => r.recipe);
  }, [recipes, query, tag]);

  const mineResults = useMemo(() => mineResultsBase.map(recipe => ({ recipe, hint: '' })), [mineResultsBase]);

  const resultsBase = useMemo(() => {
    const base = scope === 'square' ? square : tag ? recipes.filter((recipe) => (recipe.tags || []).includes(tag)) : recipes;
    return searchRecipes(base, query).map(r => r.recipe);
  }, [recipes, square, scope, query, tag]);

  const results = useMemo(() => resultsBase.map(recipe => ({ recipe, hint: '' })), [resultsBase]);
  // 自己的库里没搜到、广场里却有——给一个「去广场搜」的出口。
  const squareHits = useMemo(() => (scope === 'mine' && query.trim() ? searchRecipes(square, query).length : 0), [scope, square, query]);

  // 搜索面板里推荐的词，跟着当前范围走。
  const searchTags = useMemo(() => {
    const counts = new Map();
    for (const recipe of pool) {
      for (const name of recipe.tags || []) {
        if (!name) continue;
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))
      .slice(0, 8)
      .map(([name]) => name);
  }, [pool]);

  const searching = tokens.length > 0;

  // 从详情回到搜索：把列表滚回上次点的那一条，并且不弹键盘、不播入场动画。
  // 必须写在下面那个「自动聚焦」的 effect 前面，才能先把这次聚焦拦下来。
  useEffect(() => {
    if (!searchOpen || !restore || !restoreSeq) return undefined;
    if (appliedRestore.current === restoreSeq) return undefined;
    appliedRestore.current = restoreSeq;
    skipFocus.current = true;
    setRestoring(true);
    const apply = () => {
      const body = searchBodyRef.current;
      if (!body) return;
      const max = Math.max(0, body.scrollHeight - body.clientHeight);
      let target = Math.min(restore.scrollTop || 0, max);
      const row = restore.anchorId ? body.querySelector(`[data-rid="${restore.anchorId}"]`) : null;
      if (row) {
        // 对准那条菜当时在可视区里的高度：图片加载晚、行高变了也能重新对上。
        const contentTop = row.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
        const wanted = contentTop - (restore.anchorTop || 0);
        // 列表顺序变了（比如刚编辑过、这条挪到最前面）就对不上了，退回原来的滚动距离。
        if (wanted >= 0 && wanted <= max) target = wanted;
      }
      body.scrollTop = target;
    };
    apply();
    // 这次还原用完就清掉，否则以后每次打开搜索都会拿旧记录再套一次，
    // 还会把自动聚焦吃掉。
    if (onRestored) onRestored();
    const timers = [setTimeout(apply, 60), setTimeout(apply, 180), setTimeout(() => setRestoring(false), 320)];
    return () => timers.forEach((handle) => clearTimeout(handle));
  }, [searchOpen, restore, restoreSeq, onRestored]);

  // 搜索面板打开就把光标放进输入框；关掉时把词清干净，下次是空的。
  useEffect(() => {
    if (!searchOpen) return undefined;
    if (skipFocus.current) {
      skipFocus.current = false;
      return undefined;
    }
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

  // 从搜索结果点进去：记下点的是哪条、它当时在可视区的哪个高度，然后只收面板。
  // 搜索词和范围一样都不动，回来时还是这一屏。
  const pick = (id) => {
    const body = searchBodyRef.current;
    let info = { scrollTop: 0, anchorId: '', anchorTop: 0 };
    if (body) {
      const row = body.querySelector(`[data-rid="${id}"]`);
      info = {
        scrollTop: body.scrollTop,
        anchorId: row ? id : '',
        anchorTop: row ? row.getBoundingClientRect().top - body.getBoundingClientRect().top : 0,
      };
    }
    if (onSearchSession) onSearchSession(info);
    if (onCloseSearch) onCloseSearch();
    if (onSearchPick) onSearchPick(id, scope === 'square');
    else if (scope === 'square' && onOpenSquare) onOpenSquare(id);
    else if (onOpen) onOpen(id);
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

      {/* 首页运营配置：只有生效中的推荐位才显示，点了按 actionType 跳。
          活动不在这儿渲染——那是 SiteActivity 弹窗的活。 */}
      {(() => {
        const rec = siteConfig && siteConfig.recommend;
        if (!rec || typeof rec !== 'object' || !rec.enabled) return null;
        if (!withinWindow(rec.startAt, rec.endAt)) return null;
        const title = String(rec.title || '').trim();
        const text = String(rec.text || '').trim();
        if (!title && !text) return null;
        const type = rec.actionType || 'none';
        const value = String(rec.actionValue || '').trim();
        const go = () => {
          if (type === 'recipe' && value) onOpen(value);
          else if (type === 'square' && onGoSquare) onGoSquare();
          else if (type === 'url' && /^https?:\/\//i.test(value)) window.open(value, '_blank', 'noopener');
        };
        const clickable =
          (type === 'recipe' && Boolean(value)) ||
          type === 'square' ||
          (type === 'url' && /^https?:\/\//i.test(value));
        return (
          <section className="hero-banner">
            <button type="button" className={`hero-card${clickable ? '' : ' static'}`} onClick={clickable ? go : undefined} disabled={!clickable}>
              <span className="hero-tag">推荐</span>
              <span className="hero-body">
                {title ? <b className="hero-title">{title}</b> : null}
                {text ? <span className="hero-text">{text}</span> : null}
              </span>
              {clickable ? <span className="hero-go" aria-hidden="true">›</span> : null}
            </button>
          </section>
        );
      })()}

      {recipes.length ? (
        <div className="chips" role="tablist" aria-label="按分类筛选">
          {tags.map((name) => (
            <button key={name} className={`chip${tag === name ? ' on' : ''}`} onClick={() => onTag(tag === name ? '' : name)} role="tab" aria-selected={tag === name}>
              {name}
            </button>
          ))}
        </div>
      ) : null}

      {offline ? (
        <div className="notice">
          <Icon name="clock" size={16} />
          <span>本地存储暂时打不开，这次的改动可能存不上。</span>
        </div>
      ) : null}

      {mineResults.length ? (
        layout === 'grid' ? (
          <div className="grid">
            {mineResults.map(({ recipe, hint }) => (
              <Card
                key={recipe.id}
                recipe={recipe}
                hint={hint}
                tokens={tokens}
                onOpen={onOpen}
                onLongPress={onLongPress}
              />
            ))}
          </div>
        ) : (
          <div className="wx-list">
            {mineResults.map(({ recipe, hint }) => (
              <WxRow
                key={recipe.id}
                recipe={recipe}
                hint={hint}
                tokens={tokens}
                onOpen={onOpen}
                onLongPress={onLongPress}
              />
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
        <div className={`search-panel${restoring ? ' no-anim' : ''}`} role="dialog" aria-label="搜索菜谱">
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

          <div className="search-body" ref={searchBodyRef}>
            {/* 搜索范围：自己的库 / 广场。切换后同一个词会在另一份数据里再搜一次。 */}
            <div className="set-seg search-scope" role="tablist" aria-label="搜索范围">
              <button
                type="button"
                className={scope === 'mine' ? 'on' : ''}
                onClick={() => setScope('mine')}
                role="tab"
                aria-selected={scope === 'mine'}
              >
                我的菜谱 {recipes.length}
              </button>
              <button
                type="button"
                className={scope === 'square' ? 'on' : ''}
                onClick={() => setScope('square')}
                role="tab"
                aria-selected={scope === 'square'}
              >
                广场 {square.length}
              </button>
            </div>

            {searching ? (
              <>
                <p className="result-count">
                  {scope === 'square' ? '广场里' : ''}找到 <b>{results.length}</b> 道菜谱
                </p>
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
                        who={scope === 'square' ? (recipe.authorName ? `@${recipe.authorName}` : '未署名') : undefined}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="empty small">
                    <h2>没有搜到「{query}」</h2>
                    <p>换个词试试，菜名、食材、做法都能搜。</p>
                    {squareHits ? (
                      <div className="empty-actions">
                        <button className="btn ghost" onClick={() => setScope('square')}>
                          广场里有 {squareHits} 道，去那边搜
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="search-hint">菜名、食材、做法都能搜</p>
                {searchTags.length ? (
                  <>
                    <p className="search-sub">试试搜这些</p>
                    <div className="chips search-chips">
                      {searchTags.map((name) => (
                        <button key={name} className="chip" onClick={() => onQuery(name)}>
                          {name}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                <p className="search-count">
                  {scope === 'square'
                    ? square.length
                      ? `广场里现在有 ${square.length} 道菜谱`
                      : '广场还空着，等别人加菜'
                    : recipes.length
                      ? `库里现在有 ${recipes.length} 道菜谱`
                      : '库还是空的，先去加一道'}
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
