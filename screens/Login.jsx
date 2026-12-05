import { useEffect, useState } from 'react';
import { adoptSession, signIn, signUp } from '../lib/auth.js';
import { apiRecover, apiRegMode } from '../lib/cloud.js';
import { haptic } from '../lib/haptic.js';

// 登录 / 注册：一屏搞定，默认停在登录。
// 注册成功不直接进去，先把 6 位恢复码亮出来让人抄——没有邮箱验证，
// 这是唯一能找回密码的凭据（丢了找管理员重置）。
export default function Login({ onDone, notice }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [nick, setNick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);
  const [regMode, setRegMode] = useState('open');
  const [code, setCode] = useState('');
  const [rcode, setRcode] = useState('');

  useEffect(() => {
    let alive = true;
    apiRegMode()
      .then((data) => {
        if (alive && data && data.mode) setRegMode(data.mode);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const submit = async (event) => {
    if (event) event.preventDefault();
    if (busy) return;
    setError('');
    if (!username.trim()) {
      setError('先填个用户名');
      return;
    }
    if (mode === 'recover' && rcode.trim().length !== 6) {
      setError('恢复码是 6 位数字');
      return;
    }
    if (password.length < 6) {
      setError('密码至少 6 位');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'recover') {
        // 恢复码用一次就换新的，成功后直接用新的登录态进去。
        const data = await apiRecover({ username: username.trim(), code: rcode.trim(), password });
        adoptSession(data);
        haptic('success');
        if (onDone) onDone();
        return;
      }
      if (mode === 'login') {
        await signIn({ username: username.trim(), password });
        haptic('light');
        if (onDone) onDone();
      } else {
        const data = await signUp({ username: username.trim(), password, nick: nick.trim(), code: code.trim() });
        haptic('success');
        setCreated(data);
      }
    } catch (err) {
      setError((err && err.message) || '没成功，再试一次');
      haptic('warning');
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <div className="auth">
        {notice ? <p className="auth-notice">{notice}</p> : null}

      <div className="auth-brand">
          <span className="auth-mark">灼</span>
          <h1>账号建好了</h1>
          <p>把下面这串记在备忘录里，忘了密码就靠它</p>
        </div>
        <div className="auth-recover">
          <span>恢复码</span>
          <b>{created.recover || '——'}</b>
        </div>
        {created.user && created.user.approved === false ? (
          <p className="auth-notice">账号要等管理员点了通过，才能进灼记。</p>
        ) : null}
        <button
          type="button"
          className="btn primary auth-submit"
          onClick={() => {
            adoptSession(created);
            if (onDone) onDone();
          }}
        >
          进灼记
        </button>
      </div>
    );
  }

  return (
    <div className="auth">
      {notice ? <p className="auth-notice">{notice}</p> : null}

      <div className="auth-brand">
        <span className="auth-mark">灼</span>
        <h1>灼记</h1>
        <p>一家人加的菜，谁打开都看得见</p>
      </div>

      <div className="set-seg auth-seg" role="tablist">
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(''); }}>
          登录
        </button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setError(''); }}>
          注册
        </button>
      </div>

      <form className="auth-form" onSubmit={submit}>
        <label className="field">
          <span>用户名</span>
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder={mode === 'register' ? '2–24 个字，中文也行' : '你的用户名'}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="username"
            enterKeyHint="next"
          />
        </label>
        {mode === 'recover' ? (
          <label className="field">
            <span>恢复码</span>
            <input
              value={rcode}
              onChange={(event) => setRcode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="注册时那 6 位数字"
              inputMode="numeric"
              autoComplete="one-time-code"
              enterKeyHint="next"
            />
          </label>
        ) : null}
        <label className="field">
          <span>{mode === 'recover' ? '新密码' : '密码'}</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={mode === 'login' ? '你的密码' : mode === 'recover' ? '新密码，至少 6 位' : '至少 6 位'}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            enterKeyHint={mode === 'login' ? 'go' : 'next'}
          />
        </label>
        {mode === 'register' && regMode === 'code' ? (
          <label className="field">
            <span>邀请码</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="问群主要一个"
              autoCapitalize="characters"
              autoCorrect="off"
            />
          </label>
        ) : null}

        {mode === 'register' ? (
          <label className="field">
            <span>昵称</span>
            <input
              value={nick}
              onChange={(event) => setNick(event.target.value)}
              placeholder="别人看到的名字，不填就用用户名"
              autoComplete="nickname"
              enterKeyHint="go"
            />
          </label>
        ) : null}

        {error ? <p className="auth-error">{error}</p> : null}

        <button type="submit" className="btn primary auth-submit" disabled={busy}>
          {busy ? '请稍等…' : mode === 'login' ? '登录' : mode === 'recover' ? '重设密码并进入' : '注册并进入'}
        </button>
      </form>

      {mode === 'login' ? (
        <button type="button" className="auth-link" onClick={() => { setMode('recover'); setError(''); }}>
          忘了密码？用恢复码重设
        </button>
      ) : mode === 'recover' ? (
        <button type="button" className="auth-link" onClick={() => { setMode('login'); setError(''); }}>
          想起密码了，返回登录
        </button>
      ) : null}

    </div>
  );
}
