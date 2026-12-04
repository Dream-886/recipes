import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icons.jsx';
import { preparePhoto } from '../lib/image.js';
import { apiTitles, uploadPhoto } from '../lib/cloud.js';
import { saveProfile } from '../lib/auth.js';
import { haptic } from '../lib/haptic.js';

// 个人资料：换头像、改昵称。用户名是登录名，不给改，只展示。
export default function ProfileEdit({ user, onBack, onSaved }) {
  const [nick, setNick] = useState(user ? user.nick || '' : '');
  const [avatar, setAvatar] = useState((user && user.avatar) || '');
  const [title, setTitle] = useState((user && user.title) || '');
  const [titles, setTitles] = useState([]);

  useEffect(() => {
    let alive = true;
    apiTitles()
      .then((data) => {
        if (alive && data && data.titles) setTitles(data.titles);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const file = useRef(null);

  const pick = () => {
    if (file.current) file.current.click();
  };

  const onFile = async (event) => {
    const picked = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!picked) return;
    setError('');
    setUploading(true);
    try {
      // 头像只要缩略图那一份就够（640px），省流量也省 D1 空间。
      const photo = await preparePhoto(picked);
      const url = await uploadPhoto({ blob: photo.thumb || photo.blob });
      setAvatar(url);
      haptic('light');
    } catch (err) {
      setError((err && err.message) || '头像没传上去，再试一次');
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await saveProfile({ nick: nick.trim(), avatar, title });
      haptic('success');
      if (onSaved) onSaved();
    } catch (err) {
      setError((err && err.message) || '没保存成功，再试一次');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="settings screen-enter">
      <header className="bar">
        <button className="round plain" onClick={onBack} aria-label="返回">
          <Icon name="back" size={20} />
        </button>
        <strong>个人资料</strong>
        <div className="bar-actions">
          <button className="btn primary prof-save" onClick={submit} disabled={busy || uploading}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </header>

      <section className="set-sec">
        <div className="set-panel prof-avatar-edit">
          <button type="button" className="prof-avatar-btn" onClick={pick} aria-label="更换头像">
            {avatar ? (
              <img src={avatar} alt="头像" />
            ) : (
              <span className="prof-avatar-big" style={{ background: (user && user.tone) || '#0a6bd6' }}>
                {(nick || (user && user.username) || '?').slice(0, 1)}
              </span>
            )}
            <span className="prof-avatar-hint">
              <Icon name="camera" size={13} />
              {uploading ? '正在上传…' : '换头像'}
            </span>
          </button>
          <input ref={file} type="file" accept="image/*" onChange={onFile} hidden />
        </div>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="user" size={15} />
          名称
        </h2>
        <div className="set-panel">
          <div className="set-row col">
            <label className="field prof-field">
              <span>昵称</span>
              <input
                value={nick}
                onChange={(event) => setNick(event.target.value)}
                placeholder="别人看到的名字"
                maxLength={16}
                enterKeyHint="done"
              />
            </label>
            <p className="set-note">昵称会显示在菜谱作者上，改了之后你已经加的菜谱也跟着变。</p>
          </div>
          <div className="set-row">
            <span className="set-label">用户名</span>
            <span className="set-value">@{user ? user.username : ''}</span>
          </div>
          <div className="set-row col">
            <p className="set-note">用户名是登录用的，建好之后不能改。</p>
          </div>
        </div>
      </section>

      <section className="set-sec">
        <h2>
          <Icon name="star" size={15} />
          称号
        </h2>
        <div className="set-panel">
          <div className="set-row col">
            <div className="admin-title-list">
              <button type="button" className={`chip${title ? '' : ' on'}`} onClick={() => setTitle('')}>
                不戴
              </button>
              {titles.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`chip${title === item.name ? ' on' : ''}`}
                  onClick={() => setTitle(item.name)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <p className="set-note">称号会显示在名字后面。带「仅管理员」的只有管理员能戴。</p>
          </div>
        </div>
      </section>

      {error ? <p className="auth-error prof-error">{error}</p> : null}
    </div>
  );
}
