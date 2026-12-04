import { useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import Portal from './Portal.jsx';
import { copyText } from '../lib/format.js';
import { downloadImage, canShareFile, shareImage } from '../lib/share.js';
import { buildShoppingText, isShareEmpty, renderShoppingImage, shoppingShareStats } from '../lib/shoppingShare.js';

// 清单分享面板：上半长图预览，下半「只发还没买的」开关 + 三个出口。
// 和菜谱分享同一个路数：图在面板打开/开关切换时生成好，
// 点「分享图片」到 shareImage 之间不插 await，保住手势上下文。
export default function ShoppingShareSheet({ items, recipes, onClose, notify }) {
  const [onlyUnbought, setOnlyUnbought] = useState(false);
  const [image, setImage] = useState(null); // { blob, url }
  const [busy, setBusy] = useState(true);
  const [manual, setManual] = useState(null);
  const urlRef = useRef(null);

  const stats = shoppingShareStats(items, onlyUnbought);
  const empty = isShareEmpty(items, onlyUnbought);

  useEffect(() => {
    let alive = true;
    (async () => {
      setBusy(true);
      try {
        const { blob } = await renderShoppingImage(items, { recipes, onlyUnbought });
        if (!alive) return;
        const url = URL.createObjectURL(blob);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setImage({ blob, url });
      } catch {
        if (alive) setImage(null);
      }
      if (alive) setBusy(false);
    })();
    return () => {
      alive = false;
    };
  }, [items, recipes, onlyUnbought]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    },
    [],
  );

  const onShare = async () => {
    if (!image || empty) return;
    // 手势要求：这里到 shareImage 之间不能有别的 await。
    const result = await shareImage(image.blob, '购物清单', '购物清单.png');
    if (result === 'shared') {
      onClose();
      notify('已分享');
    } else if (result === 'cancelled') {
      // 用户在系统面板点了取消，正常退出，静默。
    } else if (!canShareFile()) {
      const ok = downloadImage(image.blob, '购物清单.png');
      notify(ok ? '这台设备不支持直接分享，图片已保存' : '保存不了，长按上面的图保存吧');
    } else {
      notify('分享没成功，可以试试下面的另存或复制');
    }
  };

  const onSave = () => {
    if (!image || empty) return;
    const ok = downloadImage(image.blob, '购物清单.png');
    notify(ok ? '图片已保存' : '保存不了，长按上面的图保存吧');
  };

  const onCopy = async () => {
    if (empty) return;
    const text = buildShoppingText(items, { recipes, onlyUnbought });
    const ok = await copyText(text);
    if (ok) notify('清单文字已复制');
    else setManual(text); // 页面在后台等场景：显示出来让用户长按复制
  };

  return (
    <Portal>
      <div className="sheet-mask" onClick={onClose} aria-hidden="true" />
      <div className="sheet share-sheet" role="dialog" aria-label="分享购物清单">
        <p className="sheet-title">购物清单</p>

        <div className="share-preview">
          {busy ? (
            <span className="share-spinner" aria-label="正在生成图片" />
          ) : image && !empty ? (
            <img src={image.url} alt="购物清单长图预览" />
          ) : (
            <p className="share-preview-fail">
              {empty ? '没有还没买的东西，不用发出去' : '图片生成失败，可以用下面的文字方式分享。'}
            </p>
          )}
        </div>

        <button type="button" className="share-toggle" onClick={() => setOnlyUnbought(!onlyUnbought)} aria-pressed={onlyUnbought}>
          <span>只发还没买的</span>
          <span className={`share-switch${onlyUnbought ? ' on' : ''}`} aria-hidden="true" />
        </button>

        <div className="share-actions">
          <button type="button" className="btn primary" onClick={onShare} disabled={!image || empty}>
            <Icon name="share" size={16} />
            分享图片
          </button>
          <button type="button" className="btn ghost" onClick={onCopy} disabled={empty}>
            复制文字
          </button>
          <button type="button" className="btn ghost" onClick={onSave} disabled={!image || empty}>
            另存图片
          </button>
        </div>

        {manual ? (
          <div className="share-manual">
            <p>直接复制没成功（页面可能刚切回前台）。长按下面的文字手动复制：</p>
            <textarea readOnly value={manual} onFocus={(event) => event.target.select()} spellCheck={false} rows={6} />
          </div>
        ) : null}
      </div>
    </Portal>
  );
}
