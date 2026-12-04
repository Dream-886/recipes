// 菜谱库后端：Cloudflare Worker + D1。
//
// 为什么这么放：
//   * 菜谱文字进 D1 的 recipes 表，谁写谁读都是同一份，换浏览器、换设备都能看见；
//   * 照片按 200KB 切片存 photos 表——D1 单行有 1MB 上限，1600px 的 JPEG 有时会超；
//   * 不依赖 R2（R2 要先在后台开通并绑付款方式），D1 免费 5GB 够放很多照片。
//
// 接口：
//   GET    /api/health
//   GET    /api/recipes[?since=时间戳]     列出全部（软删除的不返回）
//   GET    /api/recipes/:id                单条
//   POST   /api/recipes                    新增/覆盖（body 就是前端那份菜谱对象）
//   PUT    /api/recipes/:id                同上，id 走路径
//   DELETE /api/recipes/:id                软删除
//   POST   /api/photos[?k=thumb]           上传图片，body 是原始二进制，返回 { key, url }
//   GET    /api/photos/:key[?k=thumb]      取图片

const CHUNK = 200 * 1000;
const MAX_BODY = 4 * 1000 * 1000;
const MAX_TITLE = 120;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS },
  });

const parse = (text, fallback) => {
  if (Array.isArray(text) || (text && typeof text === 'object')) return text;
  try {
    const value = JSON.parse(text || '');
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
};

const str = (value, max = 4000) => (typeof value === 'string' ? value.slice(0, max) : '');

const toRecipe = (row) => ({
  id: row.id,
  title: row.title,
  ingredients: parse(row.ingredients, []),
  steps: parse(row.steps, []),
  tags: parse(row.tags, []),
  notes: row.notes || '',
  servings: row.servings || '',
  time: row.time || '',
  imageIds: parse(row.image_ids, []),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  contributor: row.contributor || '',
});

async function listRecipes(request, env) {
  const url = new URL(request.url);
  const since = Number(url.searchParams.get('since') || 0) || 0;
  const rows = since
    ? await env.DB.prepare(
        'SELECT * FROM recipes WHERE deleted = 0 AND updated_at > ?1 ORDER BY updated_at DESC LIMIT 500',
      )
        .bind(since)
        .all()
    : await env.DB.prepare('SELECT * FROM recipes WHERE deleted = 0 ORDER BY updated_at DESC LIMIT 500').all();
  return json({ recipes: (rows.results || []).map(toRecipe) });
}

async function getRecipe(id, env) {
  const row = await env.DB.prepare('SELECT * FROM recipes WHERE id = ?1 AND deleted = 0').bind(id).first();
  if (!row) return json({ error: '没有这道菜' }, 404);
  return json({ recipe: toRecipe(row) });
}

async function saveRecipe(request, env, pathId) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: '内容不是合法的菜谱' }, 400);

  const id = str(pathId || body.id, 80) || crypto.randomUUID();
  const title = str(body.title, MAX_TITLE) || '未命名菜谱';
  const now = Date.now();
  const createdAt = Number(body.createdAt) || now;
  const updatedAt = now;

  await env.DB.prepare(
    `INSERT INTO recipes (id, title, ingredients, steps, tags, notes, servings, time, image_ids, created_at, updated_at, contributor, deleted)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0)
     ON CONFLICT(id) DO UPDATE SET
       title = ?2, ingredients = ?3, steps = ?4, tags = ?5, notes = ?6, servings = ?7,
       time = ?8, image_ids = ?9, updated_at = ?11, contributor = ?12, deleted = 0`,
  )
    .bind(
      id,
      title,
      JSON.stringify(Array.isArray(body.ingredients) ? body.ingredients : []),
      JSON.stringify(Array.isArray(body.steps) ? body.steps : []),
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      str(body.notes, 8000),
      str(body.servings, 40),
      str(body.time, 40),
      JSON.stringify(Array.isArray(body.imageIds) ? body.imageIds.slice(0, 12) : []),
      createdAt,
      updatedAt,
      str(body.contributor, 40),
    )
    .run();

  return json({ recipe: { ...body, id, title, createdAt, updatedAt } });
}

