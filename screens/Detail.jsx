import { useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import FavoriteButton from '../components/FavoriteButton.jsx';
import Photo from '../components/Photo.jsx';
import { StepTimerChip } from '../components/TimerButton.jsx';
import { relativeTime } from '../lib/format.js';
import { cookStats, recordCook, useLibrary } from '../lib/library.js';
import { parseDurations } from '../lib/duration.js';

export default function Detail({ recipe, onBack, onEdit, onDelete, onCopy, onAddToList, onStartTimer, onCooked }) {
  const images = recipe.imageIds || [];
  const [page, setPage] = useState(0);
  const [viewing, setViewing] = useState(false);
  const [sure, setSure] = useState(false);
  const gallery = useRef(null);
  const library = useLibrary();

  const ingredients = (recipe.ingredients || []).filter((item) => item.name);
  const steps = (recipe.steps || []).filter(Boolean);
  const stats = cookStats(recipe.id);

  const onScroll = (event) => {
    const node = event.currentTarget;
    if (!node.clientWidth) return;
    setPage(Math.max(0, Math.min(images.length - 1, Math.round(node.scrollLeft / node.clientWidth))));
  };

  return (
    <div className="detail screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>{recipe.title || '菜谱'}</strong>
        <div className="bar-actions">
          <FavoriteButton id={recipe.id} />
          <button className="round plain" onClick={onCopy} aria-label="复制菜谱文字">
            <Icon name="copy" size={19} />
          </button>
          <button className="round solid" onClick={onEdit} aria-label="编辑">
            <Icon name="edit" size={19} />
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
            {recipe.servings ? (
              <span><Icon name="users" size={15} /> {recipe.servings}</span>
            ) : null}
            {recipe.time ? (
              <span><Icon name="clock" size={15} /> {recipe.time}</span>
            ) : null}
          </p>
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
            {ingredients.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <span className="ing-name">{item.name}</span>
                <span className="ing-line" aria-hidden="true" />
                <span className={`ing-amount${item.amount ? '' : ' blank'}`}>{item.amount || '—'}</span>
              </li>
            ))}
          </ul>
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
          <p>点右上角的笔，把食材和做法补上。</p>
        </div>
      ) : null}

      <footer className="detail-foot">
        {stats.count ? (
          <p className="cook-line">
            上次做过：{relativeTime(stats.lastAt)} · 共 {stats.count} 次
          </p>
        ) : null}
        <button
          className="btn primary cook-btn"
          onClick={() => {
            recordCook(recipe.id);
            onCooked();
          }}
        >
          <Icon name="flame" size={16} />
          做过了，记一笔
        </button>
        <p>最后编辑于 {relativeTime(recipe.updatedAt)}</p>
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
      </footer>

      {viewing ? (
        <div className="viewer" onClick={() => setViewing(false)}>
          <button className="viewer-close" aria-label="关闭" onClick={() => setViewing(false)}>
            <Icon name="close" size={18} width={2.2} />
          </button>
          <Photo id={images[page]} kind="full" title={recipe.title} />
          <span className="viewer-count">{page + 1} / {images.length}</span>
        </div>
      ) : null}
    </div>
  );
}
