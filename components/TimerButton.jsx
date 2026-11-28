import { useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import { getTimer, pauseTimer, resetTimer, resumeTimer, stopTimer, useCountdown, useTimer } from '../lib/timer.js';

// 步骤计时三件套：
//   StepTimerChip —— 步骤右侧的「⏱ 50 分钟」按钮（详情页和编辑页都用）
//   TimerSheet    —— 底部弹出的倒计时面板
//   TimerIndicator—— 面板关了但还在跑时的顶部小指示
// 计时状态机在 lib/timer.js：按截止时间戳算剩余，切后台回来不会跳秒。

export function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/// 步骤里的计时按钮。raw 显示原样时长（「40 秒」不进位）。
export function StepTimerChip({ raw, seconds, stepIndex, onRequest }) {
  return (
    <button
      type="button"
      className="timer-chip"
      onClick={() => onRequest && onRequest({ seconds, stepIndex, label: raw })}
    >
      <Icon name="timer" size={14} width={2} />
      <span>{raw}</span>
    </button>
  );
}

/// 底部面板。open 由 App 管：关面板不停止计时。
export function TimerSheet({ open, onClose, pending, onReplace }) {
  // useTimer 只负责「计时器出现/消失」这种状态切换；
  // 剩余时间要每次渲染都现读 getTimer()，那才是最新的。
  const subscribed = useTimer();
  const [, setTick] = useState(0);
  const sureStop = useRef(false);

  // 面板开着时每 200ms 刷新一次显示（提示音由 TimerHost 负责，这里只管显示）。
  useEffect(() => {
    if (!open) return undefined;
    const handle = setInterval(() => setTick((value) => value + 1), 200);
    return () => clearInterval(handle);
  }, [open]);

  const state = open && subscribed ? getTimer() : null;

  useEffect(() => {
    if (open && !state) onClose();
  }, [open, state, onClose]);

  // 「重开」点一下就直接重来；「关闭」也一样，只有计时到点后的「停止」要防误触。
  useEffect(() => {
    if (!open) sureStop.current = false;
  }, [open]);

  if (!open || !state) return null;

  const done = !state.running && (state.remainingMs || 0) <= 0;
  const face = done ? '时间到' : formatClock(state.remainingMs);

  return (
    <>
      <div className="sheet-mask" onClick={onClose} aria-hidden="true" />
      <div className="sheet timer-sheet" role="dialog" aria-label="步骤计时">
        {pending ? (
          <div className="timer-pending">
            <p>已有一个计时在跑</p>
            <button type="button" className="btn primary" onClick={onReplace}>
              替换
            </button>
          </div>
        ) : null}

        <p className={`timer-face${done ? ' done' : ''}${state.running ? '' : ' paused'}`}>{face}</p>
        <p className="timer-label">{state.label || '计时'}</p>

        <div className="timer-actions">
          {state.running ? (
            <button type="button" className="btn ghost" onClick={pauseTimer}>
              <Icon name="pause" size={16} />
              暂停
            </button>
          ) : (
            <button type="button" className="btn ghost" onClick={resumeTimer} disabled={done}>
              <Icon name="play" size={16} />
              继续
            </button>
          )}
          <button type="button" className="btn ghost" onClick={resetTimer}>
            <Icon name="reset" size={16} />
            重开
          </button>
          {done ? (
            <button
              type="button"
              className={`btn danger${sureStop.current ? ' sure' : ''}`}
              onClick={() => {
                if (sureStop.current) {
                  stopTimer();
                  onClose();
                } else {
                  sureStop.current = true;
                  setTimeout(() => {
                    sureStop.current = false;
                  }, 3200);
                }
              }}
            >
              {sureStop.current ? '再点一次停止' : '好的'}
            </button>
          ) : (
            <button type="button" className="btn ghost" onClick={onClose}>
              关闭
            </button>
          )}
        </div>
        <p className="timer-hint">关了面板计时也继续，顶部有小指示。</p>
      </div>
    </>
  );
}

/// 面板关着、计时还在跑/暂停时，顶部的小胶囊。
export function TimerIndicator({ hidden, onOpen }) {
  const subscribed = useTimer();
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!subscribed || hidden) return undefined;
    const handle = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(handle);
  }, [subscribed, hidden]);

  const state = !hidden && subscribed ? getTimer() : null;
  if (!state) return null;
  const done = !state.running && (state.remainingMs || 0) <= 0;
  const text = done ? '时间到' : state.running ? `剩余 ${formatClock(state.remainingMs)}` : `已暂停 ${formatClock(state.remainingMs)}`;
  return (
    <button type="button" className={`timer-indicator${done ? ' done' : ''}`} onClick={onOpen}>
      <Icon name="timer" size={13} width={2.2} />
      <span>{text}</span>
    </button>
  );
}

/// 常驻的计时节拍器：到点响提示音、把状态翻到「时间到」。
/// 面板开不开都要响，所以放在 App 这一层。
export function TimerHost() {
  const state = useTimer();
  useCountdown(Boolean(state && state.running));
  return null;
}