async function deleteRecipe(id, env) {
  await env.DB.prepare('UPDATE recipes SET deleted = 1, updated_at = ?2 WHERE id = ?1').bind(id, Date.now()).run();
  return json({ ok: true });
}

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const tail = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${Date.now().toString(36)}${tail}`;
}

async function uploadPhoto(request, env) {
  const url = new URL(request.url);
  const variant = url.searchParams.get('k') === 'thumb' ? 'thumb' : 'full';
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_BODY) return json({ error: '图片太大了（上限 4MB）' }, 413);

  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength) return json({ error: '空图片' }, 400);
  if (buffer.byteLength > MAX_BODY) return json({ error: '图片太大了（上限 4MB）' }, 413);

  // 大图和缩略图要共用一个 key，所以调用方可以自己指定；没给才随机生成。
  const key =
    (url.searchParams.get('key') || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40) || newKey();
  const type = request.headers.get('content-type') || 'image/jpeg';
  const total = Math.ceil(buffer.byteLength / CHUNK);
  const statements = [
    env.DB.prepare(
      'INSERT INTO photo_meta (key, variant, type, size, chunks, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    ).bind(key, variant, type, buffer.byteLength, total, Date.now()),
  ];
  for (let index = 0; index < total; index += 1) {
    const slice = buffer.slice(index * CHUNK, Math.min(buffer.byteLength, (index + 1) * CHUNK));
    statements.push(
      env.DB.prepare('INSERT INTO photo_chunks (key, variant, idx, data) VALUES (?1, ?2, ?3, ?4)').bind(
        key,
        variant,
        index,
        slice,
      ),
    );
  }
  await env.DB.batch(statements);

  const suffix = variant === 'thumb' ? '?k=thumb' : '';
  return json({ key, url: `${url.origin}/api/photos/${key}${suffix}` });
}

async function servePhoto(key, url, env) {
  const variant = url.searchParams.get('k') === 'thumb' ? 'thumb' : 'full';
  const meta = await env.DB.prepare('SELECT type, size FROM photo_meta WHERE key = ?1 AND variant = ?2')
    .bind(key, variant)
    .first();
  if (!meta) return new Response('not found', { status: 404, headers: CORS });

  const rows = await env.DB.prepare('SELECT data FROM photo_chunks WHERE key = ?1 AND variant = ?2 ORDER BY idx ASC')
    .bind(key, variant)
    .all();
  const pieces = (rows.results || []).map((row) => new Uint8Array(row.data));
  const size = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }

  return new Response(out, {
    headers: {
      'content-type': meta.type || 'image/jpeg',
      'content-length': String(size),
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${key}-${variant}-${size}"`,
      ...CORS,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    try {
      if (path === '/api/health') {
        const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM recipes WHERE deleted = 0').first();
        return json({ ok: true, recipes: (row && row.n) || 0, at: Date.now() });
      }

      if (path === '/api/recipes') {
        if (request.method === 'GET') return listRecipes(request, env);
        if (request.method === 'POST' || request.method === 'PUT') return saveRecipe(request, env);
      }

      const recipeMatch = path.match(/^\/api\/recipes\/([^/]+)$/);
      if (recipeMatch) {
        const id = decodeURIComponent(recipeMatch[1]);
        if (request.method === 'GET') return getRecipe(id, env);
        if (request.method === 'POST' || request.method === 'PUT') return saveRecipe(request, env, id);
        if (request.method === 'DELETE') return deleteRecipe(id, env);
      }

      if (path === '/api/photos' && request.method === 'POST') return uploadPhoto(request, env);

      const photoMatch = path.match(/^\/api\/photos\/([^/]+)$/);
      if (photoMatch && request.method === 'GET') return servePhoto(decodeURIComponent(photoMatch[1]), url, env);

      return json({ error: '没有这个接口' }, 404);
    } catch (error) {
      return json({ error: (error && error.message) || '服务器开小差了' }, 500);
    }
  },
};
