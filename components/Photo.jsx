import { useEffect, useMemo, useState } from 'react';
import { getImage } from '../lib/db.js';
import { initialOf, toneFor } from '../lib/format.js';

// 同一张图在整个 App 里只解码一次；删掉菜谱时把 URL 一起释放。
const urls = new Map();
const pending = new Map();

// 云端的照片直接就是一个地址，大图和缩略图共用 key，靠 ?k=thumb 区分。
// AI 封面只存一份压缩后的图，列表和详情共用同一个地址，浏览器只下载一次。
const isRemote = (id) => typeof id === 'string' && /^https?:\/\//.test(id);
const isAiCover = (id) => typeof id === 'string' && /\/api\/photos\/ai[0-9a-zA-Z]+/.test(id);
const remoteUrl = (id, kind) => {
  if (isAiCover(id)) return id;
  return kind === 'thumb' ? `${id}${id.includes('?') ? '&' : '?'}k=thumb` : id;
};

function loadUrl(id, kind) {
  if (isRemote(id)) return Promise.resolve(remoteUrl(id, kind));
  const key = `${id}:${kind}`;
  if (urls.has(key)) return Promise.resolve(urls.get(key));
  if (pending.has(key)) return pending.get(key);
  const job = getImage(id)
    .then((record) => {
      const blob = record ? (kind === 'thumb' ? record.thumb || record.blob : record.blob) : null;
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      urls.set(key, url);
      return url;
    })
    .catch(() => null)
    .finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

export function forgetImage(id) {
  for (const kind of ['thumb', 'full']) {
    const key = `${id}:${kind}`;
    const url = urls.get(key);
    if (url) URL.revokeObjectURL(url);
    urls.delete(key);
  }
}

export function clearImageCache() {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
}

export default function Photo({ id, kind = 'full', title, className = '', alt }) {
  const key = id ? `${id}:${kind}` : '';
  const cached = key ? urls.get(key) : null;
  const [url, setUrl] = useState(cached || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!id) {
      setUrl(null);
      return undefined;
    }
    const known = urls.get(`${id}:${kind}`);
    if (known) {
      setUrl(known);
      setFailed(false);
      return undefined;
    }
    let alive = true;
    loadUrl(id, kind).then((value) => {
      if (!alive) return;
      if (value) setUrl(value);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [id, kind]);

  const tone = useMemo(() => toneFor(title || id || ''), [title, id]);

  if (!id || (!url && !failed)) {
    return (
      <span className={`photo-fill ${className}`} style={{ '--tone-a': tone[0], '--tone-b': tone[1] }} aria-hidden="true">
        <b>{initialOf(title)}</b>
      </span>
    );
  }
  if (failed || !url) {
    return (
      <span className={`photo-fill ${className}`} style={{ '--tone-a': tone[0], '--tone-b': tone[1] }} aria-hidden="true">
        <b>{initialOf(title)}</b>
      </span>
    );
  }
  return <img className={className} src={url} alt={alt || title || '菜谱照片'} draggable={false} />;
}
