import { useRef, useState, Fragment } from 'react';
import Icon from '../components/Icons.jsx';
import FavoriteButton from '../components/FavoriteButton.jsx';
import Photo from '../components/Photo.jsx';
import Portal from '../components/Portal.jsx';
import SubstituteList from '../components/SubstituteList.jsx';
import { StepTimerChip } from '../components/TimerButton.jsx';
import { relativeTime } from '../lib/format.js';
import { shareRecipeCard } from '../lib/shareImage.js';
import { cookStats, useLibrary } from '../lib/library.js';
import { parseDurations } from '../lib/duration.js';
import { forgetServings, lastServings, parseServings, rememberServings, scaleRecipe } from '../lib/scaling.js';

export default function Detail({ recipe, onBack, onEdit, onDelete, onCopy, onAddToList, onStartTimer, onCooked, onCookMode, onShare, square, onAddToMine, added, onNotify }) {
  const images = recipe.imageIds || [];
  const [page, setPage] = useState(0);
  const [viewing, setViewing] = useState(false);
  const [sure, setSure] = useState(false);
  const [more, setMore] = useState(false);
  const gallery = useRef(null);
  const library = useLibrary();

  const ingredients = (recipe.ingredients || []).filter((item) => item.name);
  const steps = (recipe.steps || []).filter(Boolean);
  const stats = cookStats(recipe.id);

  // 份量换算：没有份量（或写成「3-4 人份」这种范围值）就绝不给换算入口，也不猜。
  const parsedServings = parseServings(recipe.servings);
  const baseServings = parsedServings ? parsedServings.servings : null;
  const [scalingOpen, setScalingOpen] = useState(false);
  const [chosen, setChosen] = useState(() => lastServings(recipe.id));
  const [customServings, setCustomServings] = useState('');
  // 食材替换：每行一个「换」入口，行内展开，不弹窗（S7）。
  const [subOpen, setSubOpen] = useState(null);
  const scaled =
    chosen && baseServings && chosen !== baseServings
      ? scaleRecipe({ ...recipe, ingredients }, chosen)
      : null;

  const pickServings = (value) => {
    const target = Math.max(1, Math.floor(Number(value) || 0));
    if (!baseServings || !Number.isFinite(target) || target <= 0) return;
    setChosen(target);
    setCustomServings('');
    if (target === baseServings) forgetServings(recipe.id);
    else rememberServings(recipe.id, target);
  };

  const resetServings = () => {
    setChosen(baseServings);
    setCustomServings('');
    forgetServings(recipe.id);
  };

  const onScroll = (event) => {
    const node = event.currentTarget;
    if (!node.clientWidth) return;
    setPage(Math.max(0, Math.min(images.length - 1, Math.round(node.scrollLeft / node.clientWidth))));
  };

  return (
    <div className={`detail screen-enter${steps.length ? ' has-action' : ''}`}>
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>{recipe.title || '菜谱'}</strong>
        <div className="bar-actions">
          {square ? (
            <button
              className={`round plain${added ? ' solid' : ''}`}
              onClick={onAddToMine}
              aria-label="添加到我的菜谱库"
              title="添加到我的菜谱库"
            >
              <Icon name={added ? 'check' : 'download'} size={19} width={2} />
            </button>
          ) : (
            <FavoriteButton id={recipe.id} />
          )}
          <button
            className="round plain"
            onClick={() => setMore(true)}
            aria-label="更多操作"
            aria-expanded={more}
          >
            <Icon name="more" size={19} />
          </button>
        </div>
      </header>

      {images.length ? (
        <div className="gallery-wrap">
          <div className="gallery" ref={gallery} onScroll={onScroll}>
            {images.map((id, index) => (
              <button key={id} className="gallery-item" onClick={() => { setPage(index); setViewing(true); }} aria-label={`查看第 ${index + 1} 张照片`}>
                <Photo id={id} kind="full" title={recipe.title} />
              </button>
            ))}
          </div>
          {images.length > 1 ? (
            <div className="gallery-dots" aria-hidden="true">
              {images.map((id, index) => (
                <i key={id} className={index === page ? 'on' : ''} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="detail-head">
        <h1>{recipe.title || '未命名菜谱'}</h1>
        {recipe.tags && recipe.tags.length ? (
          <div className="tags">
            {recipe.tags.map((tag) => (
              <span key={tag} className="tag">{tag}</span>
            ))}
          </div>
        ) : null}
        {(recipe.servings || recipe.time) ? (
          <p className="detail-meta">
            {recipe.servings && baseServings ? (
              <button
                type="button"
                className="scaling-entry"
                onClick={() => setScalingOpen((value) => !value)}
                aria-expanded={scalingOpen}
              >
                <Icon name="users" size={15} />
                {chosen && chosen !== baseServings ? (
                  <span>{chosen} 人份（原方 {parsedServings.raw}）</span>
                ) : (
                  <span>{recipe.servings}</span>
                )}
                <Icon name={scalingOpen ? 'up' : 'down'} size={12} width={2.2} />
              </button>
            ) : recipe.servings ? (
              <span><Icon name="users" size={15} /> {recipe.servings}</span>
            ) : null}
            {recipe.time ? (
              <span><Icon name="clock" size={15} /> {recipe.time}</span>
            ) : null}
          </p>
        ) : null}

        {baseServings && scalingOpen ? (
          <div className="scaling-bar">
            {[...new Set([2, 4, 6, baseServings])]
              .filter((value) => value >= 1)
              .sort((a, b) => a - b)
              .map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`scaling-chip${(chosen || baseServings) === value ? ' on' : ''}`}
                  onClick={() => pickServings(value)}
                  aria-pressed={(chosen || baseServings) === value}
                >
                  {value}
                </button>
              ))}
            <span className="scaling-unit">人份</span>
            <input
              className="scaling-custom"
              type="number"
              min="1"
              placeholder="自定义"
              value={customServings}
              onChange={(event) => setCustomServings(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  pickServings(customServings);
                }
              }}
            />
            <button type="button" className="scaling-reset" onClick={resetServings}>回到原方</button>
          </div>
        ) : null}
      </div>

      {ingredients.length ? (
        <section className="block">
          <h2>
            食材<span>{ingredients.length}</span>
            <button
              className="block-add"
              onClick={() => onAddToList(recipe)}
              aria-label="把这道菜的食材加入购物清单"
            >
              <Icon name="plus" size={15} width={2.2} />
              加进清单
            </button>
          </h2>
          <ul className="ingredients">
            {ingredients.map((item, index) => {
              // 换算后的用量直接替换显示，不并列两个数；算不出的标「按口味加」。
              const shown = scaled ? scaled.ingredients[index] : null;
              const amount = shown ? shown.amount : item.amount;
              const byTaste = Boolean(shown && shown.note === '按口味加');
              return (
                <Fragment key={`${item.name}-${index}`}>
                  <li>
                    <span className="ing-name">{item.name}</span>
                    <span className="ing-line" aria-hidden="true" />
                    <span className={`ing-amount${!amount ? ' blank' : ''}${byTaste ? ' vague' : ''}`}>{amount || '—'}</span>
                    {byTaste ? <span className="ing-note">按口味加</span> : null}
                    <button
                      type="button"
                      className="ing-swap"
                      onClick={() => setSubOpen(subOpen === index ? null : index)}
                      aria-expanded={subOpen === index}
                      aria-label={`查看 ${item.name} 的替代`}
                    >
                      换
                    </button>
                  </li>
                  {subOpen === index ? (
                    <li className="ing-sub">
                      <SubstituteList name={item.name} />
                    </li>
                  ) : null}
                </Fragment>
              );
            })}
          </ul>
          {scaled && scaled.vague.length ? (
            <p className="scaling-vague">{scaled.vague.join('、')} 按口味加</p>
          ) : null}
        </section>
      ) : null}

      {steps.length ? (
        <section className="block">
          <h2>
            做法<span>{steps.length} 步</span>
          </h2>
          <ol className="steps">
            {steps.map((step, index) => {
              const durations = parseDurations(step);
              const first = durations.length ? durations[0] : null;
              return (
                <li key={index}>
                  <span className="step-no">{index + 1}</span>
                  <p>{step}</p>
                  {first ? (
                    <StepTimerChip
                      raw={first.raw}
                      seconds={first.seconds}
                      stepIndex={index}
                      onRequest={onStartTimer}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      {recipe.notes ? (
        <section className="block">
          <h2>备注</h2>
          <p className="notes">{recipe.notes}</p>
        </section>
      ) : null}

      {!ingredients.length && !steps.length ? (
        <div className="empty small">
          <h2>这条菜谱还没有内容</h2>
          <p>在右上角的 ··· 里点「编辑」，把食材和做法补上。</p>
        </div>
      ) : null}

      <footer className="detail-foot">
        {stats.count ? (
          <p className="cook-line">
            上次做过：{relativeTime(stats.lastAt)} · 共 {stats.count} 次
          </p>
        ) : null}
        {square ? (
          <p className="cook-line">来自 @{recipe.authorName || '未署名'} 的菜谱</p>
        ) : (
          <p>最后编辑于 {relativeTime(recipe.updatedAt)}</p>
        )}
        {square ? null : (
          <button
            className={`btn danger${sure ? ' sure' : ''}`}
            onClick={() => {
              if (sure) onDelete();
              else {
                setSure(true);
                setTimeout(() => setSure(false), 3200);
              }
            }}
          >
            {sure ? '再点一次，删除这条菜谱' : '删除这条菜谱'}
          </button>
        )}
      </footer>

      {more ? (
        <Portal>
        <div className="sheet-backdrop" onClick={() => setMore(false)}>
          <div
            className="more-sheet"
            role="dialog"
            aria-label="更多操作"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="more-group">
              <button className="more-item" onClick={() => { setMore(false); onShare(); }}>
                <Icon name="share" size={19} />
                分享
              </button>
              <button className="more-item" onClick={() => { setMore(false); onCopy(); }}>
                <Icon name="copy" size={19} />
                复制文字
              </button>
              <button
                className="more-item"
                onClick={async () => {
                  setMore(false);
                  try {
                    const how = await shareRecipeCard(recipe);
                    if (onNotify) onNotify(how === 'share' ? '图片已交给分享面板' : '图片已保存到相册或下载里');
                  } catch (error) {
                    if (onNotify) onNotify((error && error.message) || '图片没生成出来');
                  }
                }}
              >
                <Icon name="image" size={19} />
                分享成图片
              </button>
              {square ? null : (
                <button className="more-item" onClick={() => { setMore(false); onEdit(); }}>
                  <Icon name="edit" size={19} />
                  编辑
                </button>
              )}
            </div>
            <button className="more-item cancel" onClick={() => setMore(false)}>取消</button>
          </div>
        </div>
        </Portal>
      ) : null}

      {viewing ? (
        <Portal>
        <div className="viewer" onClick={() => setViewing(false)}>
          <button className="viewer-close" aria-label="关闭" onClick={() => setViewing(false)}>
            <Icon name="close" size={18} width={2.2} />
          </button>
          <Photo id={images[page]} kind="full" title={recipe.title} />
          <span className="viewer-count">{page + 1} / {images.length}</span>
        </div>
        </Portal>
      ) : null}
    </div>
  );
}
