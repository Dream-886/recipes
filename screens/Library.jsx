import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import Portal from '../components/Portal.jsx';
import RecentStrip from '../components/RecentStrip.jsx';
import { useLongPress } from '../components/longPress.js';
import { ingredientCount, metaLine, toneFor } from '../lib/format.js';
import { listRecentlyCooked } from '../lib/library.js';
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

export default function Library({ recipes, query, onQuery, tag, onTag, onOpen, onCreate, onScan, onSettings, offline, uiStyle = 'wechat', onLongPress }) {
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

  // 「今天吃什么」：有搜索词或选了标签就只在结果里抽；先排除近 3 天做过的，
  // 全被排除了就退回全范围并提示（大肥鱼定的规则）。
  // BUG 修复（W1/W3b）：limit 传大值防止 12 条截断；重抽时排除当前这道。
  const [suggestion, setSuggestion] = useState(null);
  // 大标题随滚动收成小标题条：只改一个 class，动效交给 CSS。
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const onScroll = () => setCollapsed(window.scrollY > 16);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const rollToday = (pool) => {
    const source = pool || (searching || tag ? results.map((item) => item.recipe) : recipes);
    if (!source.length) return;
    const recent = new Set(
      listRecentlyCooked(1000)
        .filter((entry) => Date.now() - (entry.lastAt || 0) < 3 * 86400000)
        .map((entry) => entry.id),
    );
    let candidates = source.filter((recipe) => !recent.has(recipe.id));
    const allCooked = !candidates.length;
    if (allCooked) candidates = source;
    // 排掉没有步骤的菜谱（识别失败会留空步骤，抽出来点进去是空的）；
    // 万一整库都没步骤，就退回不过滤。
    const withSteps = candidates.filter((recipe) => (recipe.steps || []).length);
    if (withSteps.length) candidates = withSteps;
    if (suggestion && candidates.length > 1) {
      candidates = candidates.filter((recipe) => recipe.id !== suggestion.recipe.id);
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    // W2：池子里就一道时「再换一个」没有意义，标记出来让按钮禁用。
    setSuggestion({ recipe: pick, allCooked, reroll: source.length > 1 });
  };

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
          {onSettings ? (
            <button className="round plain" onClick={onSettings} aria-label="设置">
              <Icon name="settings" size={21} />
            </button>
          ) : null}
        </div>
      </header>

      <div className={`search${searching ? ' active' : ''}`}>
        <Icon name="search" size={18} width={2} />
        <input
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

      {recipes.length ? (
        <button
          type="button"
          className="row-action"
          onClick={() => rollToday()}
          aria-label="今天吃什么，随机推荐一道"
        >
          <Icon name="dice" size={17} width={2} />
          今天吃什么
          <Icon name="chevron" size={14} width={2} className="row-action-chev" />
        </button>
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
            <button
              className="btn ghost"
              onClick={() => {
                onQuery('');
                onTag('');
                rollToday(recipes);
              }}
            >
              <Icon name="dice" size={16} />
              随便推荐一个
            </button>
          </div>
        </div>
      )}

      {suggestion ? (
        <Portal>
          <div className="sheet-mask" onClick={() => setSuggestion(null)} aria-hidden="true" />
          <div className="sheet pick-card" role="dialog" aria-label="今天吃什么">
            <p className="sheet-title">今天吃这个</p>
            {suggestion.allCooked ? (
              <p className="pick-note">近 3 天的都做过了，随便挑一个</p>
            ) : null}
            <div className="pick-main">
              <span
                className="pick-thumb"
                style={{ '--tone-a': toneFor(suggestion.recipe.title || '')[0], '--tone-b': toneFor(suggestion.recipe.title || '')[1] }}
              >
                {(suggestion.recipe.imageIds || [])[0] ? (
                  <Photo id={(suggestion.recipe.imageIds || [])[0]} kind="thumb" title={suggestion.recipe.title} />
                ) : (
                  <b>{String(suggestion.recipe.title || '菜').slice(0, 1)}</b>
                )}
              </span>
              <div className="pick-copy">
                <b>{suggestion.recipe.title || '未命名菜谱'}</b>
                <span>{metaLine(suggestion.recipe) || '还没有做法'}</span>
                {suggestion.recipe.tags && suggestion.recipe.tags.length ? (
                  <div className="pick-tags">
                    {suggestion.recipe.tags.slice(0, 3).map((name) => (
                      <span key={name} className="tag">{name}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="pick-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const id = suggestion.recipe.id;
                  setSuggestion(null);
                  onOpen(id);
                }}
              >
                就它了
              </button>
              {suggestion.reroll ? (
                <button type="button" className="btn ghost" onClick={() => rollToday()}>
                  <Icon name="dice" size={15} />
                  再换一个
                </button>
              ) : null}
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
