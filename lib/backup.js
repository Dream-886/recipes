// 备份：把菜谱文字和照片打包成一份 .json，换手机时导入回来。
// 照片转成 data URL 塞进 JSON，所以一份文件就够，不用打包 zip。

import { allImages, allRecipes, clearAll, putImage, putRecipe, uid } from './db.js';
import { exportLibrary, importLibrary } from './library.js';
import { exportShopping, importShopping } from './shopping.js';

const APP = 'recipes';
const VERSION = 1;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('这张照片读不出来'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(value) {
  if (typeof value !== 'string') return null;
  const match = /^data:([^;,]*)(;base64)?,/.exec(value);
  if (!match) return null;
  const body = value.slice(match[0].length);
  try {
    if (match[2]) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return new Blob([bytes], { type: match[1] || 'image/jpeg' });
    }
    return new Blob([decodeURIComponent(body)], { type: match[1] || 'image/jpeg' });
  } catch {
    return null;
  }
}

const asText = (value, fallback = '') => {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
};

function normalizeRecipe(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients
        .map((item) => ({ name: asText(item && item.name).trim(), amount: asText(item && item.amount).trim() }))
        .filter((item) => item.name)
    : [];
  const steps = Array.isArray(raw.steps) ? raw.steps.map((step) => asText(step).trim()).filter(Boolean) : [];
  const tags = Array.isArray(raw.tags) ? raw.tags.map((tag) => asText(tag).trim()).filter(Boolean).slice(0, 6) : [];
  const imageIds = Array.isArray(raw.imageIds) ? raw.imageIds.filter((id) => typeof id === 'string' && id) : [];
  const createdAt = Number(raw.createdAt) || Date.now();
  const updatedAt = Number(raw.updatedAt) || createdAt;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    title: asText(raw.title).trim() || '未命名菜谱',
    ingredients,
    steps,
    tags,
    notes: asText(raw.notes),
    servings: asText(raw.servings).trim(),
    time: asText(raw.time).trim(),
    imageIds,
    createdAt,
    updatedAt,
  };
}

function normalizeImage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const blob = dataUrlToBlob(raw.blob);
  if (!blob) return null;
  return {
    id: raw.id,
    blob,
    thumb: dataUrlToBlob(raw.thumb) || blob,
    w: Number(raw.w) || 0,
    h: Number(raw.h) || 0,
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

/// 打包当前所有菜谱；includeImages 为 false 时只带文字。
export async function buildBackup({ includeImages = true, onProgress } = {}) {
  const recipes = await allRecipes();
  const images = [];

  if (includeImages) {
    const records = await allImages();
    for (let i = 0; i < records.length; i += 1) {
      if (onProgress) onProgress({ done: i, total: records.length });
      const record = records[i];
      if (!record || !record.id || !record.blob) continue;
      const blob = await blobToDataUrl(record.blob);
      const thumb = record.thumb && record.thumb !== record.blob ? await blobToDataUrl(record.thumb) : '';
      images.push({ id: record.id, blob, thumb, w: record.w || 0, h: record.h || 0, createdAt: record.createdAt || 0 });
    }
    if (onProgress) onProgress({ done: records.length, total: records.length });
  }

  return {
    app: APP,
    version: VERSION,
    exportedAt: Date.now(),
    includesImages: includeImages && images.length > 0,
    recipes: recipes.map(normalizeRecipe).filter(Boolean),
    images,
    // 收藏、做过记录和购物清单：换手机时一起带走。
    library: exportLibrary(),
    shopping: exportShopping(),
  };
}

export function backupFileName(includeImages) {
  const date = new Date();
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `菜谱库备份-${stamp}${includeImages ? '' : '-文字'}.json`;
}

const byteSize = (text) => {
  try {
    return new Blob([text]).size;
  } catch {
    return text.length * 3;
  }
};

/// 先试系统分享面板（能直接存进「文件」或 AirDrop 到另一台手机），
/// 不行再退回浏览器下载；两样都不行就把内容交回去，让用户自己复制。
export async function shareBackup({ text, name }) {
  const size = byteSize(text);
  let blob;
  try {
    blob = new Blob([text], { type: 'application/json' });
  } catch (error) {
    return { method: 'manual', size };
  }

  let file = null;
  try {
    file = new File([blob], name, { type: 'application/json' });
  } catch {}

  if (file && navigator.share && navigator.canShare) {
    let canShare = false;
    try {
      canShare = navigator.canShare({ files: [file] });
    } catch {}
    if (canShare) {
      try {
        await navigator.share({ files: [file], title: '菜谱库备份' });
        return { method: 'share', size };
      } catch (error) {
        if (error && error.name === 'AbortError') return { method: 'cancelled', size };
      }
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return { method: 'download', size };
  } catch {
    return { method: 'manual', size };
  }
}

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(String(text || ''));
  } catch {
    throw new Error('这段内容不是备份文件，读不出内容');
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.recipes)) {
    throw new Error('备份里没有菜谱数据，换一个文件试试');
  }
  const recipes = data.recipes.map(normalizeRecipe).filter(Boolean);
  if (!recipes.length) throw new Error('备份里没有可以导入的菜谱');
  const images = Array.isArray(data.images) ? data.images.map(normalizeImage).filter(Boolean) : [];
  const available = new Set(images.map((image) => image.id));
  // 只留备份里带过来的照片，避免引用到不存在的图（导出「仅文字」时就是这种情况）。
  for (const recipe of recipes) recipe.imageIds = recipe.imageIds.filter((id) => available.has(id));
  return {
    recipes,
    images,
    exportedAt: Number(data.exportedAt) || 0,
    includesImages: images.length > 0,
    library: data.library && typeof data.library === 'object' ? data.library : null,
    shopping: Array.isArray(data.shopping) ? data.shopping : null,
  };
}

/// 写入本机数据库；merge 保留现在的菜谱，replace 先清空。
export async function applyBackup(data, { mode = 'merge', onProgress } = {}) {
  const total = data.recipes.length + data.images.length;
  let done = 0;
  const tick = () => {
    done += 1;
    if (onProgress) onProgress({ done, total });
  };

  const existingIds = new Set(mode === 'replace' ? [] : (await allRecipes()).map((recipe) => recipe.id));
  if (mode === 'replace') await clearAll();

  let added = 0;
  let updated = 0;
  for (const recipe of data.recipes) {
    if (existingIds.has(recipe.id)) updated += 1;
    else added += 1;
    await putRecipe(recipe);
    tick();
  }
  for (const image of data.images) {
    await putImage(image);
    tick();
  }

  // 导入过就别再塞示例菜谱了。
  try {
    localStorage.setItem('recipes.seeded', '1');
  } catch {}

  // 收藏、做过记录和购物清单：跟着 mode 一起合并或替换。
  if (data.library) importLibrary(data.library, mode);
  if (data.shopping) importShopping(data.shopping, mode);

  return { added, updated, recipes: data.recipes.length, images: data.images.length };
}
