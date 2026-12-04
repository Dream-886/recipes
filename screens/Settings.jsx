import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { clearImageCache } from '../components/Photo.jsx';
import { UI_STYLES, setUiStyle, useUiStyle } from '../lib/ui.js';
import { TEXT_SIZES, setTextSize, useTextSize } from '../lib/textSize.js';
import { THEMES, setTheme, useTheme } from '../lib/theme.js';
import { checkVersion, currentVersion, refreshApp } from '../lib/version.js';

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

export default function Settings({ recipes, onBack }) {
  const uiStyle = useUiStyle();
  const theme = useTheme();
  const textSize = useTextSize();
  const [busy, setBusy] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [buildVersion] = useState(() => currentVersion());
  const [status, setStatus] = useState('');
  const [manual, setManual] = useState(false);
  const [mode, setMode] = useState('merge');
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [usage, setUsage] = useState(0);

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

  // 刷新：先看一眼有没有新版本，有就直接换掉；已经是最新也一样重载，
  // 顺手把缓存清干净——用户要的是「刷新能拿到最新的东西」，不是一份报告。
  const runRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setStatus('');
    try {
      const result = await checkVersion();
      if (result.fresh) setStatus('已经是最新版本，正在重新载入…');
      else if (result.unknown) setStatus('连不上服务器，正在重新载入…');
      else setStatus('发现新版本，正在更新…');
      await new Promise((resolve) => setTimeout(resolve, 500));
      await refreshApp();
    } catch (error) {
      setRefreshing(false);
      setStatus(error && error.message ? error.message : '刷新失败，请再试一次');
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
          <Icon name="reset" size={15} />
          刷新数据
        </h2>
        <div className="set-panel">
          <div className="set-row col">
            <div className="set-actions">
              <button className="btn ghost" onClick={runRefresh} disabled={refreshing}>
                {refreshing ? '正在刷新…' : '检查并获取最新版本'}
              </button>
            </div>
            <p className="set-note">
              清掉旧缓存、重新载入页面，装到主屏幕之后也能拿到新版本。菜谱数据不受影响。
            </p>
          </div>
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
            <span className="set-value">1.5</span>
          </div>
          {buildVersion ? (
            <div className="set-row">
              <span className="set-label">构建</span>
              <span className="set-value">{buildVersion}</span>
            </div>
          ) : null}
        </div>
      </section>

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
