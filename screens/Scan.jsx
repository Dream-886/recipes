import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { ocrAdvice, preparePhoto, preprocessForOcr } from '../lib/image.js';
import { cancel as cancelOcr, describeStage, recognize, warmUp } from '../lib/ocr.js';
import { mergePages, parseRecipe } from '../lib/parse.js';
import { aiAvailable, aiScanPhoto } from '../lib/cloud.js';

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

const MAX_PAGES = 6;

// 照片转 base64 交给后端；拍出来的照片已经压过一轮，通常一两百 KB。
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取照片失败'));
    reader.readAsDataURL(blob);
  });
}

export default function Scan({ onParsed, onBack, leaveGuard }) {
  const [phase, setPhase] = useState('idle');
  const [stage, setStage] = useState({ label: '', progress: 0 });
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [slow, setSlow] = useState(false);
  const [queue, setQueue] = useState({ index: 0, total: 0, note: '' });
  const camera = useRef(null);
  const gallery = useRef(null);
  const alive = useRef(true);
  const [aiOn, setAiOn] = useState(null);
  const [engineNote, setEngineNote] = useState('');

  useEffect(() => {
    warmUp();
    aiAvailable().then((on) => {
      if (alive.current) setAiOn(on);
    });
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

  // 一次可以选好几张：挨个识别，拼成一道菜（多页菜谱常这么拍）。
  const start = async (files) => {
    const list = Array.from(files || []).filter(Boolean).slice(0, MAX_PAGES);
    if (!list.length) return;
    setError('');
    setSlow(false);
    setPhase('preparing');
    setQueue({ index: 0, total: list.length, note: '' });
    const objectUrls = [];
    try {
      const pages = [];
      const photos = [];
      const rawTexts = [];
      const notes = [];

      for (let index = 0; index < list.length; index += 1) {
        if (!alive.current) return;
        const file = list[index];
        setQueue({ index, total: list.length, note: '正在处理照片' });
        const prepared = await preparePhoto(file);
        const objectUrl = URL.createObjectURL(prepared.blob);
        objectUrls.push(objectUrl);
        if (!alive.current) return;
        setPreview(index === 0 ? objectUrl : '');
        setQueue({ index, total: list.length, note: '正在校正画面' });

        // 第一优先：交给后端的豆包视觉模型。它不光认字，还能看懂
        // 这是哪道菜、成品照也能补出做法。失败了再退回本地 OCR。
        let usedAi = false;
        if (aiOn) {
          setPhase('running');
          setStage({ label: 'AI 正在看这张照片', progress: 0.45, stage: 'ai' });
          setQueue({ index, total: list.length, note: 'AI 识别中，一般两三秒' });
          try {
            const dataUrl = await blobToDataUrl(prepared.blob);
            const result = await aiScanPhoto(dataUrl, 'image/jpeg');
            if (!alive.current) return;
            const r = result && result.recipe;
            if (r && (r.name || r.ingredients.length || r.steps.length)) {
              pages.push({
                title: r.name,
                servings: r.serving,
                time: r.time,
                tags: r.tags,
                notes: r.desc,
                ingredients: r.ingredients.map((item) => ({
                  name: item.name,
                  amount: item.amount,
                })),
                steps: r.steps,
                warnings: [],
              });
              rawTexts.push(
                [r.name, r.desc, ...r.ingredients.map((i) => `${i.name} ${i.amount}`), ...r.steps]
                  .filter(Boolean)
                  .join('\n'),
              );
              usedAi = true;
              setEngineNote('豆包视觉模型');
            }
          } catch (aiFailure) {
            if (!alive.current) return;
            if (aiFailure && aiFailure.message === '已取消') throw aiFailure;
            setEngineNote('AI 没连上，已改用本地识别');
          }
        }
        if (!alive.current) return;

        if (!usedAi) {
          // 先把照片扶正、去阴影、提对比，再交给 OCR：随手拍的菜谱纸
          // 歪一点、有反光，识别率差很多。
          const preparedForOcr = await preprocessForOcr(file);
          if (!alive.current) return;
          setQueue({ index, total: list.length, note: ocrAdvice(preparedForOcr.stats) });

          setPhase('running');
          setStage({ label: describeStage('loading tesseract core'), progress: 0, stage: 'loading tesseract core' });
          const { text: raw, title: titleHint } = await recognize(preparedForOcr.canvas, (progress) => {
            if (!alive.current) return;
            setStage({ label: progress.label, progress: progress.progress, stage: progress.stage });
          });
          if (!alive.current) return;
          if (raw && raw.trim()) {
            pages.push(parseRecipe(raw, titleHint));
            rawTexts.push(raw);
          }
        }
        photos.push({
          key: `scan-${index}`,
          blob: prepared.blob,
          thumb: prepared.thumb,
          width: prepared.width,
          height: prepared.height,
          url: objectUrl,
        });
      }

      if (!alive.current) return;
      if (!pages.length) throw new Error('这几张图里没读到文字，换一张清楚一点的，或者把配方文字粘贴进来');

      const merged = mergePages(pages);
      if (list.length > 1) notes.push(`合并了 ${list.length} 张照片`);
      onParsed(
        {
          title: merged.title,
          servings: merged.servings,
          time: merged.time,
          tags: merged.tags,
          notes: [merged.notes, ...notes].filter(Boolean).join('\n'),
          ingredients: merged.ingredients,
          steps: merged.steps,
          photos,
        },
        rawTexts.join('\n\n'),
        merged.warnings,
      );
      objectUrls.length = 0;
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
      if (objectUrls.length) {
        for (const url of objectUrls) URL.revokeObjectURL(url);
        if (!alive.current) setPreview('');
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
          <div className="scan-frame">
            {preview ? <img src={preview} alt="正在识别的配方照片" /> : <span className="scan-blank"><Icon name="image" size={40} /></span>}
            <span className="scan-line" aria-hidden="true" />
          </div>
          <h2>
            {queue.total > 1 ? `第 ${queue.index + 1} / ${queue.total} 张` : stage.label || '正在识别'}
          </h2>
          <p className="scan-sub">
            {queue.note ? (
              queue.note
            ) : queue.total > 1 ? (
              `正在识别第 ${queue.index + 1} 张，共 ${queue.total} 张`
            ) : phase === 'running' && stage.stage === 'recognizing text'
              ? `读完这一页大概要十几秒 · ${percent}%`
              : stage.stage === 'ai'
                ? '照片会加密送到后端做识别，识别完不留存'
                : slow
                  ? '第一次使用要加载识别引擎（约 5 MB），中文模型已内置，之后会快很多'
                  : '正在本机识别'}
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
              AI 识别
            </span>
            <h1>拍一张照片，<br />我来整理成菜谱</h1>
            <p>
              手写配方、印刷菜单、拍下做好的菜都行。AI 会填好菜名、食材和步骤，
              存之前可以逐条改。
            </p>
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
              <small>可多选，最多 {MAX_PAGES} 张</small>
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
              if (file) start([file]);
            }}
          />
          <input
            ref={gallery}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => {
              const files = event.target.files ? Array.from(event.target.files) : [];
              event.target.value = '';
              if (files.length) start(files);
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
            {aiOn === false
              ? '当前用的是本机识别：照片不出手机，中文模型已内置。AI 识别连不上时也会自动走这条路。'
              : '照片会送到后端由 AI 识别，用完即弃、不存档；连不上 AI 时自动改用本机识别，照片不出手机。'}
            {' '}手写字迹容易认错，存之前可以逐条改。
          </p>
        </>
      )}
    </div>
  );
}
