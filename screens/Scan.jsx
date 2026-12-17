import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { preparePhoto } from '../lib/image.js';
import { mergePages, parseRecipe } from '../lib/parse.js';
import { aiFormula, aiImportDouyin, aiScanPhoto, aiStatusInfo } from '../lib/cloud.js';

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
const FORMULA_MAX = 2;
const wan = (value) => {
  const n = Number(value || 0);
  if (n >= 10000) return `${(n / 10000).toFixed(1)} 万`;
  return String(n);
};

// 照片转 base64 交给后端；拍出来的照片已经压过一轮，通常一两百 KB。
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取照片失败'));
    reader.readAsDataURL(blob);
  });
}

export default function Scan({ onParsed, onBack, leaveGuard, onBusy }) {
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState('');
  const [shots, setShots] = useState([]);
  const [elapsed, setElapsed] = useState(0);
  const [pasting, setPasting] = useState(false);
  // 今天还能认几次；接口没网或者没开 AI 时是 null，界面上就不显示。
  const [remaining, setRemaining] = useState(null);
  const [text, setText] = useState('');
  // 抖音图文链接导入：和照片/文字识别放在同一个入口里。
  const [linkMode, setLinkMode] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState('');
  // 复核模型 Lite 的免费额度，用来在页面上展示剩余/已用。
  const [liteQuota, setLiteQuota] = useState(null);
  // 配料表反推料汁：先选 1-2 张照片，再提交给 Pro 读标签 + Lite 复核。
  const [formulaMode, setFormulaMode] = useState(false);
  const [formulaShots, setFormulaShots] = useState([]);
  const [formulaError, setFormulaError] = useState('');
  // 这一轮是照片识别、链接导入还是配料表反推：识别中页和失败页按它换文案。
  const [runMode, setRunMode] = useState('photo');
  const [failMode, setFailMode] = useState('photo');
  const [queue, setQueue] = useState({ index: 0, total: 0 });
  const camera = useRef(null);
  const gallery = useRef(null);
  const formulaCamera = useRef(null);
  const formulaGallery = useRef(null);
  const formulaShotUrls = useRef([]);
  const alive = useRef(true);
  // 每一轮识别的编号：取消或重开就 +1，在飞的请求回来发现自己过期了就直接作废，
  // 不会把人带到编辑器去。
  const runId = useRef(0);
  const startedAt = useRef(0);

  const busy = phase === 'preparing' || phase === 'running';
  const multi = queue.total > 1;
  const donePages = Math.min(queue.index, queue.total);

  useEffect(() => {
    let alive = true;
    aiStatusInfo()
      .then((data) => {
        if (!alive || !data) return;
        if (data.remaining != null) setRemaining(data.remaining);
        if (data.lite && data.lite.free) setLiteQuota(data.lite.free);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      formulaShotUrls.current.forEach((url) => URL.revokeObjectURL(url));
      formulaShotUrls.current = [];
    };
  }, []);

  // 秒表。进度只能报真实的东西：已经用了几秒。
  useEffect(() => {
    if (!busy) return undefined;
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt.current) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [busy]);

  // 识别中把底部标签栏收起来：这会儿切页只会把这一轮丢掉。
  useEffect(() => {
    if (onBusy) onBusy(busy || phase === 'error');
  }, [busy, phase, onBusy]);

  useEffect(
    () => () => {
      if (onBusy) onBusy(false);
    },
    [onBusy],
  );

  // 底部的标签栏随时能点：识别到一半就走会白等一场，先问一句。
  useEffect(() => {
    if (!leaveGuard) return undefined;
    const guard = () => (busy ? window.confirm('照片还在识别，现在离开就取消了。') : true);
    leaveGuard.current = guard;
    return () => {
      if (leaveGuard.current === guard) leaveGuard.current = null;
    };
  });

  // 一次可以选好几张：挨个识别，拼成一道菜（多页菜谱常这么拍）。
  const start = async (files) => {
    const list = Array.from(files || []).filter(Boolean).slice(0, MAX_PAGES);
    if (!list.length) return;
    const myRun = (runId.current += 1);
    const mine = () => alive.current && runId.current === myRun;

    setError('');
    setRunMode('photo');
    setFailMode('photo');
    setLinkMode(false);
    setLinkError('');
    setFormulaMode(false);
    setFormulaError('');
    setPhase('preparing');
    setQueue({ index: 0, total: list.length });
    startedAt.current = Date.now();
    setElapsed(0);
    setPreview('');

    // 先把每一张的预览摆出来（还没压缩），多张时一眼能看到拍了几张；
    // 轮到哪张就换成压缩后的那张。
    const rawUrls = list.map((file) => URL.createObjectURL(file));
    const swapped = new Set();
    setShots(rawUrls);
    const objectUrls = [];
    try {
      const pages = [];
      const photos = [];
      const rawTexts = [];
      const notes = [];

      for (let index = 0; index < list.length; index += 1) {
        if (!mine()) return;
        const file = list[index];
        const prepared = await preparePhoto(file);
        const objectUrl = URL.createObjectURL(prepared.blob);
        objectUrls.push(objectUrl);
        if (!mine()) return;

        setQueue({ index, total: list.length });
        setPreview(objectUrl);
        swapped.add(index);
        URL.revokeObjectURL(rawUrls[index]);
        setShots((previous) => previous.map((url, at) => (at === index ? objectUrl : url)));

        // 只走豆包视觉模型：它不光认字，还能看懂这是哪道菜、
        // 成品照也能补出做法。没有本地兜底了。
        setPhase('running');
        const dataUrl = await blobToDataUrl(prepared.blob);
        if (!mine()) return;
        const result = await aiScanPhoto(dataUrl, 'image/jpeg');
        if (!mine()) return;
        const r = result && result.recipe;
        if (!r || (!r.name && !r.ingredients.length && !r.steps.length)) {
          throw new Error('这张图里没认出菜谱内容，换一张清楚一点的试试');
        }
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
        photos.push({
          key: `scan-${index}`,
          blob: prepared.blob,
          thumb: prepared.thumb,
          width: prepared.width,
          height: prepared.height,
          url: objectUrl,
        });
      }

      if (!mine()) return;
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
        '已从照片识别，请核对',
      );
      // 照片还要拿去存，这些地址留着别回收。
      objectUrls.length = 0;
    } catch (failure) {
      if (!mine()) return;
      // 只有额度用完 / 没开通 / 密钥失效才说「到期」，别的错误照实说，
      // 免得用户看到「到期」跑去充值，其实只是图太大或者网络抖了一下。
      const code = (failure && failure.code) || '';
      const status = (failure && failure.status) || 0;
      let message;
      if (code === 'expired' || status === 402) {
        message = 'AI 识别到期啦，续上之后就能继续用';
      } else if (code === 'timeout' || status === 504) {
        message = 'AI 想太久了，换一张试试';
      } else if (status === 401) {
        message = '登录过期了，重新登录再试';
      } else if (status === 0 || code === 'network' || code === 'offline') {
        message = '连不上 AI 识别服务，检查一下网络再试';
      } else if (status === 413) {
        message = '照片太大了，换一张再试';
      } else if (code === 'upstream') {
        message = 'AI 识别服务忙不过来，过一会儿再试';
      } else {
        message = (failure && failure.message) || '识别失败';
      }
      setError(message);
      setPhase('error');
    } finally {
      // 没轮到的那几张原始预览也一起收掉，别留着占内存。
      rawUrls.forEach((url, index) => {
        if (!swapped.has(index)) URL.revokeObjectURL(url);
      });
      if (objectUrls.length) {
        for (const url of objectUrls) URL.revokeObjectURL(url);
        if (alive.current && runId.current === myRun) {
          setShots([]);
          setPreview('');
        }
      }
    }
  };

  // 取消：把这一轮作废，回到入口。在飞的请求回来也不会再跳编辑器。
  const stop = () => {
    runId.current += 1;
    setPhase('idle');
    setPreview('');
    setShots([]);
    setElapsed(0);
    setError('');
    setRunMode('photo');
    setFailMode('photo');
  };

  const clearFormulaShots = () => {
    formulaShotUrls.current.forEach((url) => URL.revokeObjectURL(url));
    formulaShotUrls.current = [];
    setFormulaShots([]);
  };

  const addFormulaFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter(Boolean);
    if (!incoming.length) return;
    const room = FORMULA_MAX - formulaShots.length;
    if (room <= 0) {
      setFormulaError('最多 2 张照片：配料表和营养成分表');
      return;
    }
    const picked = incoming.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }));
    picked.forEach((item) => formulaShotUrls.current.push(item.url));
    setFormulaShots((previous) => [...previous, ...picked].slice(0, FORMULA_MAX));
    setFormulaError(incoming.length > room ? '最多 2 张照片，多出来的已经忽略了' : '');
  };

  const removeFormulaShot = (url) => {
    URL.revokeObjectURL(url);
    formulaShotUrls.current = formulaShotUrls.current.filter((item) => item !== url);
    setFormulaShots((previous) => previous.filter((item) => item.url !== url));
  };

  const openFormula = () => {
    setLinkMode(false);
    setPasting(false);
    setLinkError('');
    setFormulaError('');
    setFormulaMode(true);
  };

  const closeFormula = () => {
    clearFormulaShots();
    setFormulaError('');
    setFormulaMode(false);
  };

  // 抖音图文帖：把整段分享文案发给后端解析图集，再由 AI 逐组读图整理。
  const startLink = async () => {
    const raw = linkText.trim();
    if (!raw) return;
    if (!/douyin\.com/i.test(raw)) {
      setLinkError('没找到抖音链接，把整段分享文案粘进来试试');
      return;
    }
    const myRun = (runId.current += 1);
    const mine = () => alive.current && runId.current === myRun;

    setError('');
    setLinkError('');
    setFormulaMode(false);
    setFormulaError('');
    setRunMode('link');
    setFailMode('link');
    setPhase('running');
    setQueue({ index: 0, total: 0 });
    startedAt.current = Date.now();
    setElapsed(0);
    setPreview('');
    setShots([]);

    try {
      const result = await aiImportDouyin(raw);
      if (!mine()) return;
      const r = result && result.recipe;
      if (!r || (!r.name && !(r.ingredients && r.ingredients.length) && !(r.steps && r.steps.length))) {
        throw new Error('这篇图文里没认出菜谱内容，换一篇试试');
      }
      const source = (result && result.source) || {};
      const sourceLine = source.author ? `来源：抖音 @${source.author}` : '来源：抖音图文';
      const draft = {
        title: r.name || '',
        servings: r.serving || '',
        time: r.time || '',
        tags: r.tags || [],
        notes: [r.desc, sourceLine].filter(Boolean).join('\n'),
        ingredients: (r.ingredients || []).map((item) => ({ name: item.name, amount: item.amount || '' })),
        steps: r.steps || [],
        photos: [],
      };
      const original = [source.author ? `抖音 @${source.author}` : '抖音图文', source.caption || '']
        .filter(Boolean)
        .join('\n');
      onParsed(draft, original, (result && result.warnings) || [], '已从抖音图文整理，请核对');
    } catch (failure) {
      if (!mine()) return;
      const code = (failure && failure.code) || '';
      const status = (failure && failure.status) || 0;
      let message;
      if (code === 'expired' || status === 402) {
        message = 'AI 识别到期啦，续上之后就能继续用';
      } else if (code === 'timeout' || status === 504) {
        message = 'AI 想太久了，再试一次';
      } else if (status === 401) {
        message = '登录过期了，重新登录再试';
      } else if (status === 0 || code === 'network' || code === 'offline') {
        message = '连不上 AI 识别服务，检查一下网络再试';
      } else if (status === 429) {
        message = (failure && failure.message) || '今天的识别次数用完了，明天再来';
      } else if (status === 400 || status === 422) {
        message = (failure && failure.message) || '这篇图文没认出菜谱，换一篇试试';
      } else if (code === 'upstream') {
        message = 'AI 识别服务忙不过来，过一会儿再试';
      } else {
        message = (failure && failure.message) || '识别失败';
      }
      setError(message);
      setPhase('error');
    }
  };

  // 配料表反推：Pro 读瓶身配料表/营养成分表，Lite 复核配比，结果进编辑器。
  const startFormula = async () => {
    const files = formulaShots.map((shot) => shot.file).slice(0, FORMULA_MAX);
    if (!files.length) return;
    const myRun = (runId.current += 1);
    const mine = () => alive.current && runId.current === myRun;

    setError('');
    setFormulaError('');
    setFormulaMode(false);
    clearFormulaShots();
    setRunMode('formula');
    setFailMode('formula');
    setPhase('preparing');
    setQueue({ index: 0, total: files.length });
    startedAt.current = Date.now();
    setElapsed(0);
    setPreview('');
    setShots([]);

    const tempUrls = [];
    try {
      const prepared = [];
      const previews = [];
      for (let index = 0; index < files.length; index += 1) {
        if (!mine()) return;
        const item = await preparePhoto(files[index]);
        prepared.push(item);
        const url = URL.createObjectURL(item.blob);
        tempUrls.push(url);
        previews.push(url);
        setPreview(previews[0]);
        setQueue({ index: index + 1, total: files.length });
        setShots(previews.slice());
      }
      const images = [];
      for (const item of prepared) {
        if (!mine()) return;
        images.push({ image: await blobToDataUrl(item.blob), mime: 'image/jpeg' });
      }
      if (!mine()) return;
      setPhase('running');
      const result = await aiFormula(images);
      if (!mine()) return;

      const recipe = result && result.recipe;
      if (!recipe || (!recipe.name && !(recipe.ingredients || []).length && !(recipe.steps || []).length)) {
        throw new Error('这份标签没反推出可用配方，换一张清楚点的照片试试');
      }
      const formula = (result && result.formula) || {};
      const label = (result && result.label) || {};
      const productName = (label.product && label.product.name) || '';
      const additive = (formula.additivePlan || []).map((item) => {
        const role = item.role ? `（${item.role}）` : '';
        const alt = item.homeAlternative ? ` → 家庭版：${item.homeAlternative}` : '';
        return `${item.name}${role}${alt}`;
      });
      const check = formula.nutritionCheck;
      const checkLines = [];
      if (check) {
        if (check.labelBasis) checkLines.push(`标签基准：${check.labelBasis}`);
        if (check.labelSodiumMg != null) {
          checkLines.push(
            `标签钠：${check.labelSodiumMg}mg${check.saltEquivalentG != null ? `（约合盐 ${check.saltEquivalentG}g）` : ''}`,
          );
        }
        if (check.note) checkLines.push(check.note);
      }
      const confidenceText = { high: '高', medium: '中', low: '低' }[formula.confidence] || '中';
      const notes = [
        recipe.desc,
        '按瓶身配料表反推的近似配方，非原厂配方，仅供参考。',
        `反推置信度：${confidenceText}`,
        additive.length ? `原标签里的食品添加剂与家庭替代：\n${additive.join('\n')}` : '',
        checkLines.length ? `营养核对：\n${checkLines.join('\n')}` : '',
        productName ? `来源：${productName} 瓶身配料表` : '来源：瓶身配料表',
      ]
        .filter(Boolean)
        .join('\n\n');
      const rawText =
        label.rawText ||
        [
          productName ? `产品：${productName}` : '',
          label.ingredients && label.ingredients.length ? `配料表：${label.ingredients.join('、')}` : '',
          label.nutrition && label.nutrition.basis ? `营养成分表：${label.nutrition.basis}` : '',
        ]
          .filter(Boolean)
          .join('\n');
      onParsed(
        {
          title: recipe.name || (productName ? `${productName}（复刻版）` : '复刻料汁'),
          servings: recipe.serving || '',
          time: recipe.time || '',
          tags: Array.from(new Set(['复刻料汁', ...(recipe.tags || [])])).slice(0, 8),
          notes,
          ingredients: (recipe.ingredients || []).map((item) => ({ name: item.name, amount: item.amount || '' })),
          steps: recipe.steps || [],
          photos: [],
        },
        rawText,
        formula.caveats || (result && result.warnings) || [],
        '已按配料表反推，请核对',
      );
    } catch (failure) {
      if (!mine()) return;
      const code = (failure && failure.code) || '';
      const status = (failure && failure.status) || 0;
      let message;
      if (code === 'expired' || status === 402) {
        message = 'AI 识别到期啦，续上之后就能继续用';
      } else if (code === 'timeout' || status === 504) {
        message = 'AI 想太久了，再试一次';
      } else if (status === 401) {
        message = '登录过期了，重新登录再试';
      } else if (status === 0 || code === 'network' || code === 'offline') {
        message = '连不上 AI 识别服务，检查一下网络再试';
      } else if (status === 429) {
        message = (failure && failure.message) || '今天的识别次数用完了，明天再来';
      } else if (status === 400 || status === 422) {
        message = (failure && failure.message) || '这份标签没认出菜谱，换一张试试';
      } else if (code === 'upstream') {
        message = 'AI 识别服务忙不过来，过一会儿再试';
      } else {
        message = (failure && failure.message) || '识别失败';
      }
      setError(message);
      setPhase('error');
    } finally {
      tempUrls.forEach((url) => URL.revokeObjectURL(url));
      if (alive.current && runId.current === myRun) {
        setShots([]);
        setPreview('');
      }
    }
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
      '已整理成菜谱，请核对',
    );
  };

  return (
    <div className={`scan${busy || phase === 'error' ? ' busy' : ''}`}>
      <header className="bar">
        <button
          className="round plain"
          onClick={busy || phase === 'error' ? stop : onBack}
          aria-label={busy ? '取消识别' : '返回'}
        >
          <Icon name={busy || phase === 'error' ? 'close' : 'back'} size={20} />
        </button>
        <strong>识别配方</strong>
        <span className="bar-spacer" />
      </header>

      {busy ? (
        <div className="live" aria-live="polite">
          <div className="live-top">
            <h2>
              {runMode === 'formula'
                ? '正在反推料汁配方'
                : runMode === 'link'
                  ? '正在整理抖音图文'
                  : '正在识别菜谱'}
            </h2>
            <p className="live-sub">
              <i className="live-dot" />
              {runMode === 'formula'
                ? '豆包 Pro 读标签 · Lite 复核配比 · 约半分钟'
                : runMode === 'link'
                  ? '解析分享链接并读图 · 一般要半分钟到一分钟'
                  : multi
                    ? `共 ${queue.total} 张 · 会拼成同一道菜`
                    : 'AI 读图 · 一般在几秒内'}
            </p>
          </div>

          {/* 识别中途拿不到任何真内容（接口一次返回），所以不放占位卡片；
              只摆正在读的那张照片，多张时下方带上三张缩略图，其余让位给底部的真实进度。 */}
          <div className="live-canvas">
            {runMode === 'link' ? (
              <div className="live-shot link-live-shot">
                <Icon name="share" size={28} />
                <span>抖音图文</span>
              </div>
            ) : (
              <div className="live-shot">
                {preview ? <img src={preview} alt="正在识别的配方照片" /> : <Icon name="image" size={22} />}
              </div>
            )}

            {runMode === 'formula' ? (
              shots.length > 1 ? (
                <div className="live-pages">
                  {shots.map((url) => (
                    <span key={url} className="live-pg on">
                      <img src={url} alt="" />
                    </span>
                  ))}
                  <span className="live-pages-txt">已选 {shots.length} 张</span>
                </div>
              ) : null
            ) : runMode !== 'link' && multi ? (
              <div className="live-pages">
                {shots.map((url, index) => (
                  <span key={url} className={`live-pg${index < queue.index ? ' done' : index === queue.index ? ' on' : ''}`}>
                    <img src={url} alt="" />
                    {index < queue.index ? <b className="live-ok">✓</b> : null}
                  </span>
                ))}
                <span className="live-pages-txt">
                  {queue.index ? `第 ${queue.index} 张已读完` : '正在读第 1 张'}
                </span>
              </div>
            ) : null}
          </div>

          <div className="live-bottom">
            <div className="live-meta">
              <b>
                {runMode === 'formula'
                  ? 'AI 正在读标签并核算配比'
                  : runMode === 'link'
                    ? 'AI 正在读图整理'
                    : multi
                      ? `第 ${queue.index + 1} 张正在认`
                      : '正在读照片里的字'}
              </b>
              <span>
                {runMode === 'formula'
                  ? `已用 ${elapsed} 秒`
                  : runMode === 'link'
                    ? `已用 ${elapsed} 秒`
                    : multi
                      ? `已读完 ${donePages} / ${queue.total} 张`
                      : `已用 ${elapsed} 秒`}
              </span>
            </div>
            {/* 没有真实百分比可报的走不确定式流动；多张按读完的张数走真进度。 */}
            {runMode === 'photo' && multi ? (
              <div className="live-track">
                <i style={{ width: `${Math.round((donePages / Math.max(1, queue.total)) * 100)}%` }} />
              </div>
            ) : (
              <div className="live-track indet">
                <i />
              </div>
            )}
            <button className="btn ghost live-cancel" onClick={stop}>
              取消
            </button>
            <p className="live-foot">
              <Icon name="check" size={13} />
              {runMode === 'link'
                ? '链接只用来读取图文，不保存原图。'
                : runMode === 'formula'
                  ? '照片只用来识别标签，用完即弃、不存档。'
                  : '照片只用来识别，认完不留存。'}
            </p>
          </div>
        </div>
      ) : phase === 'error' ? (
        <div className="scan-fail">
          <div className="scan-fail-main">
            <span className="fail-mark" aria-hidden="true">
              !
            </span>
            <h2>
              {failMode === 'formula'
                ? '这份标签没认清楚'
                : failMode === 'link'
                  ? '这个链接没认出来'
                  : '这张没认清楚'}
            </h2>
            <p>
              {error ||
                (failMode === 'formula'
                  ? '换一张清楚点的配料表照片，或者把配料表和营养成分表分开拍。'
                  : failMode === 'link'
                    ? '换个链接，或者把图文截图发我识别。'
                    : '换一张清楚一点的再试一次。')}
            </p>
          </div>
          {failMode === 'formula' ? (
            <div className="fail-actions">
              <button
                className="btn primary"
                onClick={() => {
                  stop();
                  openFormula();
                }}
              >
                重新拍配料表
              </button>
              <button className="btn ghost" onClick={() => camera.current && camera.current.click()}>
                改用拍照识别
              </button>
              <button className="fail-cancel" onClick={stop}>
                取消
              </button>
            </div>
          ) : failMode === 'link' ? (
            <div className="fail-actions">
              <button
                className="btn primary"
                onClick={() => {
                  stop();
                  setLinkMode(true);
                }}
              >
                重新贴链接
              </button>
              <button className="btn ghost" onClick={() => camera.current && camera.current.click()}>
                改用拍照识别
              </button>
              <button className="fail-cancel" onClick={stop}>
                取消
              </button>
            </div>
          ) : (
            <div className="fail-actions">
              <button className="btn primary" onClick={() => camera.current && camera.current.click()}>
                重新拍一张
              </button>
              <button className="btn ghost" onClick={() => gallery.current && gallery.current.click()}>
                从相册换一张
              </button>
              <button className="fail-cancel" onClick={stop}>
                取消
              </button>
            </div>
          )}
          <p className="fail-foot">
            {failMode === 'formula'
              ? '照片只用于识别，用完即弃、不存档；换一张清楚点的标签再试。'
              : failMode === 'link'
                ? '没有读取到菜谱内容，换个链接或截图试试。'
                : '这张照片已经丢掉了，没有留在服务器上。'}
          </p>
        </div>
      ) : (
        <>
          <div className="scan-intro">
            <span className="scan-badge">
              <Icon name="sparkle" size={16} />
              AI 识别
            </span>
            {remaining != null ? <span className="scan-remain">今日还剩 {remaining} 次</span> : null}
            <h1>
              拍张照片或贴个链接，
              <br />
              我来整理成菜谱
            </h1>
            <p>
              手写配方、印刷菜单、拍下做好的菜都行；抖音图文帖直接贴分享链接，拍瓶身配料表也能反推料汁。
              AI 会填好菜名、食材和步骤，存之前可以逐条改。
            </p>
            {liteQuota ? (
              <p className="scan-quota">
                复核模型 Lite 免费额度：剩 {wan(liteQuota.remaining)} / 已用 {wan(liteQuota.used)} / 共{' '}
                {wan(liteQuota.total)} token
              </p>
            ) : null}
          </div>

          <div className="scan-actions">
            <button
              className="shot camera"
              onClick={() => camera.current && camera.current.click()}
              disabled={pasting}
            >
              <Icon name="camera" size={24} />
              <span>拍照识别</span>
              <small>对着配方卡拍一张</small>
            </button>
            <button
              className="shot album"
              onClick={() => gallery.current && gallery.current.click()}
              disabled={pasting}
            >
              <Icon name="image" size={24} />
              <span>从相册选</span>
              <small>可多选，最多 {MAX_PAGES} 张</small>
            </button>
          </div>

          {formulaMode ? (
            <div className="paste formula-panel">
              {formulaShots.length ? (
                <div className="formula-shots">
                  {formulaShots.map((shot) => (
                    <div className="formula-shot" key={shot.url}>
                      <img src={shot.url} alt="配料表照片" />
                      <button
                        type="button"
                        aria-label="移除这张照片"
                        onClick={() => removeFormulaShot(shot.url)}
                      >
                        <Icon name="close" size={12} width={2.6} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="hint">先拍瓶身背面的配料表；有营养成分表的话再拍一张，最多 2 张。</p>
              )}
              {formulaError ? <p className="link-error">{formulaError}</p> : null}
              <div className="formula-add">
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => formulaCamera.current && formulaCamera.current.click()}
                  disabled={formulaShots.length >= FORMULA_MAX}
                >
                  拍照一张
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => formulaGallery.current && formulaGallery.current.click()}
                  disabled={formulaShots.length >= FORMULA_MAX}
                >
                  从相册选
                </button>
              </div>
              <div className="paste-actions">
                <button type="button" className="btn ghost" onClick={closeFormula}>
                  取消
                </button>
                <button type="button" className="btn primary" onClick={startFormula} disabled={!formulaShots.length}>
                  开始反推
                </button>
              </div>
              <p className="hint">
                第一张配料表、第二张营养成分表；只有配料表也能试，但会标置信度较低。反推结果是近似配方，非原厂配方。
              </p>
              {liteQuota ? (
                <p className="formula-quota">
                  复核模型 Lite 免费额度：剩 {wan(liteQuota.remaining)} / 已用 {wan(liteQuota.used)} / 共{' '}
                  {wan(liteQuota.total)} token
                </p>
              ) : null}
            </div>
          ) : linkMode ? (
            <div className="paste link-paste">
              <textarea
                value={linkText}
                onChange={(event) => {
                  setLinkText(event.target.value);
                  if (linkError) setLinkError('');
                }}
                placeholder={'把抖音分享链接或整段分享文案粘在这里，例如：\n\n7.43 复制打开抖音，看看【xxx】… https://v.douyin.com/xxxx/'}
                rows={5}
                spellCheck={false}
              />
              {linkError ? <p className="link-error">{linkError}</p> : null}
              <div className="paste-actions">
                <button
                  className="btn ghost"
                  onClick={() => {
                    setLinkMode(false);
                    setLinkError('');
                  }}
                >
                  取消
                </button>
                <button className="btn primary" onClick={startLink} disabled={!linkText.trim()}>
                  解析成菜谱
                </button>
              </div>
              <p className="hint">目前支持抖音图文帖（多图帖子）；视频帖可以先截图或拍照识别。</p>
            </div>
          ) : (
            <>
              <button
                className="shot link-shot-card"
                onClick={() => {
                  setLinkMode(true);
                  setPasting(false);
                  setFormulaMode(false);
                  setLinkError('');
                }}
                disabled={pasting}
              >
                <Icon name="share" size={22} />
                <span className="link-shot-body">
                  <b>抖音图文链接</b>
                  <small>复制分享文案粘进来，AI 读图整理成菜谱</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>

              <button
                className="shot link-shot-card"
                onClick={openFormula}
                disabled={pasting}
              >
                <Icon name="file" size={22} />
                <span className="link-shot-body">
                  <b>拍配料表反推料汁</b>
                  <small>拍瓶身配料表和营养表，Pro 读标签 + Lite 复核配方</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>

              <div className="or">
                <span>或者</span>
              </div>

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
                    <button className="btn ghost" onClick={() => setPasting(false)}>
                      取消
                    </button>
                    <button className="btn primary" onClick={usePastedText} disabled={!text.trim()}>
                      整理成菜谱
                    </button>
                  </div>
                  <p className="hint">不用排版，认出「食材」「做法」这样的词就够了。</p>
                </div>
              ) : (
                <div className="paste-entry">
                  <button
                    className="link-row"
                    onClick={() => {
                      setPasting(true);
                      setLinkMode(false);
                      setFormulaMode(false);
                    }}
                  >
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
            </>
          )}

          <p className="scan-foot">
            <Icon name="check" size={14} />
            {error ? '' : '照片和链接内容只用于 AI 识别，用完即弃、不存档。'}
            {' '}手写字迹容易认错，存之前可以逐条改。
          </p>
        </>
      )}

      {/* 文件选择放在最外层：识别中、失败页都要能重新选一张。 */}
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
      <input
        ref={formulaCamera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files && event.target.files[0];
          event.target.value = '';
          if (file) addFormulaFiles([file]);
        }}
      />
      <input
        ref={formulaGallery}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = event.target.files ? Array.from(event.target.files) : [];
          event.target.value = '';
          if (files.length) addFormulaFiles(files);
        }}
      />
    </div>
  );
}
