import { findSubstitutes, NO_MATCH_TEXT } from '../lib/substitute.js';

// 替换建议列表：详情页食材行和购物清单条目共用。
// 查不到就只显示「没查到替代」这一句——不给猜测、不给空列表（S2）。
// kind 三档：direct 直接换 / adjust 要调整 / omit 可以不放。
export default function SubstituteList({ name }) {
  const subs = findSubstitutes(name);
  if (!subs.length) {
    return (
      <div className="sub-list">
        <p className="sub-none">{NO_MATCH_TEXT}</p>
      </div>
    );
  }
  return (
    <div className="sub-list">
      {subs.map((sub) => {
        let head;
        if (sub.kind === 'omit') head = '可以不放，影响不大';
        else if (sub.kind === 'adjust') head = `换成 ${sub.to}（${sub.ratio}）`;
        else head = `直接换成 ${sub.to} · ${sub.ratio}`;
        return (
          <div key={sub.id} className="sub-item">
            <p className="sub-head">{head}</p>
            {sub.note ? <p className="sub-note">{sub.note}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
