import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import Photo from '../components/Photo.jsx';
import { StepTimerChip } from '../components/TimerButton.jsx';
import { uid } from '../lib/db.js';
import { parseDurations } from '../lib/duration.js';
import { preparePhoto } from '../lib/image.js';

const MAX_PHOTOS = 6;
const PRESET_TAGS = ['家常', '快手', '荤菜', '素菜', '汤羹', '主食', '甜品', '凉菜', '早餐', '宴客'];

// 食材名和用量都可能很长（如「酿造酱油（含脱脂大豆、小麦、水、食用盐）」
// 或反推配方里的一长串「非转基因黄豆、水、食用盐…」）。用单行 input 会被
// 截断看不全；这里改成随内容自动长高的 textarea，长内容自然换行完整显示。
function IngredientField({ value, onChange, className, placeholder, maxLength = 80 }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.max(40, node.scrollHeight)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={className}
      value={value}
      rows={1}
      placeholder={placeholder}
      maxLength={maxLength}
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function StepField({ value, index, onChange, onRemove, canRemove, onStartTimer }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.max(44, node.scrollHeight)}px`;
  }, [value]);
  // 步骤里能解析出时长就给个计时按钮（B12）；文字改掉时长，按钮自动消失（B11）。
  const duration = parseDurations(value)[0] || null;
  return (
    <div className="step-row">
      <span className="step-badge">{index + 1}</span>
      <textarea
        ref={ref}
        value={value}
        rows={2}
        placeholder={index === 0 ? '第一步做什么，例如：五花肉切块，冷水下锅焯水' : '接着做什么'}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
      />
      {duration && onStartTimer ? (
        <StepTimerChip
          raw={duration.raw}
          seconds={duration.seconds}
          stepIndex={index}
          onRequest={onStartTimer}
        />
      ) : null}
      {canRemove ? (
        <button className="row-remove" onClick={onRemove} aria-label={`删除第 ${index + 1} 步`}>
          <Icon name="minus" size={15} width={2.2} />
        </button>
      ) : null}
    </div>
  );
}

function NoteField({ value, onChange }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.max(88, node.scrollHeight)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className="note-input"
      value={value}
      rows={3}
      placeholder="火候、替换食材、摆盘小窍门…"
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export default function Editor({ initial, banner, warnings, rawText, onSave, onCancel, leaveGuard, onStartTimer }) {
  const isNew = !initial.id;
  const [title, setTitle] = useState(initial.title || '');
  const [servings, setServings] = useState(initial.servings || '');
  const [time, setTime] = useState(initial.time || '');
  const [tags, setTags] = useState(initial.tags || []);
  const [notes, setNotes] = useState(initial.notes || '');
  const [ingredients, setIngredients] = useState(() =>
    initial.ingredients && initial.ingredients.length ? initial.ingredients.map((item) => ({ ...item })) : [{ name: '', amount: '' }],
  );
  const [steps, setSteps] = useState(() => (initial.steps && initial.steps.length ? [...initial.steps] : ['']));
  const [photos, setPhotos] = useState(() => (initial.photos || []).map((photo) => ({ ...photo })));
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [customTag, setCustomTag] = useState('');
  const fileInput = useRef(null);

  const flash = (message) => {
    setNote(message);
    setTimeout(() => setNote(''), 2600);
  };

  const addFiles = async (files) => {
    const room = MAX_PHOTOS - photos.length;
    const list = Array.from(files).slice(0, Math.max(0, room));
    if (!list.length) {
      flash(`最多放 ${MAX_PHOTOS} 张照片`);
      return;
    }
    setReading(true);
    const added = [];
    for (const file of list) {
      try {
        const prepared = await preparePhoto(file);
        added.push({ key: uid(), ...prepared, url: URL.createObjectURL(prepared.blob) });
        setPhotos((current) => [...current, added[added.length - 1]]);
      } catch (error) {
        flash(error.message || '这张图片读不出来');
      }
    }
    setReading(false);
  };

  const removePhoto = (key) => {
    setPhotos((current) => {
      const target = current.find((photo) => photo.key === key);
      if (target && target.url) URL.revokeObjectURL(target.url);
      return current.filter((photo) => photo.key !== key);
    });
  };

  const toggleTag = (tag) => {
    setTags((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag].slice(0, 6)));
  };

  const addCustomTag = () => {
    const value = customTag.trim().replace(/^#/, '').slice(0, 8);
    if (!value) return;
    setTags((current) => (current.includes(value) ? current : [...current, value].slice(0, 6)));
    setCustomTag('');
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave({
        id: initial.id,
        createdAt: initial.createdAt,
        originalImageIds: initial.imageIds || [],
        title: title.trim() || '未命名菜谱',
        servings: servings.trim(),
        time: time.trim(),
        tags,
        notes: notes.trim(),
        ingredients: ingredients.map((item) => ({ name: item.name.trim(), amount: item.amount.trim() })).filter((item) => item.name),
        steps: steps.map((step) => step.trim()).filter(Boolean),
        photos,
      });
    } catch (error) {
      flash(error.message || '保存失败，请再试一次');
      setSaving(false);
    }
  };

  const hasContent = () =>
    Boolean(
      title.trim() ||
        notes.trim() ||
        tags.length ||
        photos.length ||
        ingredients.some((item) => item.name.trim() || item.amount.trim()) ||
        steps.some((step) => step.trim()) ||
        !isNew,
    );

  const wantLeave = () => !hasContent() || window.confirm(isNew ? '放弃正在写的这条菜谱？' : '放弃这次的修改？');

  // 底部标签随时可以点，离开编辑页之前先问一句，免得写了一半的内容丢掉。
  useEffect(() => {
    if (!leaveGuard) return undefined;
    leaveGuard.current = wantLeave;
    return () => {
      if (leaveGuard.current === wantLeave) leaveGuard.current = null;
    };
  });

  const cancel = () => {
    if (!wantLeave()) return;
    onCancel();
  };

  return (
    <div className="editor screen-enter">
      <header className="bar sticky">
        <button className="text-btn" onClick={cancel}>取消</button>
        <strong>{isNew ? '新菜谱' : '编辑菜谱'}</strong>
        <button className="text-btn strong" onClick={save} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
      </header>

      <div className="editor-body">
        {banner ? (
          <div className="banner">
            <Icon name="sparkle" size={18} />
            <div>
              <b>{banner}</b>
              {warnings && warnings.length ? (
                <ul>
                  {warnings.map((word) => (
                    <li key={word}>{word}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="photo-strip">
          {photos.map((photo, index) => (
            <div className="photo-tile" key={photo.key || photo.id}>
              {photo.id ? <Photo id={photo.id} kind="thumb" title={title} /> : <img src={photo.url} alt="" draggable={false} />}
              {index === 0 ? <span className="photo-badge">封面</span> : null}
              <button className="photo-remove" onClick={() => removePhoto(photo.key || photo.id)} aria-label="移除这张照片">
                <Icon name="close" size={12} width={2.6} />
              </button>
            </div>
          ))}
          {!photos.length && initial.aiCover ? (
            <div className="photo-tile ai-cover-tile" key="ai-cover">
              <Photo id={initial.aiCover} kind="thumb" title={title} />
              <span className="photo-badge">AI 封面</span>
            </div>
          ) : null}
          {photos.length < MAX_PHOTOS ? (
            <button className="photo-add" onClick={() => fileInput.current && fileInput.current.click()} disabled={reading}>
              <Icon name={reading ? 'clock' : 'plus'} size={22} />
              <span>{reading ? '处理中' : '加照片'}</span>
            </button>
          ) : null}
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files && event.target.files.length) addFiles(event.target.files);
            event.target.value = '';
          }}
        />

        <input className="title-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="菜名，例如 红烧肉" maxLength={40} />

        <div className="pair">
          <label className="field">
            <span>份量</span>
            <input value={servings} onChange={(event) => setServings(event.target.value)} placeholder="2 人份" maxLength={16} />
          </label>
          <label className="field">
            <span>耗时</span>
            <input value={time} onChange={(event) => setTime(event.target.value)} placeholder="30 分钟" maxLength={16} />
          </label>
        </div>

        <section className="edit-block">
          <h3>标签</h3>
          <div className="tag-picker">
            {PRESET_TAGS.map((tag) => (
              <button key={tag} className={`chip${tags.includes(tag) ? ' on' : ''}`} onClick={() => toggleTag(tag)}>
                {tag}
              </button>
            ))}
            {tags.filter((tag) => !PRESET_TAGS.includes(tag)).map((tag) => (
              <button key={tag} className="chip on" onClick={() => toggleTag(tag)}>
                {tag} ×
              </button>
            ))}
          </div>
          <div className="tag-add">
            <input
              value={customTag}
              onChange={(event) => setCustomTag(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addCustomTag();
                }
              }}
              placeholder="自定义标签，如 川菜"
              maxLength={10}
            />
            <button onClick={addCustomTag} disabled={!customTag.trim()}>添加</button>
          </div>
        </section>

        <section className="edit-block">
          <h3>
            食材<span>{ingredients.filter((item) => item.name.trim()).length}</span>
          </h3>
          <div className="ing-list">
            {ingredients.map((item, index) => (
              <div className="ing-row" key={index}>
                <IngredientField
                  className="ing-name-input"
                  value={item.name}
                  placeholder="食材"
                  onChange={(value) =>
                    setIngredients((current) => current.map((row, i) => (i === index ? { ...row, name: value } : row)))
                  }
                />
                <IngredientField
                  className="ing-amount-input"
                  value={item.amount}
                  placeholder="用量"
                  onChange={(value) =>
                    setIngredients((current) => current.map((row, i) => (i === index ? { ...row, amount: value } : row)))
                  }
                />
                {ingredients.length > 1 ? (
                  <button
                    className="row-remove"
                    aria-label="删除这行食材"
                    onClick={() => setIngredients((current) => current.filter((row, i) => i !== index))}
                  >
                    <Icon name="minus" size={15} width={2.2} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <button className="add-row" onClick={() => setIngredients((current) => [...current, { name: '', amount: '' }])}>
            <Icon name="plus" size={16} />
            添加食材
          </button>
        </section>

        <section className="edit-block">
          <h3>
            做法<span>{steps.filter((step) => step.trim()).length} 步</span>
          </h3>
          <div className="step-list">
            {steps.map((step, index) => (
              <StepField
                key={index}
                index={index}
                value={step}
                canRemove={steps.length > 1}
                onStartTimer={onStartTimer}
                onChange={(value) => setSteps((current) => current.map((row, i) => (i === index ? value : row)))}
                onRemove={() => setSteps((current) => current.filter((row, i) => i !== index))}
              />
            ))}
          </div>
          <button className="add-row" onClick={() => setSteps((current) => [...current, ''])}>
            <Icon name="plus" size={16} />
            添加一步
          </button>
        </section>

        <section className="edit-block">
          <h3>备注</h3>
          <NoteField value={notes} onChange={setNotes} />
        </section>

        {rawText ? (
          <details className="raw">
            <summary>查看识别原文</summary>
            <pre>{rawText}</pre>
          </details>
        ) : null}

        <div className="editor-bottom-space" />
      </div>

      {note ? (
        <div className="toast inline" role="status">
          {note}
        </div>
      ) : null}
    </div>
  );
}
