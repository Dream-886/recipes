import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { StepTimerChip } from '../components/TimerButton.jsx';
import { parseDurations } from '../lib/duration.js';
import { requestWakeLock, releaseWakeLock, swipeDirection, stepFontSize, useWakeLockState } from '../lib/cookmode.js';

// 烹饪模式：一屏一步、大字、屏幕常亮、左右滑翻页。
// 只读模式——退出后菜谱一个字都不变；计时器照常用（模块级看门狗，切走也在跑）。

export default function CookMode({ recipe, onClose, onStartTimer }) {
  const steps = (recipe.steps || []).filter(Boolean);
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState({ active: false, dx: 0 });
  const [settled, setSettled] = useState(false);
  const wake = useWakeLockState();
  const wakeRef = useRef(wake);
  wakeRef.current = wake;
  const startRef = useRef(null);
  const rawRef = useRef({ dx: 0, dy: 0 });

  // 退出时必须释放常亮资源，否则锁泄漏到别的页面（C14）。
  // 切后台系统会收回锁，回前台时补申请（C4）；申请失败静默，不弹错。
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (wakeRef.current.wakeLock) return;
      requestWakeLock().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      releaseWakeLock();
    };
  }, []);

  // 常亮方案在进入手势里已经申请过了；等一小会儿再判断结果，
  // 两级方案都没拿到的才明说「屏幕会自动熄灭」（C15，不弹模态）。
  useEffect(() => {
    const handle = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(handle);
  }, []);

  const go = (delta) => {
    setIndex((value) => Math.min(steps.length - 1, Math.max(0, value + delta)));
  };

  const onTouchStart = (event) => {
    startRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    rawRef.current = { dx: 0, dy: 0 };
  };

  const onTouchMove = (event) => {
    if (!startRef.current) return;
    const dx = event.touches[0].clientX - startRef.current.x;
    const dy = event.touches[0].clientY - startRef.current.y;
    rawRef.current = { dx, dy };
    // 纵向占优就不劫持（C9），让正文正常上下滚。
    const horizontal = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8;
    if (!horizontal) {
      setDrag((value) => (value.active ? { active: false, dx: 0 } : value));
      return;
    }
    // 到头了给阻尼反馈，不翻页（C5 / C11）。
    const atEdge = (index === 0 && dx > 0) || (index === steps.length - 1 && dx < 0);
    setDrag({ active: true, dx: atEdge ? dx * 0.25 : dx });
  };

  const onTouchEnd = () => {
    if (!startRef.current) return;
    const dir = swipeDirection(rawRef.current);
    if (dir === 'next' && index < steps.length - 1) setIndex(index + 1);
    else if (dir === 'prev' && index > 0) setIndex(index - 1);
    setDrag({ active: false, dx: 0 });
    startRef.current = null;
  };

  if (!steps.length) {
    return (
      <div className="cookmode">
        <header className="cook-top">
          <button className="round plain" onClick={onClose} aria-label="退出烹饪模式">
            <Icon name="close" size={18} width={2.2} />
          </button>
          <span className="cook-count">这道菜还没有步骤</span>
          <button className="text-btn strong" onClick={onClose}>退出</button>
        </header>
        <div className="cook-body">
          <p className="cook-hint-empty">回详情页补上做法，再进烹饪模式。</p>
        </div>
      </div>
    );
  }

  const step = steps[index];
  const durations = parseDurations(step);
  const first = durations.length ? durations[0] : null;
  const keepAwake = wake.wakeLock || wake.video;

  return (
    <div className="cookmode">
      <header className="cook-top">
        <button className="round plain" onClick={onClose} aria-label="退出烹饪模式">
          <Icon name="close" size={18} width={2.2} />
        </button>
        <span className="cook-count">第 {index + 1} / {steps.length} 步</span>
        <button className="text-btn strong" onClick={onClose}>完成</button>
      </header>
      <div className="cook-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
      </div>

      {!keepAwake && settled ? (
        <p className="cook-screen-note">屏幕会自动熄灭，亮屏后继续看</p>
      ) : null}

      <div
        className={`cook-body${drag.active ? ' dragging' : ''}`}
        style={{ transform: drag.active ? `translateX(${drag.dx}px)` : 'translateX(0)' }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div className="cook-step" key={index}>
          <span className="cook-no">{String(index + 1).padStart(2, '0')}</span>
          <p className="cook-text" style={{ fontSize: stepFontSize(step.length) }}>{step}</p>
          {first ? (
            <div className="cook-timer">
              <StepTimerChip raw={first.raw} seconds={first.seconds} stepIndex={index} onRequest={onStartTimer} />
            </div>
          ) : null}
        </div>
      </div>

      <footer className="cook-foot">
        <button type="button" className="cook-btn" onClick={() => go(-1)} disabled={index === 0}>
          <Icon name="back" size={17} width={2} />
          上一步
        </button>
        {index < steps.length - 1 ? (
          <button type="button" className="cook-btn primary" onClick={() => go(1)}>
            下一步
            <Icon name="chevron" size={17} width={2} />
          </button>
        ) : (
          <button type="button" className="cook-btn primary" onClick={onClose}>
            <Icon name="check" size={17} width={2.2} />
            完成
          </button>
        )}
      </footer>
    </div>
  );
}
