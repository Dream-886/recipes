import { useEffect, useRef, useState } from 'react';
import Icon from './Icons.jsx';
import Portal from './Portal.jsx';
import { canShareFile, copyRecipeText, downloadImage, manualCopyText, renderRecipeImage, saveImageFile, shareImage } from '../lib/share.js';

// 分享面板：上半长图预览，下半三个出口。
// 关键约束（lib/share.js 实测结论）：shareImage 必须在用户手势里直接调用，
// 所以图在弹层打开时就生成好，点「分享图片」时中间不插任何 await。
export default function ShareSheet({ recipe, onClose, notify }) {
  const [image, setImage] = useState(null); // { blob, url }
  const [busy, setBusy] = useState(true);
  const [manual, setManual] = useState(null);
  const urlRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { blob } = await renderRecipeImage(recipe);
        if (!alive) return;
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        setImage({ blob, url });
      } catch {
        if (alive) setImage(null);
      }
      if (alive) setBusy(false);
    })();
    return () => {
      alive = false;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    };
  }, [recipe]);

  const onShare = async () => {
    if (!image) return;
    // 手势要求：这里到 shareImage 之间不能有别的 await。
    const result = await shareImage(image.blob, recipe.title);
    if (result === 'shared') {
      onClose();
      notify('已分享');
    } else if (result === 'cancelled') {
      // 用户在系统面板点了取消，正常退出，什么都不说（P6）。
    } else if (!canShareFile()) {
      const ok = downloadImage(image.blob);
      notify(ok ? '这台设备不支持直接分享，图片已保存' : '保存不了，长按上面的图保存吧');
    } else {
      notify('分享没成功，可以试试下面的保存或复制');
    }
  };

  const onSave = async () => {
    if (!image) return;
    const result = await saveImageFile(image.blob, '菜谱长图.png');
    if (result === 'saved') notify('图片已保存');
    else if (result === 'shared') notify('已打开系统分享面板，可保存或发给朋友');
    else if (result === 'cancelled') return;
    else notify('保存不了，长按上面的图保存吧');
  };

  const onCopy = async () => {
    const ok = await copyRecipeText(recipe);
    if (ok) notify('菜谱文字已复制');
    else setManual(manualCopyText(recipe)); // 页面在后台等场景：显示出来让用户长按复制
  };

  return (
    <Portal>
      <div className="sheet-mask" onClick={onClose} aria-hidden="true" />
      <div className="sheet share-sheet" role="dialog" aria-label="分享这道菜">
        <p className="sheet-title">{recipe.title || '未命名菜谱'}</p>

        <div className="share-preview">
          {busy ? (
            <span className="share-spinner" aria-label="正在生成图片" />
          ) : image ? (
            <img src={image.url} alt={`${recipe.title} 菜谱长图预览`} />
          ) : (
            <p className="share-preview-fail">图片生成失败，可以用下面的文字方式分享。</p>
          )}
        </div>

        <div className="share-actions">
          <button type="button" className="btn primary" onClick={onShare} disabled={!image}>
            <Icon name="share" size={16} />
            分享图片
          </button>
          <button type="button" className="btn ghost" onClick={onSave} disabled={!image}>
            保存到本地
          </button>
          <button type="button" className="btn ghost" onClick={onCopy}>
            复制文字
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
