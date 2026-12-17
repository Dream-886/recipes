// 全站「分享给朋友」页面的 19 套设计（由管理员在后台统一切换）。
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
  { id: 'a', label: '暖纸邀请函', note: '暖纸请柬 + 三张菜图', swatch: ['#f4efe4', '#b35a36'] },
  { id: 'b', label: '磨砂拼贴卡', note: '胶带、便签与贴纸头像', swatch: ['#eef0f6', '#ff6b1a'] },
  { id: 'c', label: '暖橙玻璃', note: '光球磨砂玻璃名片', swatch: ['#fbf5ed', '#ff9f5d'] },
  { id: 'd', label: '黑白报刊', note: '纯白杂志排版', swatch: ['#faf9f6', '#111111'] },
  { id: 'e', label: '厨房小票', note: '撕边小票与条形码', swatch: ['#fffdf8', '#2a221b'] },
  { id: 'f', label: '菜谱书封', note: '陶土红硬壳菜谱书', swatch: ['#ac5837', '#f8efe2'] },
  { id: 'g', label: '朱红请帖', note: '东方朱红圆盘请帖', swatch: ['#9e3a2b', '#f7ecdd'] },
  { id: 'h', label: '胶片暗房', note: '深色胶片与齿孔', swatch: ['#141311', '#f4ede0'] },
  { id: 'i', label: '大字海报', note: '超大品牌字极简海报', swatch: ['#f7f4ed', '#17130f'] },
];
export const SHARE_STYLE_IDS = SHARE_STYLES.map((item) => item.id);
export const DEFAULT_SHARE_STYLE = 'j';
export function shareStyleLabel(id) {
  const hit = SHARE_STYLES.find((item) => item.id === id);
  return hit ? hit.label : id;
}
