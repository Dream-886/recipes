import { Fragment } from 'react';

// 菜名里的中文括号（如「（AI反推复刻）」）单独包成不可断行的片段，
// 避免在卡片里被拆成「（AI反推复 / 刻）」。
const PAREN = /(（[^（）]{1,18}）)/g;

export default function TitleText({ text }) {
  const value = String(text || '');
  if (!value.includes('（')) return value;
  const parts = value.split(PAREN).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith('（') && part.endsWith('）')) {
      return (
        <span className="paren-nowrap" key={`p-${index}`}>
          {part}
        </span>
      );
    }
    return <Fragment key={`t-${index}`}>{part}</Fragment>;
  });
}
