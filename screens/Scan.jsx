import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { preparePhoto } from '../lib/image.js';
import { cancel as cancelOcr, describeStage, recognize, warmUp } from '../lib/ocr.js';
import { parseRecipe } from '../lib/parse.js';

const SAMPLE = `红烧肉（3人份）

食材
五花肉 500克
冰糖 25克
生姜 4片
八角 2颗
生抽 2勺
老抽 1勺

做法
1. 五花肉切块，冷水下锅焯水，撇去浮沫。
2. 小火炒糖色，倒入肉块翻炒上色。
3. 加调料和热水，小火焖 50 分钟，大火收汁。`;

export default function Scan({ onParsed, onBack, leaveGuard }) {
  const [phase, setPhase] = useState('idle');
  const [stage, setStage] = useState({ label: '', progress: 0 });
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [slow, setSlow] = useState(false);
  const camera = useRef(null);
  const gallery = useRef(null);
  const alive = useRef(true);

  useEffect(() => {
    warmUp();
    alive.current = true;
    return () => {
      alive.current = false;
      cancelOcr();
    };
  }, []);

  useEffect(() => {
    if (phase !== 'running') return undefined;
    const timer = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timer);
  }, [phase]);

  // 底部的标签栏随时能点：识别到一半就走会白等一场，先问一句。
  useEffect(() => {
    if (!leaveGuard) return undefined;
    const guard = () =>
      phase === 'preparing' || phase === 'running'
        ? window.confirm('照片还在识别，现在离开就取消了。')
        : true;
    leaveGuard.current = guard;
    return () => {
      if (leaveGuard.current === guard) leaveGuard.current = null;
    };
  });

  const start = async (file) => {
    if (!file) return;
    setError('');
    setSlow(false);
    setPhase('preparing');
    let objectUrl = '';
    try {
      const prepared = await preparePhoto(file);
      objectUrl = URL.createObjectURL(prepared.blob);
      if (!alive.current) return;
      setPreview(objectUrl);
      setPhase('running');
      setStage({ label: describeStage('loading tesseract core'), progress: 0, stage: 'loading tesseract core' });

      const { text: raw, title: titleHint } = await recognize(prepared.blob, (progress) => {
        if (!alive.current) return;
        setStage({ label: progress.label, progress: progress.progress, stage: progress.stage });
      });
      if (!alive.current) return;
      const parsed = parseRecipe(raw, titleHint);
      if (!raw.trim()) throw new Error('这张图里没读到文字，换一张清楚一点的，或者把配方文字粘贴进来');
      onParsed(
        {
          title: parsed.title,
          servings: parsed.servings,
          time: parsed.time,
          tags: parsed.tags,
          notes: parsed.notes,
          ingredients: parsed.ingredients,
          steps: parsed.steps,
          photos: [{ key: 'scan', blob: prepared.blob, thumb: prepared.thumb, width: prepared.width, height: prepared.height, url: objectUrl }],
        },
        raw,
        parsed.warnings,
      );
      objectUrl = '';
    } catch (failure) {
      if (!alive.current) return;
      const message = failure && failure.message ? failure.message : '识别失败';
      if (message === '已取消') {
        setPhase('idle');
        return;
      }
      setError(message);
      setPhase('error');
    } finally {
      if (objectUrl && alive.current) {
        URL.revokeObjectURL(objectUrl);
        setPreview('');
      }
    }
  };

  const stop = async () => {
    await cancelOcr();
    setPhase('idle');
    setPreview('');
  };

  const usePastedText = () => {
    const parsed = parseRecipe(text);
    if (!parsed.title && !parsed.ingredients.length && !parsed.steps.length) {
      setError('这段文字里没认出菜谱内容，再检查一下？');
      return;
    }
    setError('');
    onParsed(
      {
        title: parsed.title,
        servings: parsed.servings,
        time: parsed.time,
        tags: parsed.tags,
        notes: parsed.notes,
        ingredients: parsed.ingredients,
        steps: parsed.steps,
        photos: [],
      },
      text,
      parsed.warnings,
    );
  };

  const percent = Math.round(Math.min(1, Math.max(0, stage.progress || 0)) * 100);
  const busy = phase === 'preparing' || phase === 'running';

  return (
    <div className="scan">
      <header className="bar">
        <button className="round plain" onClick={phase === 'running' ? stop : onBack} aria-label={phase === 'running' ? '取消识别' : '返回'}>
          <Icon name={phase === 'running' ? 'close' : 'back'} size={20} />
        </button>
        <strong>识别配方</strong>
        <span className="bar-spacer" />
      </header>

      {busy ? (
        <div className="scanning">
          <div className={`scan-frame${phase === 'running' ? ' running' : ''}`}>
            {preview ? <img src={preview} alt="正在识别的配方照片" /> : <span className="scan-blank"><Icon name="image" size={40} /></span>}
            <span className="scan-line" aria-hidden="true" />
          </div>
          <h2>{phase === 'preparing' ? '正在处理照片' : stage.label || '正在识别'}</h2>
          <p className="scan-sub">
            {phase === 'running' && stage.stage === 'recognizing text'
              ? `读完这一页大概要十几秒 · ${percent}%`
              : slow
                ? '第一次使用要加载识别引擎（约 5 MB），中文模型已内置，之后会快很多'
                : '照片只在这台手机上处理，不会上传'}
          </p>
          <div className="progress">
            <span style={{ width: `${phase === 'preparing' ? 6 : Math.max(6, percent)}%` }} />
          </div>
          <button className="btn ghost" onClick={stop}>取消</button>
        </div>
      ) : (
        <>
          <div className="scan-intro">
            <span className="scan-badge">
              <Icon name="sparkle" size={16} />
              一键识别
            </span>
            <h1>拍一张配方，<br />我来整理成菜谱</h1>
            <p>菜单、配方卡、手写的方子纸都能试。拍清楚、放平整，认出来的字会填进菜名、食材和步骤。</p>
          </div>

          {error ? (
            <div className="scan-error">
              <Icon name="close" size={16} />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="scan-actions">
            <button className="shot camera" onClick={() => camera.current && camera.current.click()} disabled={pasting}>
              <Icon name="camera" size={24} />
              <span>拍照识别</span>
              <small>对着配方卡拍一张</small>
            </button>
            <button className="shot album" onClick={() => gallery.current && gallery.current.click()} disabled={pasting}>
              <Icon name="image" size={24} />
              <span>从相册选</span>
              <small>选已有的配方照片</small>
            </button>
          </div>

          <input
            ref={camera}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => {
              const file = event.target.files && event.target.files[0];
              event.target.value = '';
              start(file);
            }}
          />
          <input
            ref={gallery}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files && event.target.files[0];
              event.target.value = '';
              start(file);
            }}
          />

          <div className="or"><span>或者</span></div>

          {pasting ? (
            <div className="paste">
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={`把配方文字粘在这里，例如：\n\n${SAMPLE}`}
                rows={10}
                spellCheck={false}
              />
              <div className="paste-actions">
                <button className="btn ghost" onClick={() => setPasting(false)}>取消</button>
                <button className="btn primary" onClick={usePastedText} disabled={!text.trim()}>整理成菜谱</button>
              </div>
              <p className="hint">不用排版，认出「食材」「做法」这样的词就够了。</p>
            </div>
          ) : (
            <div className="paste-entry">
              <button className="link-row" onClick={() => setPasting(true)}>
                <Icon name="edit" size={18} />
                <span>粘贴文字整理</span>
                <Icon name="chevron" size={16} />
              </button>
              <button className="link-row" onClick={onBack}>
                <Icon name="plus" size={18} />
                <span>直接手动录入</span>
                <Icon name="chevron" size={16} />
              </button>
            </div>
          )}

          <p className="scan-foot">
            <Icon name="check" size={14} />
            文字识别在这台手机上完成，照片不上传；中文模型已随 App 内置，第一次使用需联网加载识别引擎（约 5 MB）。手写字迹容易认错，存之前可以逐条改。
          </p>
        </>
      )}
    </div>
  );
}
