import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { clearImageCache } from '../components/Photo.jsx';
import { applyBackup, backupFileName, buildBackup, parseBackup, shareBackup } from '../lib/backup.js';
import { copyText } from '../lib/format.js';
import { UI_STYLES, setUiStyle, useUiStyle } from '../lib/ui.js';
import { TEXT_SIZES, setTextSize, useTextSize } from '../lib/textSize.js';
import { THEMES, setTheme, useTheme } from '../lib/theme.js';

function sizeLabel(bytes) {
  if (!bytes) return '0 KB';
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function dateLabel(seconds) {
  const date = new Date(seconds);
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

// 三套界面的 id 由 lib/ui.js 定死，这里只把显示的名字换成 iOS 叫法。
const LOOK_LABELS = {
  wechat: { label: '跟随系统', hint: '毛玻璃导航、分组卡片，明暗随系统切换' },
  'wechat-dark': { label: '深色', hint: '纯黑背景，夜间看菜谱不刺眼' },
  'wechat-grid': { label: '图文', hint: '双列大图封面，像相册' },
};

function readFileText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('读取失败'));
    reader.readAsText(file);
  });
}

export default function Settings({ recipes, onBack, onImported }) {
  const uiStyle = useUiStyle();
  const theme = useTheme();
  const textSize = useTextSize();
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(null);
  const [manual, setManual] = useState(false);
  const [pending, setPending] = useState(null);
  const [mode, setMode] = useState('merge');
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [usage, setUsage] = useState(0);
  const fileInput = useRef(null);

  const photos = useMemo(() => {
    const ids = new Set();
    for (const recipe of recipes) for (const id of recipe.imageIds || []) ids.add(id);
    return ids.size;
  }, [recipes]);

  useEffect(() => {
    let alive = true;
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage
        .estimate()
        .then((info) => {
          if (alive) setUsage(info && info.usage ? info.usage : 0);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [recipes]);

  useEffect(() => {
    if (!status) return undefined;
    const timer = setTimeout(() => setStatus(''), 7000);
    return () => clearTimeout(timer);
  }, [status]);

  const runExport = async (includeImages) => {
    if (busy) return;
    setStatus('');
    setReady(null);
    setManual(false);
    setBusy({ label: includeImages ? '正在打包照片' : '正在整理菜谱', done: 0, total: 1 });
    try {
      const payload = await buildBackup({
        includeImages,
        onProgress: (progress) => setBusy({ label: '正在打包照片', done: progress.done, total: progress.total }),
      });
      if (!payload.recipes.length) {
        setStatus('这台手机上还没有菜谱，没有可以导出的内容。');
        return;
      }
      const text = JSON.stringify(payload);
      const name = backupFileName(includeImages);
      const result = await shareBackup({ text, name });
      setReady({ text, name, size: result.size });
      if (result.method === 'share') setStatus('备份好了，在分享面板里存进「文件」或者直接发到新手机。');
      else if (result.method === 'download') setStatus('备份已下载，可以去「文件」App 的下载里找。');
      else if (result.method === 'cancelled') setStatus('已取消导出，需要时可以点「再次分享」。');
      else {
        setManual(true);
        setStatus('这台设备不能直接存文件，点下面的「复制内容」，到新手机上粘贴导入。');
      }
    } catch (error) {
      setStatus(error && error.message ? error.message : '导出失败，请再试一次');
    } finally {
      setBusy(null);
    }
  };

  const shareAgain = async () => {
    if (!ready || busy) return;
    setBusy({ label: '正在准备文件', done: 0, total: 1 });
    try {
      const result = await shareBackup({ text: ready.text, name: ready.name });
      if (result.method === 'share') setStatus('已打开分享面板。');
      else if (result.method === 'download') setStatus('备份已下载，可以去「文件」App 的下载里找。');
      else if (result.method === 'cancelled') setStatus('已取消。');
      else {
        setManual(true);
        setStatus('这台设备不能直接存文件，点下面的「复制内容」。');
      }
    } catch (error) {
      setStatus('这次没打开分享面板，可以试试复制内容。');
    } finally {
      setBusy(null);
    }
  };

  const copyBackup = async () => {
    if (!ready) return;
    const ok = await copyText(ready.text);
    if (ok) setStatus('备份内容已复制，到新手机上用「粘贴备份内容」导入。');
    else {
      setManual(true);
      setStatus('复制被系统挡住了，可以长按下面的内容手动全选复制。');
    }
  };

  const acceptBackup = (raw) => {
    try {
      const data = parseBackup(raw);
      setPending(data);
      setMode('merge');
      setPasting(false);
      setPasteText('');
      setStatus('');
      setManual(false);
    } catch (error) {
      setStatus(error && error.message ? error.message : '这份备份读不出来');
    }
  };

  const onPickFile = async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy({ label: '正在读取备份', done: 0, total: 1 });
    try {
      const raw = await readFileText(file);
      acceptBackup(raw);
    } catch (error) {
      setStatus('这个文件读不出来，换一个试试');
    } finally {
      setBusy(null);
    }
  };

  const submitPaste = () => {
    if (!pasteText.trim()) return;
    acceptBackup(pasteText);
  };

  const runSync = async () => {
    if (busy) return;
    setBusy({ label: '正在同步到云端', done: 0, total: 1 });
    try {
      await onImported();
      setStatus('已把本机的菜谱连同照片同步到云端。');
    } catch (error) {
      setStatus(error && error.message ? error.message : '同步失败，请再试一次');
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (!pending || busy) return;
    const total = pending.recipes.length + pending.images.length;
    setBusy({ label: '正在写入菜谱', done: 0, total });
    try {
      const result = await applyBackup(pending, {
        mode,
        onProgress: (progress) => setBusy({ label: '正在写入菜谱', done: progress.done, total: progress.total }),
      });
      clearImageCache();
      await onImported();
      setPending(null);
      setStatus(
        `已导入 ${result.recipes} 道菜谱${result.images ? `、${result.images} 张照片` : ''}${
          result.updated ? `（更新了 ${result.updated} 道）` : ''
        }。`,
      );
    } catch (error) {
      setStatus(error && error.message ? error.message : '导入失败，请再试一次');
    } finally {
      setBusy(null);
    }
  };


  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>设置</strong>
        <span className="bar-spacer" />
      </header>

      <section className="set-sec">
        <h2>
          <Icon name="palette" size={15} />
          界面风格
        </h2>
        <div className="set-panel">
          {UI_STYLES.map((style) => {
            const look = LOOK_LABELS[style.id] || style;
            return (
              <button
                key={style.id}
                type="button"
                className="wx-style-row"
                onClick={() => setUiStyle(style.id)}
                aria-pressed={uiStyle === style.id}
              >
                <span className={`wx-style-dot wx-dot-${style.id}`} aria-hidden="true" />
                <span className="wx-style-copy">
                  <b>{look.label}</b>
                  <small>{look.hint}</small>
                </span>
                <span className="wx-style-check" aria-hidden="true">{uiStyle === style.id ? '✓' : ''}</span>
              </button>
            );
          })}
        </div>
        <p className="set-note">界面是 iOS 原生风格，随时切换；菜谱和照片不受影响。</p>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="palette" size={15} />
          颜色风格
        </h2>
        <div className="set-panel">
          {THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="wx-style-row"
              onClick={() => setTheme(item.id)}
              aria-pressed={theme === item.id}
            >
              <span className="wx-theme-swatch" aria-hidden="true">
                <i style={{ background: item.swatch[0] }} />
                <i style={{ background: item.swatch[1] }} />
              </span>
              <span className="wx-style-copy">
                <b>{item.label}</b>
                <small>{item.hint}</small>
              </span>
              <span className="wx-style-check" aria-hidden="true">{theme === item.id ? '✓' : ''}</span>
            </button>
          ))}
        </div>
        <p className="set-note">只换颜色，不改排版；第一个「黑白」就是原来那套，随时切回来。</p>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="text" size={15} />
          字号
        </h2>
        <div className="set-panel">
          {TEXT_SIZES.map((size) => (
            <button
              key={size.id}
              type="button"
              className="wx-style-row"
              onClick={() => setTextSize(size.id)}
              aria-pressed={textSize === size.id}
            >
              <span className="wx-style-copy">
                <b>{size.label}</b>
                <small>{size.hint}</small>
              </span>
              <span className="wx-style-check" aria-hidden="true">{textSize === size.id ? '✓' : ''}</span>
            </button>
          ))}
        </div>
        <p className="set-note">只改排版，不改内容；做饭时切到「特大」，离得远也看得清。</p>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="upload" size={15} />
          云端同步
        </h2>
        <div className="set-panel">
          <div className="set-row col">
            <div className="set-actions">
              <button className="btn ghost" onClick={runSync} disabled={!!busy || !recipes.length}>
                把本机菜谱重新上传
              </button>
            </div>
            <p className="set-note">
              云端那份要是缺了照片，点这个会把本机这版连照片一起传上去，覆盖云端同一条。
            </p>
          </div>
        </div>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="box" size={15} />
          导出备份
        </h2>
        <div className="set-panel">
          <div className="set-stats">
            <div>
              <b>{recipes.length}</b>
              <span>道菜谱</span>
            </div>
            <div>
              <b>{photos}</b>
              <span>张照片</span>
            </div>
            {usage ? (
              <div>
                <b>{sizeLabel(usage)}</b>
                <span>本机占用</span>
              </div>
            ) : null}
          </div>

          <div className="set-row col">
            <div className="set-actions">
              <button className="btn primary" onClick={() => runExport(true)} disabled={!!busy || !recipes.length}>
                导出备份
              </button>
              <button className="btn ghost" onClick={() => runExport(false)} disabled={!!busy || !recipes.length}>
                只导出文字
              </button>
            </div>
            <p className="set-note">「导出备份」把菜谱和照片打包成一个 .json 文件，可以存进「文件」或直接发到新手机。</p>
          </div>

          {ready ? (
            <div className="set-row col">
              <p className="set-note">
                备份已生成 · {sizeLabel(ready.size)}
              </p>
              <div className="set-actions">
                <button className="btn ghost" onClick={shareAgain} disabled={!!busy}>
                  <Icon name="upload" size={17} />
                  再次分享
                </button>
                <button className="btn ghost" onClick={copyBackup} disabled={!!busy}>
                  <Icon name="copy" size={16} />
                  复制内容
                </button>
              </div>
            </div>
          ) : null}

          {manual && ready ? (
            <div className="set-row col">
              <p className="set-note">长按下面的内容全选复制，到新手机上用「粘贴备份内容」导入。</p>
              <textarea
                className="set-textarea"
                readOnly
                value={ready.text}
                onFocus={(event) => event.target.select()}
                spellCheck={false}
              />
            </div>
          ) : null}
        </div>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="upload" size={15} />
          导入备份
        </h2>
        <div className="set-panel">
          <div className="set-row col">
            <div className="set-actions">
              <button className="btn ghost" onClick={() => fileInput.current && fileInput.current.click()} disabled={!!busy}>
                <Icon name="file" size={17} />
                从文件导入
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  setPasting((value) => !value);
                  setStatus('');
                }}
                disabled={!!busy}
              >
                {pasting ? '收起' : '粘贴备份内容'}
              </button>
            </div>
            <p className="set-note">在新手机上打开这个 App，选之前导出的 .json 文件；找不到文件时，也可以把备份内容粘贴进来。</p>
          </div>

          {pasting ? (
            <div className="set-row col">
              <textarea
                className="set-textarea tall"
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
                placeholder="把备份内容粘贴到这里…"
                spellCheck={false}
              />
              <div className="set-actions">
                <button className="btn primary" onClick={submitPaste} disabled={!pasteText.trim() || !!busy}>
                  读取备份
                </button>
                <button
                  className="btn ghost"
                  onClick={() => {
                    setPasting(false);
                    setPasteText('');
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}

          {pending ? (
            <div className="set-import">
              <p className="set-import-title">
                找到 <b>{pending.recipes.length}</b> 道菜谱
                {pending.images.length ? (
                  <>
                    、<b>{pending.images.length}</b> 张照片
                  </>
                ) : (
                  '（不含照片）'
                )}
              </p>
              {pending.exportedAt ? <p className="set-note">导出于 {dateLabel(pending.exportedAt)}</p> : null}
              <div className="set-seg wide" role="group" aria-label="导入方式">
                <button className={mode === 'merge' ? 'on' : ''} onClick={() => setMode('merge')} aria-pressed={mode === 'merge'}>
                  合并
                </button>
                <button className={mode === 'replace' ? 'on' : ''} onClick={() => setMode('replace')} aria-pressed={mode === 'replace'}>
                  覆盖
                </button>
              </div>
              <p className="set-note">
                {mode === 'merge'
                  ? '现有菜谱都留着；备份里同一条会更新成备份的版本。'
                  : '先清空这台手机上的菜谱和照片，再写入备份。'}
              </p>
              <div className="set-actions">
                <button className="btn primary" onClick={runImport} disabled={!!busy}>
                  开始导入
                </button>
                <button className="btn ghost" onClick={() => setPending(null)} disabled={!!busy}>
                  取消
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="info" size={15} />
          关于
        </h2>
        <div className="set-panel">
          <div className="set-row">
            <span className="set-label">版本</span>
            <span className="set-value">1.2</span>
          </div>
          <div className="set-row">
            <span className="set-label">数据</span>
            <span className="set-value">只存在这台手机</span>
          </div>
          <p className="set-note">菜谱和照片不会上传到任何地方。换手机前先导出一份备份，过去的菜谱就能一起带过去。</p>
        </div>
      </section>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json,text/plain"
        style={{ display: 'none' }}
        onChange={onPickFile}
      />

      {busy || status ? (
        <div className={`set-status${busy ? ' busy' : ''}`} role="status">
          {busy ? <span className="set-spinner" aria-hidden="true" /> : null}
          <span className="set-status-text">
            {busy
              ? `${busy.label}${busy.total > 1 ? ` ${Math.min(busy.done + 1, busy.total)}/${busy.total}` : '…'}`
              : status}
          </span>
          {!busy && status ? (
            <button className="set-status-close" onClick={() => setStatus('')} aria-label="关闭提示">
              <Icon name="close" size={13} width={2.2} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
