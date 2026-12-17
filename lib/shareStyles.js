// 全站「分享给朋友」页面的 10 套设计（由管理员在后台统一切换）。
export const SHARE_STYLES = [
  { id: 'j', label: '暖纸三卡', note: '暖纸底 + 三张核心能力卡，默认款', swatch: ['#f8f2e7', '#b35a36'] },
  { id: 'k', label: '雾紫玻璃', note: '冷雾紫渐变 + 三枚玻璃胶囊', swatch: ['#e9ecf8', '#ff6b1a'] },
  { id: 'l', label: 'AI 终端', note: '深色控制台 + 荧光黄绿', swatch: ['#0c1014', '#d9f55c'] },
  { id: 'm', label: '灼记日报', note: '报纸头版三栏', swatch: ['#f5f1e7', '#15130f'] },
  { id: 'n', label: '涂鸦贴纸', note: '粗描边撞色贴纸卡', swatch: ['#fff6e5', '#ff6b1a'] },
  { id: 'o', label: '三张明信片', note: '拍立得明信片三连', swatch: ['#eee6d9', '#2a2219'] },
  { id: 'p', label: '全屏美食', note: '整屏菜品大图 + 磨砂标签', swatch: ['#1a120c', '#e8b48c'] },
  { id: 'q', label: '色块三栏', note: '橙 / 墨黑 / 灰绿大色块', swatch: ['#f8f4ec', '#e85a22'] },
  { id: 'r', label: '森系便签', note: '灰绿茶咖 + 彩色便签', swatch: ['#e2e9dc', '#2f4a35'] },
  { id: 's', label: '居中留白', note: '品牌居中 · 极简三栏', swatch: ['#f7f3ec', '#1f1a15'] },
];
export const SHARE_STYLE_IDS = SHARE_STYLES.map((item) => item.id);
export const DEFAULT_SHARE_STYLE = 'j';
export function shareStyleLabel(id) {
  const hit = SHARE_STYLES.find((item) => item.id === id);
  return hit ? hit.label : id;
}
