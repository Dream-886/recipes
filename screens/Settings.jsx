import { useEffect, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { pushLocalToCloud } from '../lib/cloud.js';
import { THEMES, setTheme, useTheme } from '../lib/theme.js';
import { useSkin } from '../lib/skin.js';
import { checkVersion, currentVersion, refreshApp } from '../lib/version.js';
import { APP_VERSION, CHANGELOG } from '../lib/changelog.js';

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
  const theme = useTheme();
  const skin = useSkin();
  const [busy, setBusy] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [buildVersion] = useState(() => currentVersion());
  const [status, setStatus] = useState('');
  const [showChangelog, setShowChangelog] = useState(false);

  useEffect(() => {
    if (!status) return undefined;
    const timer = setTimeout(() => setStatus(''), 7000);
    return () => clearTimeout(timer);
  }, [status]);

  // 把本机这份重新推上去：云端缺照片时用它补。
  const runSync = async () => {
    if (busy) return;
    setStatus('');
    setBusy({ label: '正在上传菜谱', done: 0, total: recipes.length || 1 });
    try {
      await pushLocalToCloud(recipes, (done, total) => setBusy({ label: '正在上传菜谱', done, total }));
      setStatus(`已把 ${recipes.length} 道菜谱重新传上云端`);
    } catch (error) {
      setStatus(error && error.message ? error.message : '上传失败，请再试一次');
    } finally {
      setBusy(null);
    }
  };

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


  if (showChangelog) {
    return (
      <div className="settings screen-enter">
        <header className="bar">
          <button className="round plain" onClick={() => setShowChangelog(false)} aria-label="返回">
            <Icon name="back" size={20} />
          </button>
          <strong>更新日志</strong>
          <span className="bar-spacer" />
        </header>
        <div className="changelog-list">
          {CHANGELOG.map((entry, index) => (
            <article className="changelog-item" key={entry.version}>
              <div className="changelog-head">
                <b>
                  {entry.version}
                  {index === 0 ? <span className="changelog-current">当前版本</span> : null}
                </b>
                <span>{entry.time}</span>
              </div>
              <ul>
                {entry.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>设置</strong>
        <span className="bar-spacer" />
      </header>

      {skin === 'paper' ? (
      <section className="set-sec">
        <h2>
          <Icon name="palette" size={15} />
          颜色风格
        </h2>
        <div className="set-panel">
          <div className="wx-theme-strip">
            {THEMES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`wx-theme-chip${theme === item.id ? ' on' : ''}`}
                onClick={() => setTheme(item.id)}
                aria-pressed={theme === item.id}
                aria-label={item.label}
              >
                <span
                  className="wx-theme-ball"
                  aria-hidden="true"
                  style={{ background: `linear-gradient(135deg, ${item.swatch[0]} 0 50%, ${item.swatch[1]} 50% 100%)` }}
                />
              </button>
            ))}
          </div>
        </div>
      </section>
      ) : null}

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
            <span className="set-value">{APP_VERSION}</span>
          </div>
          {buildVersion ? (
            <div className="set-row">
              <span className="set-label">构建</span>
              <span className="set-value">{buildVersion}</span>
            </div>
          ) : null}
          <button type="button" className="set-row set-row-btn" onClick={() => setShowChangelog(true)}>
            <span className="set-label">更新日志</span>
            <span className="set-value changelog-link">
              {CHANGELOG.length} 个版本
              <Icon name="chevron" size={15} />
            </span>
          </button>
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
