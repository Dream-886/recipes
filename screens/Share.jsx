import { useMemo, useState } from 'react';
import { SHARE_TEMPLATES } from '../lib/shareTemplates.js';
import { SHARE_STYLES } from '../lib/shareStyles.js';
import { useShareStyle } from '../lib/skin.js';
import { copyText } from '../lib/format.js';
import { downloadImage, renderInviteImage } from '../lib/share.js';

const STYLE_CLASS = {
  a: 'd1', b: 'd2', c: 'd3', d: 'd4', e: 'd5', f: 'd6', g: 'd7', h: 'd8', i: 'd9',
  j: 'dj', k: 'dk', l: 'dl', m: 'dm', n: 'dn', o: 'do', p: 'dp', q: 'dq', r: 'dr', s: 'ds',
};
const APP_URL = 'https://app.aiyz.cloud/';

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function placeholderCover(index) {
  const palettes = [
    ['#f1e6d3', '#c08a5a', '灼'],
    ['#e9e2d6', '#9d7f63', '记'],
    ['#f4ead9', '#b36a44', '味'],
  ];
  const [bg, fg, ch] = palettes[index % palettes.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${bg}"/><circle cx="300" cy="300" r="150" fill="none" stroke="${fg}" stroke-opacity=".3" stroke-width="2"/><text x="300" y="356" font-family="Songti SC,Noto Serif SC,serif" font-size="150" font-weight="700" text-anchor="middle" fill="${fg}" fill-opacity=".62">${ch}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export default function Share({ user, stats, recipes, onBack, notify }) {
  const style = useShareStyle();
  const [saving, setSaving] = useState(false);
  const palette = (SHARE_STYLES.find((item) => item.id === style) || SHARE_STYLES[0]).swatch;

  const html = useMemo(() => {
    const template = SHARE_TEMPLATES[style] || SHARE_TEMPLATES.j;
    const name = (user && (user.nick || user.username)) || '灼记用户';
    const initial = Array.from(name)[0] || '灼';
    const mineList = (recipes || []).filter((item) => item && item.authorId === (user && user.id));
    const mine = stats && typeof stats.mine === 'number' ? stats.mine : mineList.length;
    const points = (user && user.points) || 0;
    const level = (user && user.levelName) || '家常';
    const covers = mineList
      .map((item) => {
        const first = (item.imageIds || []).find((x) => typeof x === 'string' && /^https?:\/\//.test(x));
        return first || item.aiCover || '';
      })
      .filter(Boolean)
      .slice(0, 3);
    while (covers.length < 3) covers.push(placeholderCover(covers.length));
    const avatar = user && user.avatar
      ? `<span class="avatar"><img src="${esc(user.avatar)}" alt=""></span>`
      : `<span class="avatar">${esc(initial)}</span>`;
    const map = {
      name: esc(name),
      NAMEUP: esc(name.toUpperCase()),
      mine: String(mine),
      points: String(points),
      level: esc(level),
      avatar,
      c0: covers[0],
      c1: covers[1],
      c2: covers[2],
    };
    return template.replace(/\{\{(\w+)\}\}/g, (match, key) => (key in map ? map[key] : ''));
  }, [style, user, stats, recipes]);

  const send = async () => {
    const name = (user && (user.nick || user.username)) || '灼记';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: '灼记',
          text: `百味配方，一同共享｜${name} 邀请你一起记菜谱`,
          url: APP_URL,
        });
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const ok = await copyText(APP_URL);
    if (notify) notify(ok ? '链接已复制，发给朋友就行' : '复制失败，可以手动发这个地址');
  };

  const copy = async () => {
    const ok = await copyText(APP_URL);
    if (notify) notify(ok ? '链接已复制，发给朋友就行' : '复制失败，可以手动发这个地址');
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const blob = await renderInviteImage({
        user,
        stats: { mine: stats && typeof stats.mine === 'number' ? stats.mine : 0 },
        palette,
      });
      const ok = downloadImage(blob, '灼记邀请.png');
      if (notify) notify(ok ? '邀请图已保存' : '保存不了，可以截屏保存');
    } catch {
      if (notify) notify('保存不了，可以截屏保存');
    } finally {
      setSaving(false);
    }
  };

  const onClick = (event) => {
    const target = event.target && event.target.closest ? event.target.closest('[data-act]') : null;
    if (!target) return;
    const act = target.getAttribute('data-act');
    if (act === 'back') onBack();
    else if (act === 'share') send();
    else if (act === 'copy') copy();
    else if (act === 'save') save();
  };

  return (
    <div className={`share-page ${STYLE_CLASS[style] || 'dj'}`} onClick={onClick}>
      <div className="screen" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
