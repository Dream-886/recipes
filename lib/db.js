// 本地存储：菜谱文字放在 recipes，图片（大图 + 缩略图）单独放在 images，避免列表一次读入所有照片。

const NAME = 'chef-recipes';
const VERSION = 1;
let opening = null;

export function openDb() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(NAME, VERSION);
      } catch (error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('recipes')) db.createObjectStore('recipes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('打不开本地数据库'));
      request.onblocked = () => reject(new Error('本地数据库被占用'));
    });
  }
  return opening;
}

export function uid() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const ask = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/// One transaction; every request inside `work` is queued before it can finish.
function run(names, mode, work) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const many = Array.isArray(names);
        let tx;
        try {
          tx = db.transaction(names, mode);
        } catch (error) {
          reject(error);
          return;
        }
        const stores = (many ? names : [names]).map((name) => tx.objectStore(name));
        let value;
        let failed = false;
        Promise.resolve(work(...stores)).then(
          (result) => {
            value = result;
          },
          (error) => {
            failed = true;
            reject(error);
          },
        );
        tx.oncomplete = () => {
          if (!failed) resolve(value);
        };
        tx.onerror = () => {
          if (!failed) reject(tx.error || new Error('保存失败'));
        };
        tx.onabort = () => {
          if (!failed) reject(tx.error || new Error('保存被中断'));
        };
      }),
  );
}

export const allRecipes = () => run('recipes', 'readonly', (store) => ask(store.getAll()));

export const putRecipe = (recipe) => run('recipes', 'readwrite', (store) => ask(store.put(recipe)));

export const getRecipe = (id) => run('recipes', 'readonly', (store) => ask(store.get(id)));

export const deleteRecipe = (recipe) =>
  run(['recipes', 'images'], 'readwrite', (recipes, images) => {
    recipes.delete(recipe.id);
    for (const id of recipe.imageIds || []) images.delete(id);
  });

export const allImages = () => run('images', 'readonly', (store) => ask(store.getAll()));

export const getImage = (id) => run('images', 'readonly', (store) => ask(store.get(id)));

export const putImage = (record) => run('images', 'readwrite', (store) => ask(store.put(record)));

export const deleteImages = (ids) =>
  run('images', 'readwrite', (store) => {
    for (const id of ids) store.delete(id);
  });

/// 导入备份时用「覆盖」模式：清空菜谱和照片两个表。
export const clearAll = () =>
  run(['recipes', 'images'], 'readwrite', (recipes, images) => {
    recipes.clear();
    images.clear();
  });
